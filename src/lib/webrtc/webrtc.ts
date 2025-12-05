'use client';
import {
  Firestore,
  doc,
  collection,
  addDoc,
  setDoc,
  onSnapshot,
  query,
  where,
  getDoc,
  DocumentReference,
} from 'firebase/firestore';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const createPeerConnection = (
  firestore: Firestore,
  sessionId: string,
  localPeerId: string,
  remotePeerId: string,
  onTrack: (stream: MediaStream) => void,
  onDisconnect: () => void
): RTCPeerConnection => {
  const pc = new RTCPeerConnection(ICE_SERVERS);

  pc.onicecandidate = event => {
    if (event.candidate) {
      const callDocRef = doc(firestore, 'sessions', sessionId, 'calls', `${localPeerId}_${remotePeerId}`);
      const candidatesCollection = collection(callDocRef, localPeerId === callDocRef.id.split('_')[0] ? 'offerCandidates' : 'answerCandidates');
      addDoc(candidatesCollection, event.candidate.toJSON());
    }
  };

  pc.ontrack = event => {
    onTrack(event.streams[0]);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        onDisconnect();
    }
  };
  
  return pc;
};

export const createOffer = async (
  firestore: Firestore,
  sessionId: string,
  localPeerId: string,
  remotePeerId: string,
  pc: RTCPeerConnection
) => {
  const callDocRef = doc(firestore, 'sessions', sessionId, 'calls', `${localPeerId}_${remotePeerId}`);
  
  // Listen for answer
  onSnapshot(callDocRef, snapshot => {
    const data = snapshot.data();
    if (!pc.currentRemoteDescription && data?.answer) {
      const answerDescription = new RTCSessionDescription(data.answer);
      pc.setRemoteDescription(answerDescription);
    }
  });

  // Listen for ICE candidates from the remote peer
  const answerCandidates = collection(callDocRef, 'answerCandidates');
  onSnapshot(answerCandidates, snapshot => {
    snapshot.docChanges().forEach(change => {
      if (change.type === 'added') {
        const candidate = new RTCIceCandidate(change.doc.data());
        pc.addIceCandidate(candidate);
      }
    });
  });

  const offerDescription = await pc.createOffer();
  await pc.setLocalDescription(offerDescription);

  const offer = {
    sdp: offerDescription.sdp,
    type: offerDescription.type,
  };

  await setDoc(callDocRef, { offer, callerId: localPeerId, calleeId: remotePeerId });
};


export const handleOffer = async (
  firestore: Firestore,
  callDocRef: DocumentReference,
  pc: RTCPeerConnection,
  offerDescription: RTCSessionDescriptionInit
) => {
    await pc.setRemoteDescription(new RTCSessionDescription(offerDescription));

    const answerDescription = await pc.createAnswer();
    await pc.setLocalDescription(answerDescription);

    const answer = {
        type: answerDescription.type,
        sdp: answerDescription.sdp,
    };

    await setDoc(callDocRef, { answer }, { merge: true });

    // Listen for ICE candidates from the offering peer
    const offerCandidates = collection(callDocRef, 'offerCandidates');
    onSnapshot(offerCandidates, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
                const candidate = new RTCIceCandidate(change.doc.data());
                pc.addIceCandidate(candidate);
            }
        });
    });
};


// These functions are included for completeness but might need adjustments based on the exact flow
export const handleAnswer = async (pc: RTCPeerConnection, answerDescription: RTCSessionDescriptionInit) => {
  if (pc.currentRemoteDescription) return; // Already has a remote description
  await pc.setRemoteDescription(new RTCSessionDescription(answerDescription));
};

export const handleIceCandidate = async (pc: RTCPeerConnection, candidate: RTCIceCandidateInit) => {
  await pc.addIceCandidate(new RTCIceCandidate(candidate));
};
