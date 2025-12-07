
"use client";

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { User, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface UsernameDialogProps {
  open: boolean;
  onUsernameSubmit: (username: string) => void;
}

export function UsernameDialog({ open, onUsernameSubmit }: UsernameDialogProps) {
  const [name, setName] = useState('');
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) {
      onUsernameSubmit(name.trim());
    }
  };

  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false} className="sm:max-w-[425px]" onInteractOutside={(e) => e.preventDefault()}>
         <Button variant="ghost" size="icon" className="absolute right-4 top-4 h-8 w-8" onClick={() => router.push('/')}>
            <ArrowLeft className="h-4 w-4" />
        </Button>
        <form onSubmit={handleSubmit}>
          <DialogHeader className="pt-8 sm:pt-2">
            <DialogTitle>Enter the Vortex</DialogTitle>
            <DialogDescription>
              Choose a username to join the session. This is temporary and only for this room.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your cool name"
                className="pl-10"
                autoComplete="off"
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" className="w-full">
              Join Session
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
