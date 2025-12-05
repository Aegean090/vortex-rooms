"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ChatArea, type Message } from '@/components/vortex/chat-area';
import { UserList, type User } from '@/components/vortex/user-list';
import { UsernameDialog } from '@/components/vortex/username-dialog';
import { VoiceControls } from '@/components/vortex/voice-controls';
import { ShareLink } from '@/components/vortex/share-link';

// Dummy data to showcase the UI. In a real app, this would come from a WebSocket server.
const DUMMY_USERS: User[] = [
  { id: '1', name: 'SynthWaveRider' },
  { id: '2', name: 'CyberFunk' },
  { id: '3', name: 'GlitchMaster' },
];

const DUMMY_MESSAGES: Message[] = [
  { id: '1', user: DUMMY_USERS[0], text: 'Welcome to the Vortex!', timestamp: '10:30 PM' },
  { id: '2', user: DUMMY_USERS[1], text: 'This UI is sick! 🔥', timestamp: '10:31 PM' },
  { id: '3', user: DUMMY_USERS[2], text: 'Anyone up for a voice chat?', timestamp: '10:32 PM' },
];

export default function SessionPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>(DUMMY_USERS);
  const [messages, setMessages] = useState<Message[]>(DUMMY_MESSAGES);
  const [isUsernameDialogOpen, setIsUsernameDialogOpen] = useState(false);

  useEffect(() => {
    // Check for username in session storage to persist across reloads
    const storedUsername = sessionStorage.getItem(`vortex-username-${sessionId}`);
    if (storedUsername) {
      const user = { id: 'user-' + Date.now().toString(), name: storedUsername };
      setCurrentUser(user);
      // In a real app, you would announce the new user to others via WebSocket
      // and receive the full user list from the server.
      setUsers(prev => [...prev, user]);
    } else {
      setIsUsernameDialogOpen(true);
    }
  }, [sessionId]);

  const handleUsernameSubmit = (username: string) => {
    sessionStorage.setItem(`vortex-username-${sessionId}`, username);
    const newUser = { id: 'user-' + Date.now().toString(), name: username };
    setCurrentUser(newUser);
    // In a real app, this would come from the server after joining
    setUsers(prev => [...prev, newUser]); 
    setIsUsernameDialogOpen(false);
  };

  const handleSendMessage = (text: string) => {
    if (!currentUser) return;
    const newMessage: Message = {
      id: 'msg-' + Date.now().toString(),
      user: currentUser,
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    // In a real app, you would send this message over a websocket
    setMessages(prev => [...prev, newMessage]);
  };
  
  if (!currentUser) {
    return <UsernameDialog open={isUsernameDialogOpen} onUsernameSubmit={handleUsernameSubmit} />;
  }

  return (
    <main className="flex h-screen w-full flex-col p-4 bg-background gap-4">
        <div className="absolute inset-0 -z-10 h-full w-full bg-background bg-[radial-gradient(#2f2f33_1px,transparent_1px)] [background-size:32px_32px]"></div>
        <div className="flex flex-1 gap-4 min-h-0">
            <div className="flex flex-col flex-1 gap-4 min-h-0">
                <ShareLink />
                <div className="flex-1 min-h-0">
                    <ChatArea messages={messages} onSendMessage={handleSendMessage} />
                </div>
                <VoiceControls currentUser={currentUser}/>
            </div>
            <aside className="w-[300px] hidden lg:block">
                <UserList users={users} currentUser={currentUser} />
            </aside>
        </div>
    </main>
  );
}
