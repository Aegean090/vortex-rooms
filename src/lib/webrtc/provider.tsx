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
import { createPeerConnection, createOffer, handleOffer } from './webrtc';
import { useUser } from '@/firebase';

interface WebRTCContextType {
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  toggleMute: () => void;
  isMuted: boolean;
  toggleDeafen: () => void;
  isDeafened: boolean;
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
  const [isDeafened, setIsDeafened] = useState(false);
  const peerConnections = useRef<Record<string, RTCPeerConnection>>({});
  const { user } = useUser();

  const toggleMute = useCallback(() => {
    if (localStream) {
      const newMutedState = !isMuted;
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !newMutedState;
      });
      setIsMuted(newMutedState);
      if (!newMutedState && isDeafened) {
        // Undeafen if unmuting
        setIsDeafened(false);
      }
    }
  }, [localStream, isMuted, isDeafened]);

  const toggleDeafen = useCallback(() => {
    const newDeafenedState = !isDeafened;
    setIsDeafened(newDeafenedState);
    // If deafening, also mute. If undeafening, mute state remains.
    if (newDeafenedState && !isMuted) {
      toggleMute();
    }
  }, [isMuted, isDeafened, toggleMute]);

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
    
    if (user) {
        getMedia();
    }

    return () => {
        localStream?.getTracks().forEach(track => track.stop());
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // General cleanup effect for disconnections
  useEffect(() => {
    const cleanup = () => {
      console.log('Cleaning up all peer connections.');
      Object.values(peerConnections.current).forEach(pc => pc.close());
      peerConnections.current = {};
      setRemoteStreams({});
    };

    window.addEventListener('beforeunload', cleanup);

    return () => {
        cleanup();
        window.removeEventListener('beforeunload', cleanup);
    };
  }, []);


  // Main WebRTC logic
  useEffect(() => {
    if (!firestore || !localStream || !user) return;

    const usersCollectionRef = collection(firestore, 'sessions', sessionId, 'users');
    
    // This handles initiating calls to new users who join
    const userSnapshotUnsubscribe = onSnapshot(usersCollectionRef, snapshot => {
      snapshot.docChanges().forEach(change => {
        const remotePeerId = change.doc.id;
        
        if (remotePeerId === localPeerId) return;

        if (change.type === 'added') {
          // The user with the "smaller" ID will initiate the call.
          if (localPeerId < remotePeerId) {
            console.log(`User ${remotePeerId} joined. I (${localPeerId}) will initiate the call.`);
            
            // Don't create a new connection if one already exists or is in progress
            if (peerConnections.current[remotePeerId]) return;

            const pc = createPeerConnection(
              firestore,
              sessionId,
              localPeerId,
              remotePeerId,
              stream => setRemoteStreams(prev => ({ ...prev, [remotePeerId]: stream })),
              () => { // onDisconnect
                setRemoteStreams(prev => {
                  const newStreams = {...prev};
                  delete newStreams[remotePeerId];
                  return newStreams;
                });
                delete peerConnections.current[remotePeerId];
              }
            );
            localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
            peerConnections.current[remotePeerId] = pc;
            createOffer(firestore, sessionId, localPeerId, remotePeerId, pc);
          } else {
             console.log(`User ${remotePeerId} joined. I (${localPeerId}) will wait for their offer.`);
          }
        }

        if (change.type === 'removed') {
          console.log(`User ${remotePeerId} left.`);
          if (peerConnections.current[remotePeerId]) {
            peerConnections.current[remotePeerId].close();
            delete peerConnections.current[remotePeerId];
          }
          setRemoteStreams(prev => {
            const newStreams = { ...prev };
            delete newStreams[remotePeerId];
            return newStreams;
          });
        }
      });
    });

    // This handles receiving calls from other users
    const callsCollectionRef = collection(firestore, 'sessions', sessionId, 'calls');
    const callsQuery = query(callsCollectionRef, where('calleeId', '==', localPeerId));

    const callsSnapshotUnsubscribe = onSnapshot(callsQuery, (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
            if (change.type === 'added' || change.type === 'modified') {
                const callData = change.doc.data();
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
                        () => { // onDisconnect
                            setRemoteStreams(prev => {
                                const newStreams = {...prev};
                                delete newStreams[remotePeerId];
                                return newStreams;
                            });
                            delete peerConnections.current[remotePeerId];
                        }
                    );
                    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
                    peerConnections.current[remotePeerId] = pc;
                    await handleOffer(firestore, change.doc.ref, pc, offerDescription);
                }
            }
        });
    });

    return () => {
        userSnapshotUnsubscribe();
        callsSnapshotUnsubscribe();
    };
  }, [firestore, localStream, sessionId, localPeerId, user]);

  return (
    <WebRTCContext.Provider value={{ localStream, remoteStreams, toggleMute, isMuted, toggleDeafen, isDeafened }}>
      {children}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <audio
          key={peerId}
          ref={audio => {
            if (audio && audio.srcObject !== stream) {
              audio.srcObject = stream;
            }
            if (audio) {
              audio.muted = isDeafened;
            }
          }}
          autoPlay
          playsInline
        />
      ))}
    </WebRTCContext.Provider>
  );
};
