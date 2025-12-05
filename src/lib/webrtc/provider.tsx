'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';
import { Firestore, doc, collection, onSnapshot, addDoc, setDoc, deleteDoc, getDocs, query, where } from 'firebase/firestore';
import { createPeerConnection, createOffer, handleOffer, handleAnswer, handleIceCandidate } from './webrtc';
import { useUser } from '@/firebase';

interface WebRTCContextType {
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  toggleMute: () => void;
  isMuted: boolean;
}

const WebRTCContext = createContext<WebRTCContextType | undefined>(undefined);

export const useWebRTC = () => {
  const context = useContext(WebRTCContext);
  if (!context) {
    throw new Error('useWebRTC must be used within a WebRTCProvider');
  }
  return context;
};

interface WebRTCProviderProps {
  children: React.ReactNode;
  firestore: Firestore | null;
  sessionId: string;
  localPeerId: string;
}

export const WebRTCProvider: React.FC<WebRTCProviderProps> = ({
  children,
  firestore,
  sessionId,
  localPeerId,
}) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [isMuted, setIsMuted] = useState(false);
  const peerConnections = useRef<Record<string, RTCPeerConnection>>({});
  const { user } = useUser();

  const toggleMute = useCallback(() => {
    if (localStream) {
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsMuted(prevState => !prevState);
    }
  }, [localStream]);

  // Effect for acquiring local media stream
  useEffect(() => {
    const getMedia = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setLocalStream(stream);
        } catch (error) {
            console.error('Error accessing media devices.', error);
        }
    };
    
    getMedia();

    // Cleanup function for when the component unmounts
    return () => {
        if (localStream) {
            localStream.getTracks().forEach(track => track.stop());
        }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run only once on mount

  // Effect for cleaning up peer connections and Firestore listeners
  useEffect(() => {
      const cleanup = async () => {
          console.log('Cleaning up WebRTC connections...');
          Object.values(peerConnections.current).forEach(pc => pc.close());
          peerConnections.current = {};
          setRemoteStreams({});

          if (firestore && sessionId && localPeerId) {
              const callsCollectionRef = collection(firestore, 'sessions', sessionId, 'calls');
              const q = query(callsCollectionRef, where('callerId', '==', localPeerId));
              const callsSnapshot = await getDocs(q);
              callsSnapshot.forEach(async (doc) => {
                  const offerCandidatesRef = collection(doc.ref, 'offerCandidates');
                  const answerCandidatesRef = collection(doc.ref, 'answerCandidates');
                  (await getDocs(offerCandidatesRef)).forEach(d => deleteDoc(d.ref));
                  (await getDocs(answerCandidatesRef)).forEach(d => deleteDoc(d.ref));
                  deleteDoc(doc.ref);
              });

              const qCallee = query(callsCollectionRef, where('calleeId', '==', localPeerId));
              const callsSnapshotCallee = await getDocs(qCallee);
              callsSnapshotCallee.forEach(async (doc) => {
                  deleteDoc(doc.ref);
              });
          }
      };

      window.addEventListener('beforeunload', cleanup);
      
      return () => {
        cleanup();
        window.removeEventListener('beforeunload', cleanup);
      };
  }, [firestore, sessionId, localPeerId]);


  useEffect(() => {
    if (!firestore || !localStream || !user) return;

    const usersCollectionRef = collection(firestore, 'sessions', sessionId, 'users');
    
    // Listen for other users joining the session
    const unsubscribe = onSnapshot(usersCollectionRef, snapshot => {
      snapshot.docChanges().forEach(change => {
        const remotePeerId = change.doc.id;
        
        if (remotePeerId === localPeerId) return;

        if (change.type === 'added') {
          console.log(`User ${remotePeerId} joined, initiating call.`);
          const pc = createPeerConnection(
            firestore,
            sessionId,
            localPeerId,
            remotePeerId,
            stream => setRemoteStreams(prev => ({ ...prev, [remotePeerId]: stream })),
            () => setRemoteStreams(prev => {
                const newStreams = {...prev};
                delete newStreams[remotePeerId];
                return newStreams;
            })
          );
          localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
          peerConnections.current[remotePeerId] = pc;
          createOffer(firestore, sessionId, localPeerId, remotePeerId, pc);
        }

        if (change.type === 'removed') {
          console.log(`User ${remotePeerId} left.`);
          peerConnections.current[remotePeerId]?.close();
          delete peerConnections.current[remotePeerId];
          setRemoteStreams(prev => {
            const newStreams = { ...prev };
            delete newStreams[remotePeerId];
            return newStreams;
          });
        }
      });
    });

    return () => unsubscribe();
  }, [firestore, localStream, sessionId, localPeerId, user]);


   // Listen for incoming calls
  useEffect(() => {
    if (!firestore || !localStream || !user) return;
    
    const callsCollectionRef = collection(firestore, 'sessions', sessionId, 'calls');
    const q = query(callsCollectionRef, where('calleeId', '==', localPeerId));

    const unsubscribe = onSnapshot(q, (snapshot) => {
        snapshot.forEach(async (docSnapshot) => {
            const callData = docSnapshot.data();
            const remotePeerId = callData.callerId;
            const offerDescription = callData.offer;

            if (remotePeerId !== localPeerId && offerDescription && !peerConnections.current[remotePeerId]) {
                 console.log(`Incoming call from ${remotePeerId}.`);
                 const pc = createPeerConnection(
                    firestore,
                    sessionId,
                    localPeerId,
                    remotePeerId,
                    stream => setRemoteStreams(prev => ({ ...prev, [remotePeerId]: stream })),
                     () => setRemoteStreams(prev => {
                        const newStreams = {...prev};
                        delete newStreams[remotePeerId];
                        return newStreams;
                    })
                );
                localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
                peerConnections.current[remotePeerId] = pc;
                await handleOffer(firestore, docSnapshot.ref, pc, offerDescription);
            }
        });
    });

    return () => unsubscribe();
  }, [firestore, localStream, sessionId, localPeerId, user]);

  return (
    <WebRTCContext.Provider value={{ localStream, remoteStreams, toggleMute, isMuted }}>
      {children}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <audio key={peerId} ref={audio => { if (audio) audio.srcObject = stream; }} autoPlay />
      ))}
    </WebRTCContext.Provider>
  );
};
