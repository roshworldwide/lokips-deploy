import {
  Users,
  UserPlus,
  Globe,
  MessageSquare,
  User as UserIcon,
  Lightbulb,
  Bell,
  Sparkles,
  Diamond,
  HelpCircle,
  Settings,
  MoreHorizontal,
  Play,
  ConciergeBell,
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

export const getNavigationItems = (username?: string, userType?: string): NavigationItem[] => [
  { icon: Users, label: 'Social', path: ROUTE_PATHS.HOME },
  { icon: Play, label: 'Videos', path: ROUTE_PATHS.VIDEOS },
  { icon: Globe, label: 'Web Network', path: ROUTE_PATHS.AI_NETWORK },
  { icon: MessageSquare, label: 'Messages', path: ROUTE_PATHS.MESSAGES },
  { icon: UserIcon, label: 'Profile', path: `/profile/${username || 'user'}` },
  // Opinions took Saved's slot here; Saved moved into the "More" dropdown.
  // Both dropdowns (XLayout + LogoDropdownMenu) hardcode their own lists, so
  // the Saved entry lives in each of them rather than in this array.
  { icon: Lightbulb, label: 'Opinions', path: ROUTE_PATHS.OPINIONS },
  { icon: Bell, label: 'Notifications', path: ROUTE_PATHS.NOTIFICATIONS },
  { icon: Diamond, label: 'Executive Room', path: ROUTE_PATHS.PREMIUM },
  { icon: Wrench, label: 'Services', path: ROUTE_PATHS.SERVICES },
  { icon: Settings, label: 'Settings & Privacy', path: ROUTE_PATHS.SETTINGS },
  { icon: MoreHorizontal, label: 'More', path: '#', isMore: true }, // More menu with dropdown
];