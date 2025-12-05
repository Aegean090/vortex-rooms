"use client";

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Sparkles } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { addDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { collection, serverTimestamp } from 'firebase/firestore';

export default function HomePage() {
  const router = useRouter();
  const firestore = useFirestore();

  const createRoom = async () => {
    const sessionsCollection = collection(firestore, 'sessions');
    const newSessionRef = await addDocumentNonBlocking(sessionsCollection, {
      createdAt: serverTimestamp(),
      sessionLink: '', // This will be updated after we get the ID
    });
    
    // In a real scenario, you might want to update the document with its own link,
    // but for now, we'll just redirect.
    router.push(`/session/${newSessionRef.id}`);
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
            <p className="text-center text-sm text-foreground/80">
              Click the button below to generate a unique, shareable link and start a new session.
            </p>
            <Button
              onClick={createRoom}
              className="w-full h-12 text-lg font-semibold"
              size="lg"
            >
              Create Room
            </Button>
          </div>
        </CardContent>
      </Card>
      <footer className="absolute bottom-4 text-center text-xs text-muted-foreground">
        <p>No sign-up required. Your session is temporary.</p>
      </footer>
    </main>
  );
}
