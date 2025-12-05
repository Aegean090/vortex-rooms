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
  deleteDoc,
  writeBatch,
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

  const callId = localPeerId < remotePeerId ? `${localPeerId}_${remotePeerId}` : `${remotePeerId}_${localPeerId}`;
  const callDocRef = doc(firestore, 'sessions', sessionId, 'calls', callId);

  pc.onicecandidate = event => {
    if (event.candidate) {
      // The person who is the caller (localPeerId < remotePeerId) writes to offerCandidates
      // The person who is the callee writes to answerCandidates
      const candidatesCollectionName = localPeerId < remotePeerId ? 'offerCandidates' : 'answerCandidates';
      const candidatesCollection = collection(callDocRef, candidatesCollectionName);
      addDoc(candidatesCollection, event.candidate.toJSON());
    }
  };

  pc.ontrack = event => {
    onTrack(event.streams[0]);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed' || pc.connectionState === 'failed') {
      console.log(`Peer connection with ${remotePeerId} state: ${pc.connectionState}. Cleaning up.`);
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
  const callId = localPeerId < remotePeerId ? `${localPeerId}_${remotePeerId}` : `${remotePeerId}_${localPeerId}`;
  const callDocRef = doc(firestore, 'sessions', sessionId, 'calls', callId);
  
  // Listen for answer
  const unsubscribeAnswer = onSnapshot(callDocRef, snapshot => {
    const data = snapshot.data();
    if (!pc.currentRemoteDescription && data?.answer) {
      console.log(`Got answer from ${remotePeerId}`);
      const answerDescription = new RTCSessionDescription(data.answer);
      pc.setRemoteDescription(answerDescription);
    }
  });

  // Listen for ICE candidates from the remote peer (callee)
  const answerCandidates = collection(callDocRef, 'answerCandidates');
  const unsubscribeCandidates = onSnapshot(answerCandidates, snapshot => {
    snapshot.docChanges().forEach(change => {
      if (change.type === 'added') {
        const candidate = new RTCIceCandidate(change.doc.data());
        pc.addIceCandidate(candidate);
      }
    });
  });
  
  // Clean up listeners when connection closes
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        unsubscribeAnswer();
        unsubscribeCandidates();
        // Optionally delete the call document
        // This is risky if the other peer is still using it.
        // It's better to let them clean up their own listeners.
    }
  });


  const offerDescription = await pc.createOffer();
  await pc.setLocalDescription(offerDescription);

  const offer = {
    sdp: offerDescription.sdp,
    type: offerDescription.type,
  };

  // Set the offer and IDs, which might create or overwrite the document
  await setDoc(callDocRef, { offer, callerId: localPeerId, calleeId: remotePeerId }, { merge: true });
  console.log(`Created offer for ${remotePeerId}`);
};


export const handleOffer = async (
  firestore: Firestore,
  callDocRef: DocumentReference,
  pc: RTCPeerConnection,
  offerDescription: RTCSessionDescriptionInit
) => {
    if (pc.signalingState !== 'stable') {
        console.log("Signaling state is not stable, ignoring offer.");
        return;
    }

    await pc.setRemoteDescription(new RTCSessionDescription(offerDescription));
    console.log("Set remote description from offer");

    const answerDescription = await pc.createAnswer();
    await pc.setLocalDescription(answerDescription);
    console.log("Created answer");

    const answer = {
        type: answerDescription.type,
        sdp: answerDescription.sdp,
    };

    await setDoc(callDocRef, { answer }, { merge: true });
    console.log("Sent answer");


    // Listen for ICE candidates from the offering peer
    const offerCandidates = collection(callDocRef, 'offerCandidates');
    const unsubscribe = onSnapshot(offerCandidates, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
                console.log("Adding remote ICE candidate");
                const candidate = new RTCIceCandidate(change.doc.data());
                pc.addIceCandidate(candidate).catch(e => console.error("Error adding received ice candidate", e));
            }
        });
    });

    // Clean up listener when connection closes
    pc.addEventListener('connectionstatechange', () => {
        if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
            unsubscribe();
        }
    });
};
