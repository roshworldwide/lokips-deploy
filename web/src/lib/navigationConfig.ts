import {
  Users,
  UserPlus,
  Globe,
  User as UserIcon,
  MessageCircle,
  Bell,
  Sparkles,
  Diamond,
  HelpCircle,
  Settings,
  MoreHorizontal,
  PlayCircle,
  ConciergeBell,
  Wrench,
} from 'lucide-react';
import { ROUTE_PATHS } from '@/lib/index';
import { OpinionsIcon } from '@/components/icons/OpinionsIcon';

export interface NavigationItem {
  icon: any;
  label: string;
  path: string | ((username?: string) => string);
  badge?: number;
  isMore?: boolean; // Flag for "More" menu item
}

// Videos = play-in-circle, Messages = round speech bubble, Opinions = up/down
// arrows in a circle — same icons as the Android nav (client design 2026-09-30).
export const getNavigationItems = (username?: string, userType?: string): NavigationItem[] => [
  { icon: Users, label: 'Social', path: ROUTE_PATHS.HOME },
  { icon: PlayCircle, label: 'Videos', path: ROUTE_PATHS.VIDEOS },
  { icon: Globe, label: 'Web Network', path: ROUTE_PATHS.AI_NETWORK },
  { icon: MessageCircle, label: 'Messages', path: ROUTE_PATHS.MESSAGES },
  { icon: UserIcon, label: 'Profile', path: `/profile/${username || 'user'}` },
  { icon: OpinionsIcon, label: 'Opinions', path: ROUTE_PATHS.OPINIONS },
  { icon: Bell, label: 'Notifications', path: ROUTE_PATHS.NOTIFICATIONS },
  { icon: Diamond, label: 'Executive Room', path: ROUTE_PATHS.PREMIUM },
  { icon: Wrench, label: 'Services', path: ROUTE_PATHS.SERVICES },
  { icon: Settings, label: 'Settings & Privacy', path: ROUTE_PATHS.SETTINGS },
  { icon: MoreHorizontal, label: 'More', path: '#', isMore: true }, // More menu with dropdown
];
