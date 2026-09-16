import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

/**
 * The SOCIAL profile avatar: never rings, never badges.
 *
 * The green (Open to work) and purple (Hiring) rings were removed on
 * 12 Sep 2026 — hire status belongs to Corporate View, and Lokips social is
 * not a job board. Do not reintroduce a status ring here; if Corporate View
 * ever needs one it gets its own component, so a default can never leak back
 * onto a Lokips surface.
 */
interface ProfileAvatarProps {
  src?: string | null;
  alt?: string;
  fallback?: string;
  className?: string;
}

export function ProfileAvatar({ src, alt, fallback, className }: ProfileAvatarProps) {
  return (
    <Avatar className={cn(className)}>
      {src ? (
        <AvatarImage src={src} alt={alt} />
      ) : null}
      <AvatarFallback className="bg-primary text-primary-foreground">
        {fallback?.charAt(0)?.toUpperCase() || 'U'}
      </AvatarFallback>
    </Avatar>
  );
}
