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
import { collection, doc, serverTimestamp, getDocs, writeBatch, deleteDoc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { WebRTCProvider } from '@/lib/webrtc/provider';

const VoiceControls = dynamic(
  () => import('@/components/vortex/voice-controls').then((mod) => mod.VoiceControls),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[76px] w-full" />,
  }
);

export default function SessionPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const auth = useAuth();
  const firestore = useFirestore();

  const { user: authUser, isUserLoading } = useUser();
  const [localUser, setLocalUser] = useState<UIVer | null>(null);

  // Firestore references
  const sessionRef = useMemoFirebase(() => firestore ? doc(firestore, 'sessions', sessionId) : null, [firestore, sessionId]);
  const usersRef = useMemoFirebase(() => firestore ? collection(firestore, 'sessions', sessionId, 'users') : null, [firestore, sessionId]);
  const messagesRef = useMemoFirebase(() => firestore ? collection(firestore, 'sessions', sessionId, 'messages') : null, [firestore, sessionId]);
  const callsRef = useMemoFirebase(() => firestore ? collection(firestore, 'sessions', sessionId, 'calls') : null, [firestore, sessionId]);

  const { data: sessionData, isLoading: isSessionLoading } = useDoc<any>(sessionRef);
  const { data: users, isLoading: usersLoading } = useCollection<UIVer>(usersRef);
  const { data: messagesData, isLoading: messagesLoading } = useCollection<any>(messagesRef);

  // Ensure user has gone through setup
  useEffect(() => {
    if (!sessionId) return;
    const setupComplete = sessionStorage.getItem(`vortex-setup-complete-${sessionId}`);
    if (setupComplete !== 'true') {
      router.replace(`/session/${sessionId}/setup`);
    }
  }, [sessionId, router]);


  // Sign in user anonymously if not already signed in
  useEffect(() => {
    if (!isUserLoading && !authUser && auth) {
      initiateAnonymousSignIn(auth);
    }
  }, [authUser, isUserLoading, auth]);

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

  // Join, Leave and In-Session Activity
  useEffect(() => {
    if (!authUser || !usersRef || !sessionId || !sessionRef || !firestore || !callsRef) return;
    
    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
    const userDocRef = doc(usersRef, authUser.uid);

    if (storedUsername) {
      const userPayload: UIVer = { id: authUser.uid, name: storedUsername };
      setLocalUser(userPayload);
      setDocumentNonBlocking(userDocRef, { id: authUser.uid, name: storedUsername, sessionId }, { merge: true });
    } else {
      router.replace(`/session/${sessionId}/setup`);
      return;
    }

    // Periodically check for empty rooms and clean them up
    const cleanupInterval = setInterval(() => {
      if (document.hasFocus()) { 
        getDocs(usersRef).then(snapshot => {
          if (snapshot.empty) {
            console.log(`Room ${sessionId} is empty. This client will clean it up.`);
            clearInterval(cleanupInterval); // Stop further checks

            const batch = writeBatch(firestore);
            
            // Delete messages
            getDocs(messagesRef).then(messagesSnapshot => {
              messagesSnapshot.forEach(doc => batch.delete(doc.ref));

              // Delete calls
              getDocs(callsRef).then(callsSnapshot => {
                callsSnapshot.forEach(doc => batch.delete(doc.ref));

                // Finally delete the session doc
                batch.delete(sessionRef);

                // Commit the batch
                batch.commit().then(() => {
                   console.log(`Successfully cleaned up room ${sessionId}.`);
                }).catch(err => console.error("Error during batch deletion:", err));
              });
            });
          }
        });
      }
    }, 60 * 1000); // every minute

    // Function to handle leaving
    const handleLeave = () => {
        deleteDocumentNonBlocking(userDocRef);
    };

    // Use beforeunload for tab/browser close
    window.addEventListener('beforeunload', handleLeave);

    return () => {
        clearInterval(cleanupInterval);
        handleLeave(); // Also trigger on component unmount (e.g., navigating away)
        window.removeEventListener('beforeunload', handleLeave);
    };

  }, [authUser, sessionId, usersRef, router, sessionRef, firestore, messagesRef, callsRef]);


  const handleSendMessage = (text: string) => {
    if (!localUser || !authUser || !messagesRef || !sessionRef) return;
    addDocumentNonBlocking(messagesRef, {
      userId: authUser.uid,
      sessionId: sessionId,
      content: text,
      timestamp: serverTimestamp(),
    });
  };
  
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

  // If the session doesn't exist anymore after loading, redirect to home
  if (!isSessionLoading && !sessionData) {
      router.push('/');
      return (
        <div className="flex h-screen w-full items-center justify-center bg-background">
            <p className="text-lg text-muted-foreground">Room not found. Redirecting...</p>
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
