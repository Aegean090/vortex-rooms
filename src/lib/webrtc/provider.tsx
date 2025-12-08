
'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';
import { Firestore, collection, onSnapshot, query, where, doc, getDocs, writeBatch } from 'firebase/firestore';
import { createPeerConnection, createOffer, handleOffer } from './webrtc';
import { useUser, useCollection, useMemoFirebase } from '@/firebase';
import { User as UIVer } from '@/components/vortex/user-list';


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
  subSessionId: string;
}

export const WebRTCProvider: React.FC<WebRTCProviderProps> = ({
  children,
  firestore,
  sessionId,
  localPeerId,
  subSessionId,
}) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const peerConnections = useRef<Record<string, RTCPeerConnection>>({});
  const { user } = useUser();

  const usersCollectionRef = useMemoFirebase(
    () => (firestore ? collection(firestore, 'sessions', sessionId, 'users') : null),
    [firestore, sessionId]
  );
  const { data: users } = useCollection<UIVer>(usersCollectionRef);

  const cleanupConnection = useCallback(async (peerId: string) => {
    if (peerConnections.current[peerId]) {
      peerConnections.current[peerId].close();
      delete peerConnections.current[peerId];
      console.log(`Cleaned up connection for peer ${peerId}`);
    }
    setRemoteStreams(prev => {
      const newStreams = { ...prev };
      if (newStreams[peerId]) {
        delete newStreams[peerId];
      }
      return newStreams;
    });

    // Also clean up the call document in Firestore
    if (firestore && sessionId) {
        const callId = localPeerId < peerId ? `${localPeerId}_${peerId}` : `${peerId}_${localPeerId}`;
        const callDocRef = doc(firestore, 'sessions', sessionId, 'calls', callId);
        
        try {
            // Use a batch write to delete the call document and its subcollections
            const batch = writeBatch(firestore);
            
            const offerCandidatesSnapshot = await getDocs(collection(callDocRef, 'offerCandidates'));
            offerCandidatesSnapshot.forEach(doc => batch.delete(doc.ref));

            const answerCandidatesSnapshot = await getDocs(collection(callDocRef, 'answerCandidates'));
            answerCandidatesSnapshot.forEach(doc => batch.delete(doc.ref));
            
            batch.delete(callDocRef);

            await batch.commit();
             console.log(`Cleaned up Firestore call document for ${callId}`);
        } catch (error) {
            // It might have already been deleted by the other peer, which is fine
            if (error instanceof Error && !error.message.includes('NOT_FOUND')) {
              console.error(`Error cleaning up call document ${callId}:`, error);
            }
        }
    }
  }, [firestore, sessionId, localPeerId]);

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
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                }, 
                video: false 
            });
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
        setLocalStream(null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // General cleanup effect for disconnections
  useEffect(() => {
    const cleanupAll = () => {
      console.log('Cleaning up all peer connections.');
      Object.keys(peerConnections.current).forEach(peerId => {
          cleanupConnection(peerId);
      });
    };

    return () => {
        cleanupAll();
    };
  }, [cleanupConnection]);


  // Main WebRTC logic
  useEffect(() => {
    if (!firestore || !localStream || !user || !users || !subSessionId) return;

    // Filter users in the same sub-session
    const peersInSubSession = users.filter(u => u.id !== localPeerId && u.subSessionId === subSessionId);
    const peerIdsInSubSession = new Set(peersInSubSession.map(p => p.id));

    // 1. Clean up connections for users who are no longer in our sub-session
    Object.keys(peerConnections.current).forEach(peerId => {
        if (!peerIdsInSubSession.has(peerId)) {
            console.log(`User ${peerId} left sub-session. Cleaning up connection.`);
            cleanupConnection(peerId);
        }
    });

    // 2. Establish connections with new users in our sub-session
    peersInSubSession.forEach(remotePeer => {
        const remotePeerId = remotePeer.id;
        if (peerConnections.current[remotePeerId]) return; // Connection already exists

        // The user with the "smaller" ID will initiate the call.
        if (localPeerId < remotePeerId) {
            console.log(`Found new peer ${remotePeerId} in sub-session. I will initiate call.`);
            
            const pc = createPeerConnection(
                firestore, sessionId, localPeerId, remotePeerId,
                stream => setRemoteStreams(prev => ({ ...prev, [remotePeerId]: stream })),
                () => cleanupConnection(remotePeerId)
            );
            localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
            peerConnections.current[remotePeerId] = pc;
            createOffer(firestore, sessionId, localPeerId, remotePeerId, pc);
        }
    });

    // 3. Listen for incoming offers from users in our sub-session
    const callsCollectionRef = collection(firestore, 'sessions', sessionId, 'calls');
    const callsQuery = query(callsCollectionRef, where('calleeId', '==', localPeerId));

    const callsSnapshotUnsubscribe = onSnapshot(callsQuery, (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
                const callData = change.doc.data();
                const remotePeerId = callData.callerId;
                const offerDescription = callData.offer;

                const caller = users.find(u => u.id === remotePeerId);

                // Only handle offer if the caller is in the same sub-session
                if (caller && caller.subSessionId === subSessionId) {
                    if (remotePeerId !== localPeerId && offerDescription && !peerConnections.current[remotePeerId]) {
                        console.log(`Incoming call from ${remotePeerId} in same sub-session.`);
                        const pc = createPeerConnection(
                            firestore, sessionId, localPeerId, remotePeerId,
                            stream => setRemoteStreams(prev => ({ ...prev, [remotePeerId]: stream })),
                            () => cleanupConnection(remotePeerId)
                        );
                        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
                        peerConnections.current[remotePeerId] = pc;
                        await handleOffer(firestore, change.doc.ref, pc, offerDescription);
                    }
                }
            }
        });
    });

    return () => {
        callsSnapshotUnsubscribe();
    };
  }, [firestore, localStream, sessionId, localPeerId, user, users, subSessionId, cleanupConnection]);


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
