"use client";

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users } from 'lucide-react';

export interface User {
  id: string;
  name: string;
  isMuted?: boolean;
}

interface UserListProps {
  users: User[];
  currentUser: User | null;
}

export function UserList({ users, currentUser }: UserListProps) {
  return (
    <Card className="w-full max-w-xs h-full flex flex-col bg-card/50">
      <CardHeader className="flex flex-row items-center gap-2">
        <Users className="h-5 w-5 text-muted-foreground" />
        <CardTitle className="text-lg">Participants ({users.length})</CardTitle>
      </CardHeader>
      <CardContent className="flex-grow overflow-y-auto">
        <ul className="space-y-3">
          {users.map((user) => (
            <li key={user.id} className="flex items-center gap-3">
              <div className="relative">
                <Avatar>
                  <AvatarFallback>{user.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="absolute bottom-0 right-0 block h-3 w-3 rounded-full bg-green-500 border-2 border-card" />
              </div>
              <span className="font-medium text-sm truncate">
                {user.name} {user.id === currentUser?.id ? '(You)' : ''}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
