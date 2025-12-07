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

  // Effect to handle session existence and redirect
  useEffect(() => {
    if (!isSessionLoading && !sessionData) {
      router.push('/');
    }
  }, [isSessionLoading, sessionData, router]);

  // Redirect user if setup is not complete and get username
  useEffect(() => {
    if (!sessionId) return;
    const setupComplete = sessionStorage.getItem(
      `vortex-setup-complete-${sessionId}`
    );
    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);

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
    // Wait until we have all the necessary info
    if (!firestore || !authUser || !sessionId || !username) {
      return;
    }

    const userDocRef = doc(firestore, 'sessions', sessionId, 'users', authUser.uid);
    
    // Join the room by setting the user document
    setDoc(userDocRef, { id: authUser.uid, name: username, sessionId }, { merge: true });

    // This function will be called ONLY when the user closes the tab/browser
    const handleLeave = () => {
        if (firestore && authUser) {
            // This is a synchronous-like operation that browsers try to complete.
            // We just fire-and-forget, no complex async logic.
            deleteDoc(doc(firestore, 'sessions', sessionId, 'users', authUser.uid));
        }
    };

    window.addEventListener('beforeunload', handleLeave);

    // This cleanup runs when the component unmounts for any reason
    return () => {
      window.removeEventListener('beforeunload', handleLeave);
      // Perform the same simple delete on component unmount
      if (firestore && authUser) {
          deleteDoc(userDocRef);
      }
    };
  }, [firestore, authUser, sessionId, username]); // Reruns ONLY if these core IDs change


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
        const timeA = a.timestamp?.toMillis() || 0;
        const timeB = b.timestamp?.toMillis() || 0;
        return timeA - timeB;
      })
      .map((msg) => ({
        ...msg,
        timestamp:
          msg.timestamp?.toDate()?.toLocaleTimeString([], {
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

  // This should only be evaluated after the initial loading states are false.
  // The redirect logic is handled by the useEffect at the top.
  if (!sessionData) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-lg text-muted-foreground">
            Room not found. Redirecting...
          </p>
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
