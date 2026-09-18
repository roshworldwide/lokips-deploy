import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

interface UserAvatarProps {
  name: string;
  imageUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: () => void;
}

function getAvatarColor(name: string): string {
  const colors = [
    '#3B82F6',
    '#2563EB',
    '#1D4ED8',
    '#60A5FA',
    '#1E40AF',
    '#3730A3',
    '#4F46E5',
    '#6366F1',
    '#818CF8',
    '#1E3A5F',
  ];
  
  const firstChar = name.trim().charAt(0).toUpperCase();
  const index = firstChar.charCodeAt(0) % colors.length;
  return colors[index];
}

function getInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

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
