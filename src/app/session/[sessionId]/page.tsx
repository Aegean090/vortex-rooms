'use client';

import {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from 'react';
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
} from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { WebRTCProvider } from '@/lib/webrtc/provider';
import { Button } from '@/components/ui/button';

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
  const [localUser, setLocalUser] = useState<UIVer | null>(null);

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

  const { data: sessionData, isLoading: isSessionLoading } = useDoc<any>(sessionRef);
  const { data: users, isLoading: usersLoading } = useCollection<UIVer>(usersRef);
  const { data: messagesData, isLoading: messagesLoading } = useCollection<any>(messagesRef);

  // Redirect user if setup is not complete
  useEffect(() => {
    if (!sessionId) return;
    const setupComplete = sessionStorage.getItem(
      `vortex-setup-complete-${sessionId}`
    );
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
  
  // If the session doesn't exist anymore after loading, redirect to home
  useEffect(() => {
    if (!isSessionLoading && !sessionData) {
      router.push('/');
    }
  }, [isSessionLoading, sessionData, router]);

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

  // Join, Leave and In-Session Activity
  useEffect(() => {
    if (!authUser || !firestore || !sessionId) return;

    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
    if (!storedUsername) {
      router.replace(`/session/${sessionId}/setup`);
      return;
    }

    const userDocRef = doc(firestore, 'sessions', sessionId, 'users', authUser.uid);
    const usersCollectionRef = collection(firestore, 'sessions', sessionId, 'users');
    const sessionDocRef = doc(firestore, 'sessions', sessionId);
    
    const userPayload: UIVer = { id: authUser.uid, name: storedUsername };
    setLocalUser(userPayload);
    setDoc(userDocRef, { id: authUser.uid, name: storedUsername, sessionId }, { merge: true });

    const handleLeave = async () => {
      if (!firestore || !authUser) return;
      
      try {
        const usersSnapshot = await getDocs(usersCollectionRef);
        // If this is the last user, delete the whole session
        if (usersSnapshot.size <= 1) {
          const batch = writeBatch(firestore);
          batch.delete(sessionDocRef); // Delete the main session document
          batch.delete(userDocRef);   // Delete the user's own document
          await batch.commit();
        } else {
          // Not the last user, just delete self
          await deleteDoc(userDocRef);
        }
      } catch (error) {
        console.error("Error during cleanup on leave:", error);
        // Fallback to just deleting the user doc if batch fails
        await deleteDoc(userDocRef).catch(e => console.error("Fallback user delete failed:", e));
      }
    };

    // This handles tab/browser closing
    window.addEventListener('beforeunload', handleLeave);

    return () => {
      // This is the cleanup function that runs when the component unmounts
      handleLeave();
      window.removeEventListener('beforeunload', handleLeave);
    };
  // IMPORTANT: Use stable dependencies to prevent re-running this effect unnecessarily
  }, [authUser, firestore, sessionId, router]);

  const handleSendMessage = (text: string) => {
    if (!localUser || !authUser || !messagesRef || !sessionRef) return;
    addDoc(messagesRef, {
      userId: authUser.uid,
      sessionId: sessionId,
      content: text,
      timestamp: serverTimestamp(),
    }).catch((e) => console.error('Error sending message: ', e));
  };

  if (isUserLoading || usersLoading || !localUser) {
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

  // If the session doesn't exist anymore after loading, we should not render the main page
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
  
  if (!sessionData) {
    // The useEffect hook will handle the redirection.
    // Render a loading/redirecting state to prevent rendering the main UI.
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-lg text-muted-foreground">
            Room not found or has expired.
          </p>
          <p className="text-sm text-muted-foreground">
            Redirecting you to the home page...
          </p>
          <Button onClick={() => router.push('/')}>Go to Home</Button>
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
