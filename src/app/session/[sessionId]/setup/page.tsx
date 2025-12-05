"use client";

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth, useUser } from '@/firebase';
import { initiateAnonymousSignIn } from '@/firebase/non-blocking-login';
import { UsernameDialog } from '@/components/vortex/username-dialog';
import { DeviceSetup } from '@/components/vortex/device-setup';

export default function SetupPage() {
  const router = useRouter();
  const params = useParams();
  const sessionId = params.sessionId as string;
  const auth = useAuth();
  const { user: authUser, isUserLoading } = useUser();
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    if (!isUserLoading && !authUser && auth) {
      initiateAnonymousSignIn(auth);
    }
  }, [authUser, isUserLoading, auth]);

  useEffect(() => {
    if (authUser && sessionId) {
      const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
      if (storedUsername) {
        setUsername(storedUsername);
      }
    }
  }, [authUser, sessionId]);
  
  const handleUsernameSubmit = (name: string) => {
    sessionStorage.setItem(`vortex-username-${sessionId}`, name);
    setUsername(name);
  };

  const handleSetupComplete = () => {
    sessionStorage.setItem(`vortex-setup-complete-${sessionId}`, 'true');
    router.push(`/session/${sessionId}`);
  };

  if (isUserLoading || !authUser) {
     return (
        <div className="flex h-screen w-full items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-primary"></div>
            <p className="text-lg text-muted-foreground">Preparing Setup...</p>
          </div>
        </div>
    );
  }
  
  if (!username) {
    return <UsernameDialog open={true} onUsernameSubmit={handleUsernameSubmit} />;
  }

  return <DeviceSetup username={username} onSetupComplete={handleSetupComplete} />;
}
