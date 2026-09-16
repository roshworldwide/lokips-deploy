import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

/**
 * The SOCIAL avatar: never rings, never badges.
 *
 * The green (Open to work) and purple (Hiring) rings were removed on
 * 12 Sep 2026 — hire status belongs to Corporate View, and Lokips social is
 * not a job board. Do not reintroduce a status ring here; if Corporate View
 * ever needs one it gets its own component (`CorporateAvatar`), so a default
 * can never leak back onto the feed.
 */
interface UserAvatarProps {
  name: string;
  imageUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: () => void;
}

// Get consistent color based on first letter of name
function getAvatarColor(name: string): string {
  const colors = [
    '#3B82F6',  // Blue
    '#2563EB',  // Darker blue
    '#1D4ED8',  // Deep blue
    '#60A5FA',  // Light blue
    '#1E40AF',  // Royal blue
    '#3730A3',  // Indigo blue
    '#4F46E5',  // Blue-violet
    '#6366F1',  // Soft indigo
    '#818CF8',  // Lavender blue
    '#1E3A5F',  // Navy
  ];
  
  const firstChar = name.trim().charAt(0).toUpperCase();
  const index = firstChar.charCodeAt(0) % colors.length;
  return colors[index];
}

// Get first letter of name for fallback
function getInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

// Size mappings
const sizeClasses = {
  xs: 'h-8 w-8 text-xs',
  sm: 'h-10 w-10 text-sm',
  md: 'h-12 w-12 text-base',
  lg: 'h-16 w-16 text-xl',
  xl: 'h-20 w-20 text-2xl',
};

export function UserAvatar({ 
  name, 
  imageUrl, 
  size = 'md', 
  className,
  onClick,
}: UserAvatarProps) {
  const initial = getInitial(name);
  const bgColor = getAvatarColor(name);

  return (
    <Avatar 
      className={cn(sizeClasses[size], className, onClick && 'cursor-pointer')}
      onClick={onClick}
    >
      {imageUrl && <AvatarImage src={imageUrl} alt={name} />}
      <AvatarFallback 
        className="font-semibold text-white select-none"
        style={{ backgroundColor: bgColor }}
      >
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
