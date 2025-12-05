"use client";

import { useEffect, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Copy, Link as LinkIcon } from 'lucide-react';

export function ShareLink() {
  const [url, setUrl] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    setUrl(window.location.href);
  }, []);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(url);
    toast({
      title: 'Link Copied!',
      description: 'You can now share it with others to join.',
    });
  };

  return (
    <div className="p-4 bg-card/50 rounded-lg border border-border">
      <div className="flex items-center gap-4">
        <div className="relative flex-grow">
          <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={url} readOnly className="pr-12 pl-10 bg-background" />
        </div>
        <Button variant="ghost" size="icon" onClick={copyToClipboard} aria-label="Copy link">
          <Copy className="h-5 w-5 text-primary" />
        </Button>
      </div>
    </div>
  );
}
