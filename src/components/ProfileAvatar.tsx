import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

interface ProfileAvatarProps {
  src?: string | null;
  alt?: string;
  fallback?: string;
  className?: string;
  isHiring?: boolean;
  openToWork?: boolean;
  showOutline?: boolean; // Default true
}

export function ProfileAvatar({ 
  src, 
  alt, 
  fallback, 
  className,
  isHiring = false,
  openToWork = false,
  showOutline = true
}: ProfileAvatarProps) {
  // Determine outline color
  const getOutlineClass = () => {
    if (!showOutline) return '';
    if (isHiring) return 'ring-4 ring-purple-500'; // Purple for hiring
    if (openToWork) return 'ring-4 ring-green-500'; // Green for open to work
    return '';
  };

  return (
    <Avatar className={cn(getOutlineClass(), className)}>
      {src ? (
        <AvatarImage src={src} alt={alt} />
      ) : null}
      <AvatarFallback className="bg-primary text-primary-foreground">
        {fallback?.charAt(0)?.toUpperCase() || 'U'}
      </AvatarFallback>
    </Avatar>
  );
}
