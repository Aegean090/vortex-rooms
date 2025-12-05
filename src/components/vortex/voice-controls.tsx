"use client";

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Mic, MicOff, Headphones, PhoneOff, HeadphonesOff } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useRouter } from 'next/navigation';
import { type User } from './user-list';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';

interface VoiceControlsProps {
    currentUser: User | null;
}

export function VoiceControls({ currentUser }: VoiceControlsProps) {
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [hasMicPermission, setHasMicPermission] = useState(false);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    const getMicPermission = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = stream;
        setHasMicPermission(true);
      } catch (error) {
        console.error('Error accessing microphone:', error);
        setHasMicPermission(false);
        toast({
          variant: 'destructive',
          title: 'Microphone Access Denied',
          description: 'Please enable microphone permissions in your browser settings to use voice chat.',
        });
      }
    };

    getMicPermission();

    return () => {
      audioStreamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, [toast]);

  const toggleMute = () => {
    if (!hasMicPermission) {
         toast({
          variant: 'destructive',
          title: 'Microphone Not Available',
          description: 'Cannot mute/unmute without microphone access.',
        });
        return;
    }
    const newMutedState = !isMuted;
    setIsMuted(newMutedState);
    if (audioStreamRef.current) {
        audioStreamRef.current.getAudioTracks().forEach(track => {
            track.enabled = !newMutedState;
        });
    }
    if (newMutedState && isDeafened) {
      setIsDeafened(false);
    }
  };

  const toggleDeafen = () => {
    const newDeafenedState = !isDeafened;
    setIsDeafened(newDeafenedState);
    // When deafening, we should also mute. When un-deafening, we don't automatically unmute.
    if (newDeafenedState) {
        setIsMuted(true);
        if (audioStreamRef.current) {
            audioStreamRef.current.getAudioTracks().forEach(track => {
                track.enabled = false;
            });
        }
    }
  };

  const handleDisconnect = () => {
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => track.stop());
    }
    router.push('/');
  };

  return (
    <TooltipProvider>
      <div className="flex items-center justify-between p-3 bg-card/50 rounded-lg border border-border">
        <div className="flex items-center gap-3">
          {currentUser && (
            <>
              <Avatar className="h-10 w-10">
                <AvatarFallback>{currentUser.name.substring(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div>
                <p className="font-semibold text-sm">{currentUser.name}</p>
                 <p className={`text-xs ${hasMicPermission ? 'text-green-400' : 'text-red-400'}`}>
                   {hasMicPermission ? 'Voice Connected' : 'No Mic Access'}
                 </p>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant={isMuted ? 'destructive' : 'secondary'} size="icon" onClick={toggleMute} disabled={!hasMicPermission}>
                {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isMuted ? 'Unmute' : 'Mute'}</p>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant={isDeafened ? 'destructive' : 'secondary'} size="icon" onClick={toggleDeafen}>
                 {isDeafened ? <HeadphonesOff className="h-5 w-5" /> : <Headphones className="h-5 w-s" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isDeafened ? 'Undeafen' : 'Deafen'}</p>
            </TooltipContent>
          </Tooltip>
           <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="destructive" size="icon" onClick={handleDisconnect}>
                <PhoneOff className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Disconnect</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
}
