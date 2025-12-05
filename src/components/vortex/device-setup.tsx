"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Mic, Check, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';

interface DeviceSetupProps {
  username: string;
  onSetupComplete: () => void;
}

export function DeviceSetup({ username, onSetupComplete }: DeviceSetupProps) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [voiceActivity, setVoiceActivity] = useState(false);
  const [volume, setVolume] = useState(0);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>();
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const cleanupAudio = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = undefined;
    }
    if (mediaStreamSourceRef.current) {
        mediaStreamSourceRef.current.disconnect();
        mediaStreamSourceRef.current = null;
    }
    if (analyserRef.current) {
        analyserRef.current.disconnect();
        analyserRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(console.error);
    }
    audioContextRef.current = null;
    setVoiceActivity(false);
    setVolume(0);
  }, []);
  
  const setupAudio = useCallback((stream: MediaStream) => {
    if (audioContextRef.current) {
        cleanupAudio();
    }
    
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    audioContextRef.current = audioContext;

    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.5;
    analyserRef.current = analyser;

    mediaStreamSourceRef.current = audioContext.createMediaStreamSource(stream);
    mediaStreamSourceRef.current.connect(analyser);

    // Loopback: connect source to destination to hear yourself
    mediaStreamSourceRef.current.connect(audioContext.destination);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const checkVoiceActivity = () => {
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(dataArray);
        const average = dataArray.reduce((acc, val) => acc + val, 0) / dataArray.length;
        setVoiceActivity(average > 10);
        // Scale volume for the progress bar, ensuring it's noticeable.
        let scaledVolume = Math.min(100, Math.floor(average * 2));
        if (scaledVolume > 5 && scaledVolume < 20) scaledVolume = 20; // make small sounds more visible
        setVolume(scaledVolume);
      }
      animationFrameRef.current = requestAnimationFrame(checkVoiceActivity);
    };

    checkVoiceActivity();
  }, [cleanupAudio]);

  const requestMicPermission = useCallback(async () => {
    // First, clean up any existing streams and audio contexts.
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    cleanupAudio();
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setLocalStream(stream);
      setMicPermission('granted');
      setupAudio(stream);
    } catch (error) {
      console.error('Error accessing media devices.', error);
      setMicPermission('denied');
    }
  }, [cleanupAudio, setupAudio, localStream]);
  
  // Effect to clean up everything on component unmount
  useEffect(() => {
    return () => {
      if(localStream) {
          localStream.getTracks().forEach(track => track.stop());
      }
      cleanupAudio();
    };
  }, [localStream, cleanupAudio]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 bg-background">
      <div className="absolute inset-0 -z-10 h-full w-full bg-background bg-[radial-gradient(#2f2f33_1px,transparent_1px)] [background-size:32px_32px]"></div>
      <Card className="w-full max-w-lg shadow-2xl bg-card/80 backdrop-blur-sm border-primary/20">
        <CardHeader>
          <CardTitle className="text-2xl">Device Setup</CardTitle>
          <CardDescription>Let's check your microphone and speakers before you join.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4 p-4 rounded-lg bg-background">
            <div className="relative">
                <Avatar className={cn(
                    "h-16 w-16 ring-2 ring-transparent transition-all duration-100",
                    voiceActivity && "ring-green-500 ring-offset-2 ring-offset-background"
                )}>
                <AvatarFallback>{username.substring(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            </div>
            <div className="flex-1 space-y-2">
              <p className="font-semibold">{username}</p>
              <div className='h-6'>
                {micPermission === 'granted' && <p className="text-sm text-muted-foreground">Speak into your mic. You should hear yourself.</p>}
                 {micPermission === 'prompt' && <p className="text-sm text-muted-foreground">Grant microphone access to begin testing.</p>}
              </div>
              <Progress value={volume} className="w-full h-2" />
            </div>
          </div>
          {micPermission === 'prompt' && (
            <Button className="w-full" onClick={requestMicPermission}>
              <Mic className="mr-2 h-4 w-4" /> Allow Microphone Access
            </Button>
          )}
          {micPermission === 'denied' && (
             <div className="flex flex-col items-center text-center gap-4 p-4 rounded-lg border border-destructive/50 bg-destructive/20">
                <AlertCircle className="w-10 h-10 text-destructive"/>
                <p className="text-destructive font-medium">Microphone access denied.</p>
                <p className="text-sm text-muted-foreground">You need to grant microphone access in your browser's settings to continue.</p>
                <Button variant="secondary" onClick={requestMicPermission}>Retry</Button>
            </div>
          )}
          {micPermission === 'granted' && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-green-500/50 bg-green-500/20 text-green-400">
                <Check className="h-5 w-5"/>
                <p className="text-sm font-medium">Microphone connected. You should be able to hear yourself speak.</p>
            </div>
          )}
        </CardContent>
        <CardFooter>
          <Button className="w-full" onClick={onSetupComplete} disabled={micPermission !== 'granted'}>
            Join Session
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
