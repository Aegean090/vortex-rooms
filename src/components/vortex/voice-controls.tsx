
"use client";

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Mic, MicOff, Headphones, PhoneOff, HeadphoneOff } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useRouter } from 'next/navigation';
import { type User } from './user-list';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useWebRTC } from '@/lib/webrtc/provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

interface VoiceControlsProps {
    currentUser: User | null;
}

export function VoiceControls({ currentUser }: VoiceControlsProps) {
  const { localStream, isMuted, toggleMute, isDeafened, toggleDeafen } = useWebRTC();
  const [hasMicPermission, setHasMicPermission] = useState(false);
  const [voiceActivity, setVoiceActivity] = useState(false);

  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>();

  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    if (localStream) {
      setHasMicPermission(true);
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      const source = audioContext.createMediaStreamSource(localStream);
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const checkVoiceActivity = () => {
        if (analyserRef.current && !isMuted) {
          analyserRef.current.getByteFrequencyData(dataArray);
          const average = dataArray.reduce((acc, val) => acc + val, 0) / dataArray.length;
          setVoiceActivity(average > 15);
        } else {
            setVoiceActivity(false);
        }
        animationFrameRef.current = requestAnimationFrame(checkVoiceActivity);
      };

      checkVoiceActivity();

      return () => {
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
        if (source) {
          source.disconnect();
        }
        if (audioContext.state !== 'closed') {
          audioContext.close();
        }
      };
    } else {
        setHasMicPermission(false);
    }
  }, [localStream, isMuted]);

  const handleToggleMute = () => {
    if (!hasMicPermission) {
         toast({
          variant: 'destructive',
          title: 'Microphone Not Available',
          description: 'Cannot mute/unmute without microphone access.',
        });
        return;
    }
    toggleMute();
  };

  const handleToggleDeafen = () => {
    toggleDeafen();
  };

  const handleDisconnect = () => {
    router.push('/');
  };

  return (
    <TooltipProvider>
      <div className="flex items-center justify-between p-3 bg-card/50 rounded-lg border border-border">
        <div className="flex items-center gap-3">
          {currentUser && (
            <>
              <div className="relative">
                <Avatar className={cn(
                    "h-10 w-10 ring-2 ring-transparent transition-all duration-100",
                    voiceActivity && !isMuted && "ring-green-500 ring-offset-2 ring-offset-card"
                )}>
                  <AvatarFallback>{currentUser.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              </div>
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
              <Button variant={isMuted ? 'destructive' : 'secondary'} size="icon" onClick={handleToggleMute} disabled={!hasMicPermission}>
                {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isMuted ? 'Unmute' : 'Mute'}</p>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant={isDeafened ? 'destructive' : 'secondary'} size="icon" onClick={handleToggleDeafen}>
                 {isDeafened ? <HeadphoneOff className="h-5 w-5" /> : <Headphones className="h-5 w-5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isDeafened ? 'Undeafen' : 'Deafen'}</p>
            </TooltipContent>
          </Tooltip>
           <AlertDialog>
            <Tooltip>
              <TooltipTrigger asChild>
                 <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="icon">
                    <PhoneOff className="h-5 w-5" />
                  </Button>
                 </AlertDialogTrigger>
              </TooltipTrigger>
              <TooltipContent>
                <p>Disconnect</p>
              </TooltipContent>
            </Tooltip>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Are you sure you want to disconnect?</AlertDialogTitle>
                <AlertDialogDescription>
                  This action will end your session in this room. You can rejoin anytime using the session ID.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDisconnect}>Disconnect</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </TooltipProvider>
  );
}
