"use client";

import { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ChatArea, type Message as ChatMessage } from '@/components/vortex/chat-area';
import { UserList, type User as UIVer } from '@/components/vortex/user-list';
import { ShareLink } from '@/components/vortex/share-link';
import { useAuth, useCollection, useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { initiateAnonymousSignIn } from '@/firebase/non-blocking-login';
import { setDocumentNonBlocking, addDocumentNonBlocking, deleteDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { collection, doc, serverTimestamp, getDocs, writeBatch, Timestamp, deleteDoc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { WebRTCProvider } from '@/lib/webrtc/provider';
import { Button } from '@/components/ui/button';
import { Hourglass } from 'lucide-react';

const VoiceControls = dynamic(
  () => import('@/components/vortex/voice-controls').then((mod) => mod.VoiceControls),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[76px] w-full" />,
  }
);

const INACTIVITY_TIMEOUT_MS = 10 * 1000; // 10 seconds

export default function SessionPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const auth = useAuth();
  const firestore = useFirestore();

  const { user: authUser, isUserLoading } = useUser();
  const [localUser, setLocalUser] = useState<UIVer | null>(null);
  const [isRoomTimedOut, setIsRoomTimedOut] = useState(false);

  // Firestore references
  const sessionRef = useMemoFirebase(() => firestore ? doc(firestore, 'sessions', sessionId) : null, [firestore, sessionId]);
  const usersRef = useMemoFirebase(() => firestore ? collection(firestore, 'sessions', sessionId, 'users') : null, [firestore, sessionId]);
  const messagesRef = useMemoFirebase(() => firestore ? collection(firestore, 'sessions', sessionId, 'messages') : null, [firestore, sessionId]);

  const { data: sessionData, isLoading: isSessionLoading } = useDoc<any>(sessionRef);

  // Room timeout logic for users trying to join an expired room
  useEffect(() => {
    if (isSessionLoading || !sessionData) return;

    const lastActive = sessionData.lastActive as Timestamp | undefined;
    if (lastActive) {
      const isInactive = Date.now() - lastActive.toMillis() > INACTIVITY_TIMEOUT_MS;
      if (isInactive) {
        getDocs(usersRef!).then(userSnapshot => {
          if (userSnapshot.empty) {
            setIsRoomTimedOut(true);
            // This client will be responsible for cleaning up the room if it finds it expired and empty
             if (firestore) {
                console.log(`Joining client found room ${sessionId} to be inactive and empty. Cleaning up.`);
                deleteDoc(sessionRef!).catch(err => console.error("Error cleaning up expired room on join:", err));
             }
          }
        });
      }
    }
  }, [sessionData, isSessionLoading, firestore, sessionId, sessionRef, usersRef]);


  // Ensure user has gone through setup
  useEffect(() => {
    if (!sessionId) return;
    const setupComplete = sessionStorage.getItem(`vortex-setup-complete-${sessionId}`);
    if (setupComplete !== 'true' && !isRoomTimedOut) {
      router.replace(`/session/${sessionId}/setup`);
    }
  }, [sessionId, router, isRoomTimedOut]);


  // Sign in user anonymously if not already signed in
  useEffect(() => {
    if (!isUserLoading && !authUser && auth) {
      initiateAnonymousSignIn(auth);
    }
  }, [authUser, isUserLoading, auth]);

  // Firestore data hooks
  const { data: users, isLoading: usersLoading } = useCollection<UIVer>(usersRef);
  const { data: messagesData, isLoading: messagesLoading } = useCollection<any>(messagesRef);

  // Map Firestore messages to component messages
  const messages: ChatMessage[] = useMemo(() => {
    if (!messagesData || !users) return [];
    return messagesData
      .map(msg => {
        const user = users.find(u => u.id === msg.userId);
        return {
          id: msg.id,
          user: user || { id: msg.userId, name: 'Unknown' },
          text: msg.content,
          timestamp: msg.timestamp, // Keep as Timestamp for sorting
        };
      })
      .sort((a, b) => {
        const timeA = a.timestamp?.toMillis() || 0;
        const timeB = b.timestamp?.toMillis() || 0;
        return timeA - timeB;
      })
      .map(msg => ({
        ...msg,
        timestamp: msg.timestamp?.toDate()?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || 'sending...',
      }));
  }, [messagesData, users]);

  // Join, Leave and Cleanup logic
  useEffect(() => {
    if (!authUser || !usersRef || !sessionId || !sessionRef || !firestore) return;
    
    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
    if (storedUsername) {
      const userPayload: UIVer = { id: authUser.uid, name: storedUsername };
      setLocalUser(userPayload);
      const userDocRef = doc(usersRef, authUser.uid);
      setDocumentNonBlocking(userDocRef, { id: authUser.uid, name: storedUsername, sessionId }, { merge: true });
      updateDocumentNonBlocking(sessionRef, { lastActive: serverTimestamp() });
    } else if(!isRoomTimedOut) {
      router.replace(`/session/${sessionId}/setup`);
    }

    const userDocRef = doc(usersRef, authUser.uid);
    
    // Periodically update the session's lastActive timestamp if we are in it
    const interval = setInterval(() => {
        updateDocumentNonBlocking(sessionRef, { lastActive: serverTimestamp() });
    }, 60 * 1000); // every minute

    const handleBeforeUnload = async () => {
        await deleteDoc(userDocRef);
        // After deleting, check if the room is now empty
        const remainingUsers = await getDocs(usersRef);
        if (remainingUsers.empty) {
            console.log(`Last user (${authUser.uid}) leaving. Cleaning up room ${sessionId}.`);
            const batch = writeBatch(firestore);
            
            // Delete all messages
            const messagesSnapshot = await getDocs(messagesRef!);
            messagesSnapshot.forEach(doc => batch.delete(doc.ref));

            // Delete all call documents
            const callsRef = collection(firestore, 'sessions', sessionId, 'calls');
            const callsSnapshot = await getDocs(callsRef);
            callsSnapshot.forEach(doc => batch.delete(doc.ref));
            
            // Finally, delete the session document itself
            batch.delete(sessionRef!);

            await batch.commit().catch(err => console.error("Error cleaning up room on last user exit:", err));
        }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
        clearInterval(interval);
        handleBeforeUnload(); // Also trigger on component unmount (e.g., navigating away)
        window.removeEventListener('beforeunload', handleBeforeUnload);
    };

  }, [authUser, sessionId, usersRef, router, sessionRef, isRoomTimedOut, firestore, messagesRef]);


  const handleSendMessage = (text: string) => {
    if (!localUser || !authUser || !messagesRef || !sessionRef) return;
    addDocumentNonBlocking(messagesRef, {
      userId: authUser.uid,
      sessionId: sessionId,
      content: text,
      timestamp: serverTimestamp(),
    });
    updateDocumentNonBlocking(sessionRef, { lastActive: serverTimestamp() });
  };
  
  if (isRoomTimedOut) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center p-8 bg-background">
            <div className="text-center">
                <Hourglass className="mx-auto h-16 w-16 text-primary mb-4" />
                <h1 className="text-2xl font-bold text-foreground mb-2">Room Expired</h1>
                <p className="text-muted-foreground mb-6">This room has timed out due to inactivity and has been closed.</p>
                <Button onClick={() => router.push('/')}>Create a New Room</Button>
            </div>
        </div>
    );
  }

  if (isUserLoading || isSessionLoading || !localUser) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-primary"></div>
          <p className="text-lg text-muted-foreground">Entering Vortex...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-primary"></div>
          <p className="text-lg text-muted-foreground">Authenticating...</p>
        </div>
      </div>
    );
  }
  
  return (
    <WebRTCProvider
      firestore={firestore}
      sessionId={sessionId}
      localPeerId={authUser.uid}
    >
      <main className="flex h-screen w-full flex-col p-4 bg-background gap-4">
        <div className="absolute inset-0 -z-10 h-full w-full bg-background bg-[radial-gradient(#2f2f33_1px,transparent_1px)] [background-size:32px_32px]"></div>
        <div className="flex flex-1 gap-4 min-h-0">
          <div className="flex flex-col flex-1 gap-4 min-h-0">
            <ShareLink />
            <div className="flex-1 min-h-0">
              <ChatArea messages={messages} onSendMessage={handleSendMessage} />
            </div>
            <VoiceControls currentUser={localUser} />
          </div>
          <aside className="w-[300px] hidden lg:block">
            <UserList users={users || []} currentUser={localUser} />
          </aside>
        </div>
      </main>
    </WebRTCProvider>
  );
}
