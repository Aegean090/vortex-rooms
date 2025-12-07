
"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Copy, Link as LinkIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function ShareLink() {
  const [url, setUrl] = useState('');
  const { toast } = useToast();
  const params = useParams();
  const sessionId = params.sessionId as string;

  useEffect(() => {
    setUrl(window.location.href);
  }, []);

  const copyToClipboard = (textToCopy: string, type: 'link' | 'id') => {
    navigator.clipboard.writeText(textToCopy);
    toast({
      title: `${type === 'link' ? 'Link' : 'Session ID'} Copied!`,
      description: `You can now share it with others to join.`,
    });
  };

  return (
    <div className="p-4 bg-card/50 rounded-lg border border-border space-y-3">
        <p className="text-sm font-medium text-foreground">Share this room</p>
        <div className="flex items-center gap-2">
            <div className="relative flex-grow">
            <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={url} readOnly className="pr-10 pl-10 bg-background" />
             <Button variant="ghost" size="icon" onClick={() => copyToClipboard(url, 'link')} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" aria-label="Copy link">
                <Copy className="h-4 w-4 text-primary" />
            </Button>
            </div>
        </div>
        <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-xs">Session ID</Badge>
            <Input value={sessionId} readOnly className="flex-grow bg-background pr-10 h-9" />
            <Button variant="ghost" size="icon" onClick={() => copyToClipboard(sessionId, 'id')} className="h-8 w-8" aria-label="Copy Session ID">
                <Copy className="h-4 w-4 text-primary" />
            </Button>
        </div>
    </div>
  );
}
