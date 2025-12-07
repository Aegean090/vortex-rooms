
"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Sparkles, LogIn } from 'lucide-react';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { initiateAnonymousSignIn } from '@/firebase/non-blocking-login';
import { nanoid } from 'nanoid';
import Link from 'next/link';

export default function HomePage() {
  const router = useRouter();
  const firestore = useFirestore();
  const auth = useAuth();
  const { user: authUser, isUserLoading } = useUser();

  // Sign in user anonymously if not already signed in
  useEffect(() => {
    if (!isUserLoading && !authUser && auth) {
      initiateAnonymousSignIn(auth);
    }
  }, [authUser, isUserLoading, auth]);

  const createRoom = async () => {
    if (!authUser || !firestore) {
      console.error("User not authenticated or Firestore not available, cannot create room.");
      return;
    }
    try {
      const newSessionId = nanoid(5);
      // We are not creating the session document here anymore.
      // The session document will be created when the first user joins in the setup page.
      // This prevents creating empty session documents if the user abandons the setup.
      router.push(`/session/${newSessionId}/setup`);
    } catch (error) {
      console.error("Error preparing to create room:", error);
    }
  };

  const joinRoom = () => {
    router.push('/join');
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <div className="absolute inset-0 -z-10 h-full w-full bg-background bg-[radial-gradient(#2f2f33_1px,transparent_1px)] [background-size:32px_32px]"></div>
      <Card className="w-full max-w-md shadow-2xl bg-card/80 backdrop-blur-sm border-primary/20">
        <CardHeader className="text-center">
          <div className="flex justify-center items-center mb-4">
             <div className="p-3 rounded-full bg-primary/20 border border-primary/50">
               <Sparkles className="h-8 w-8 text-primary" />
             </div>
          </div>
          <CardTitle className="text-4xl font-bold tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-primary to-accent">Vortex</CardTitle>
          <CardDescription className="text-muted-foreground pt-2">
            Instant, ephemeral voice and text chat rooms.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            <Button
              onClick={createRoom}
              className="w-full h-12 text-lg font-semibold"
              size="lg"
              disabled={isUserLoading || !authUser}
            >
              <Sparkles className="mr-2 h-5 w-5" />
              {isUserLoading ? 'Connecting...' : 'Create a New Room'}
            </Button>
            <Button
              onClick={joinRoom}
              className="w-full h-12 text-lg font-semibold"
              size="lg"
              variant="secondary"
              disabled={isUserLoading || !authUser}
            >
              <LogIn className="mr-2 h-5 w-5" />
              Join a Room
            </Button>
            <div className="flex justify-center pt-4">
               <a href="https://www.buymeacoffee.com/aegean09" target="_blank" rel="noopener noreferrer">
                 <img src="https://img.buymeacoffee.com/button-api/?text=Buy me a coffee&emoji=&slug=aegean09&button_colour=7afdff&font_colour=000000&font_family=Lato&outline_colour=000000&coffee_colour=FFDD00" alt="Buy Me A Coffee" />
                </a>
            </div>
          </div>
        </CardContent>
      </Card>
      <footer className="absolute bottom-4 text-center text-xs text-muted-foreground">
        <p>No sign-up required. Your session is temporary.</p>
      </footer>
    </main>
  );
}
