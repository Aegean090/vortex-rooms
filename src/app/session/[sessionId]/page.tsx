'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  ChatArea,
  type Message as ChatMessage,
} from '@/components/vortex/chat-area';
import { UserList, type User as UIVer } from '@/components/vortex/user-list';
import { ShareLink } from '@/components/vortex/share-link';
import {
  useAuth,
  useCollection,
  useDoc,
  useFirestore,
  useMemoFirebase,
  useUser,
} from '@/firebase';
import { initiateAnonymousSignIn } from '@/firebase/non-blocking-login';
import {
  collection,
  doc,
  serverTimestamp,
  getDocs,
  writeBatch,
  deleteDoc,
  setDoc,
  addDoc,
  Timestamp,
} from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { WebRTCProvider } from '@/lib/webrtc/provider';

const VoiceControls = dynamic(
  () =>
    import('@/components/vortex/voice-controls').then(
      (mod) => mod.VoiceControls
    ),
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
  const [username, setUsername] = useState<string | null>(null);

  // Firestore references
  const sessionRef = useMemoFirebase(
    () => (firestore ? doc(firestore, 'sessions', sessionId) : null),
    [firestore, sessionId]
  );
  const usersRef = useMemoFirebase(
    () =>
      firestore
        ? collection(firestore, 'sessions', sessionId, 'users')
        : null,
    [firestore, sessionId]
  );
  const messagesRef = useMemoFirebase(
    () =>
      firestore
        ? collection(firestore, 'sessions', sessionId, 'messages')
        : null,
    [firestore, sessionId]
  );

  const { data: sessionData, isLoading: isSessionLoading } =
    useDoc<any>(sessionRef);
  const { data: users, isLoading: usersLoading } =
    useCollection<UIVer>(usersRef);
  const { data: messagesData, isLoading: messagesLoading } =
    useCollection<any>(messagesRef);

  useEffect(() => {
    if (!isSessionLoading && !sessionData) {
      router.push('/');
    }
  }, [isSessionLoading, sessionData, router]);

  // Get username from sessionStorage on mount
  useEffect(() => {
    if (!sessionId) return;
    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
    const setupComplete = sessionStorage.getItem(`vortex-setup-complete-${sessionId}`);

    if (setupComplete !== 'true' || !storedUsername) {
      router.replace(`/session/${sessionId}/setup`);
    } else {
      setUsername(storedUsername);
    }
  }, [sessionId, router]);


  // Sign in user anonymously if not already signed in
  useEffect(() => {
    if (!isUserLoading && !authUser && auth) {
      initiateAnonymousSignIn(auth);
    }
  }, [authUser, isUserLoading, auth]);

  // Effect for joining and leaving the session
  useEffect(() => {
    if (!firestore || !authUser || !sessionId || !username) {
      return;
    }

    const userDocRef = doc(firestore, 'sessions', sessionId, 'users', authUser.uid);
    
    // Join the room by setting the user document
    setDoc(userDocRef, { id: authUser.uid, name: username, sessionId }, { merge: true });
    
    // This function will be called ONLY when the user closes the tab/browser
    const handleLeave = async () => {
      if (firestore && authUser && usersRef && sessionRef) {
          try {
              const usersSnapshot = await getDocs(usersRef);
              if (usersSnapshot.size <= 1) {
                  // This is the last user, delete the whole session
                  const batch = writeBatch(firestore);
                  batch.delete(userDocRef);
                  batch.delete(sessionRef); // Also delete the parent session doc
                  await batch.commit();
              } else {
                  // Not the last user, just delete self
                  await deleteDoc(userDocRef);
              }
          } catch (error) {
              // This might fail if browser closes too fast, but it's our best effort
              console.error("Error during cleanup on leaving:", error);
          }
      }
    };

    window.addEventListener('beforeunload', handleLeave);

    // This cleanup runs when the component unmounts for any other reason (like navigating away)
    return () => {
      window.removeEventListener('beforeunload', handleLeave);
      handleLeave(); // Try to clean up on navigation too
    };
  }, [firestore, authUser, sessionId, username, usersRef, sessionRef]);


  // Map Firestore messages to component messages
  const messages: ChatMessage[] = useMemo(() => {
    if (!messagesData || !users) return [];
    return messagesData
      .map((msg) => {
        const user = users.find((u) => u.id === msg.userId);
        return {
          id: msg.id,
          user: user || { id: msg.userId, name: 'Unknown' },
          text: msg.content,
          timestamp: msg.timestamp, // Keep as Timestamp for sorting
        };
      })
      .sort((a, b) => {
        const timeA = (a.timestamp as Timestamp)?.toMillis() || 0;
        const timeB = (b.timestamp as Timestamp)?.toMillis() || 0;
        return timeA - timeB;
      })
      .map((msg) => ({
        ...msg,
        timestamp:
          (msg.timestamp as Timestamp)?.toDate()?.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }) || 'sending...',
      }));
  }, [messagesData, users]);

  const handleSendMessage = (text: string) => {
    if (!username || !authUser || !messagesRef || !sessionRef) return;
    addDoc(messagesRef, {
      userId: authUser.uid,
      sessionId: sessionId,
      content: text,
      timestamp: serverTimestamp(),
    }).catch((e) => console.error('Error sending message: ', e));
  };

  const currentUserForUI: UIVer | null = useMemo(() => {
    if (authUser && username) {
      return { id: authUser.uid, name: username };
    }
    return null;
  }, [authUser, username]);

  if (isUserLoading || usersLoading || !username || !authUser) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-primary"></div>
          <p className="text-lg text-muted-foreground">Entering Vortex...</p>
        </div>
      </div>
    );
  }

  // This check is now robust because of the improved loading state management
  if (isSessionLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-primary"></div>
          <p className="text-lg text-muted-foreground">Locating Session...</p>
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
            <VoiceControls currentUser={currentUserForUI} />
          </div>
          <aside className="w-[300px] hidden lg:block">
            <UserList users={users || []} currentUser={currentUserForUI} />
          </aside>
        </div>
      </main>
    </WebRTCProvider>
  );
}
