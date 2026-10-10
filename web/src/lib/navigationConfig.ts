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
  translationKey?: string;
  path: string | ((username?: string) => string);
  badge?: number;
  isMore?: boolean; // Flag for "More" menu item
  /** Desktop sidebar lists this inside "More" instead of the main column (the mobile drawer still lists it). */
  desktopInMore?: boolean;
}

// Clips = play-in-circle, Messages = round speech bubble, Opinions = up/down
// arrows in a circle — same icons as the Android nav (client design 2026-09-30).
export const getNavigationItems = (username?: string, _userType?: string): NavigationItem[] => [
  { icon: Users, label: 'Social', translationKey: 'nav.social', path: ROUTE_PATHS.HOME },
  { icon: PlayCircle, label: 'Clips', translationKey: 'nav.clips', path: ROUTE_PATHS.VIDEOS },
  { icon: Globe, label: 'Web Network', translationKey: 'nav.web_network', path: ROUTE_PATHS.AI_NETWORK },
  { icon: MessageCircle, label: 'Messages', translationKey: 'nav.messages', path: ROUTE_PATHS.MESSAGES },
  { icon: UserIcon, label: 'Profile', translationKey: 'nav.profile', path: `/profile/${username || 'user'}` },
  { icon: OpinionsIcon, label: 'Opinions', translationKey: 'nav.opinions', path: ROUTE_PATHS.OPINIONS },
  { icon: Bell, label: 'Notifications', translationKey: 'nav.notifications', path: ROUTE_PATHS.NOTIFICATIONS },
  { icon: Diamond, label: 'Executive Room', translationKey: 'nav.executive_room', path: ROUTE_PATHS.PREMIUM },
  { icon: Wrench, label: 'Services', translationKey: 'nav.services', path: ROUTE_PATHS.SERVICES, desktopInMore: true },
  { icon: Settings, label: 'Settings & Privacy', translationKey: 'nav.settings_privacy', path: ROUTE_PATHS.SETTINGS, desktopInMore: true },
  { icon: MoreHorizontal, label: 'More', translationKey: 'nav.more', path: '#', isMore: true }, // More menu with dropdown
];
