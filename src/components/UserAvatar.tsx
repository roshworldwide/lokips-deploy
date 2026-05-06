import React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

interface UserAvatarProps {
  name: string;
  imageUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: () => void;
  isHiring?: boolean;
  openToWork?: boolean;
  showOutline?: boolean; // Default true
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
  isHiring = false,
  openToWork = false,
  showOutline = true
}: UserAvatarProps) {
  const initial = getInitial(name);
  const bgColor = getAvatarColor(name);
  
  // Determine outline class
  const getOutlineClass = () => {
    if (!showOutline) return '';
    if (isHiring) return 'ring-4 ring-purple-500'; // Purple for hiring
    if (openToWork) return 'ring-4 ring-green-500'; // Green for open to work
    return '';
  };
  
  return (
    <Avatar 
      className={cn(sizeClasses[size], className, getOutlineClass(), onClick && 'cursor-pointer')}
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
