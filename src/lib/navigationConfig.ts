import {
  Users,
  UserPlus,
  Globe,
  MessageSquare,
  User as UserIcon,
  Bookmark,
  Bell,
  Sparkles,
  Wallet,
  HelpCircle,
  Settings,
  MoreHorizontal,
  Play,
  BriefcaseBusiness,
  ConciergeBell,
  Banknote,
  Wrench,
} from 'lucide-react';
import { ROUTE_PATHS } from '@/lib/index';

export interface NavigationItem {
  icon: any;
  label: string;
  path: string | ((username?: string) => string);
  badge?: number;
  isMore?: boolean; // Flag for "More" menu item
}

export const getNavigationItems = (username?: string): NavigationItem[] => [
  { icon: Users, label: 'Social', path: ROUTE_PATHS.HOME },
  { icon: Play, label: 'Videos', path: ROUTE_PATHS.VIDEOS },
  { icon: Globe, label: 'Web Network', path: ROUTE_PATHS.AI_NETWORK },
  { icon: MessageSquare, label: 'Messages', path: ROUTE_PATHS.MESSAGES },
  { icon: UserIcon, label: 'Profile', path: `/profile/${username || 'user'}` },
  { icon: Bookmark, label: 'Saved', path: ROUTE_PATHS.SAVED },
  { icon: Bell, label: 'Notifications', path: ROUTE_PATHS.NOTIFICATIONS },
  { icon: BriefcaseBusiness, label: 'Work', path: '/work' },
  { icon: Wallet, label: 'Executive Room', path: ROUTE_PATHS.PREMIUM },
  { icon: Banknote, label: 'Finance Office', path: '/finance-office' },
  { icon: Wrench, label: 'Services', path: ROUTE_PATHS.SERVICES },
  { icon: Settings, label: 'Settings & Privacy', path: ROUTE_PATHS.SETTINGS },
  { icon: MoreHorizontal, label: 'More', path: '#', isMore: true }, // More menu with dropdown
];