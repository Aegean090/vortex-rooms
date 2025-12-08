
'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Volume2, Users } from 'lucide-react';
import { type User } from './user-list';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface SubSession {
  id: string;
  name: string;
}

interface SubSessionListProps {
  subSessions: SubSession[];
  users: User[];
  currentUser: User | null;
  onSubSessionChange: (subSessionId: string) => void;
}

export function SubSessionList({ subSessions, users, currentUser, onSubSessionChange }: SubSessionListProps) {
  const [openItems, setOpenItems] = useState<string[]>([]);

  useEffect(() => {
    // When the component mounts or the current user's sub-session changes from outside,
    // ensure the current channel is open.
    if (currentUser?.subSessionId && !openItems.includes(currentUser.subSessionId)) {
      setOpenItems(prev => [...prev, currentUser.subSessionId!]);
    }
    // We only want this to run when the user's channel changes, not on every `openItems` change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.subSessionId]);

  const usersBySubSession = useMemo(() => {
    const grouped: Record<string, User[]> = {};
    for (const subSession of subSessions) {
      grouped[subSession.id] = [];
    }
    for (const user of users) {
      if (user.subSessionId && grouped[user.subSessionId]) {
        grouped[user.subSessionId].push(user);
      }
    }
    return grouped;
  }, [users, subSessions]);
  
  const handleJoinChannel = (subSessionId: string) => {
    onSubSessionChange(subSessionId);
    // When joining, make sure the new channel's accordion is open
    if (!openItems.includes(subSessionId)) {
      setOpenItems(prev => [...prev, subSessionId]);
    }
  };


  return (
    <div className="w-full h-full flex flex-col bg-card/50 rounded-lg border border-border p-2">
      <div className="flex items-center p-2 mb-2">
         <Users className="h-5 w-5 mr-2 text-muted-foreground"/>
         <h2 className="text-lg font-semibold tracking-tight">Channels</h2>
      </div>
      <Accordion 
        type="multiple" 
        value={openItems}
        onValueChange={setOpenItems}
        className="w-full overflow-y-auto"
      >
        {subSessions.map((subSession) => {
          const sessionUsers = usersBySubSession[subSession.id] || [];
          const isCurrentUserInSession = currentUser?.subSessionId === subSession.id;

          return (
            <AccordionItem value={subSession.id} key={subSession.id} className="border-b-0">
              <div className={cn(
                "flex items-center justify-between py-2 px-3 rounded-md text-sm font-medium hover:bg-accent/50",
                openItems.includes(subSession.id) && "bg-accent/80"
              )}>
                <AccordionTrigger
                  className="flex-1 p-0 hover:no-underline"
                >
                  <div className="flex items-center gap-2">
                    <Volume2 className="h-4 w-4" />
                    <span>{subSession.name}</span>
                  </div>
                </AccordionTrigger>
                {!isCurrentUserInSession && (
                   <Button 
                      variant="secondary" 
                      size="sm" 
                      className="h-6 px-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJoinChannel(subSession.id);
                      }}
                    >
                      Join
                    </Button>
                )}
              </div>
              <AccordionContent className="pt-2 pl-4">
                <ul className="space-y-3">
                  {sessionUsers.map((user) => (
                    <li key={user.id} className="flex items-center gap-3">
                      <div className="relative">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback>{user.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                         <span className="absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-card" />
                      </div>
                      <span className="font-medium text-sm truncate">
                        {user.name} {user.id === currentUser?.id ? '(You)' : ''}
                      </span>
                    </li>
                  ))}
                   {sessionUsers.length === 0 && (
                     <li className="text-xs text-muted-foreground pl-2">No one here yet.</li>
                   )}
                </ul>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}
