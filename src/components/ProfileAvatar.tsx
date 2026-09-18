import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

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
