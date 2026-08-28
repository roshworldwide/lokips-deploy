import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useRefresh } from '@/contexts/RefreshContext';
import { useNotificationBell } from '@/hooks/useNotificationBell';
import { PostCreationModal } from './PostCreationModal';
import { LogoDropdownMenu } from './LogoDropdownMenu';
import { TrendingTopics } from './TrendingTopics';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Bell,
  Bookmark,
  Crown,
  Globe,
  HelpCircle,
  Home,
  IndianRupee,
  Lightbulb,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { ROUTE_PATHS } from '@/lib/index';
import { getNavigationItems } from '@/lib/navigationConfig';
import { useAuth } from '@/hooks/useAuth';
import { listAccounts, type StoredAccount } from '@/lib/multiAccountStore';
import { beginAddAccount } from '@/hooks/useAuth';
import { useDoubleClickRefresh } from '@/hooks/useDoubleClickRefresh';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { UserAvatar } from '@/components/UserAvatar';

import Social from '@/pages/Social';
import Marketplace from '@/pages/Marketplace';
import { Badge } from '@/components/ui/badge';
import { User as UserType } from '@/lib/followSystem';
import { fetchSuggestedUsers } from '@/lib/api/users';
import { followUserApi } from '@/lib/api/follows';

interface XLayoutProps {
  children: React.ReactNode;
}

export function XLayout({ children }: XLayoutProps) {
  const { user, logout, switchAccount } = useAuth();
  const [storedAccounts, setStoredAccounts] = useState<StoredAccount[]>([]);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [showPublishOptions, setShowPublishOptions] = useState(false);
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [showLogoMenu, setShowLogoMenu] = useState(false);
  const [showProfileOptions, setShowProfileOptions] = useState(false);
  const [showSwitchAccount, setShowSwitchAccount] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);

  const [suggestedUsers, setSuggestedUsers] = useState<UserType[]>([]);
  const [forceUpdate, setForceUpdate] = useState(0);
  const unreadNotifications = useNotificationBell();
  const profileOptionsRef = useRef<HTMLDivElement>(null);
  
  // Get refresh functions from context
  const { refreshSocialFeed, refreshAITools, isSocialRefreshing, isAIRefreshing } = useRefresh();
  
  // Refresh functionality for Social feed
  const socialRefresh = useDoubleClickRefresh({
    onRefresh: refreshSocialFeed
  });
  
  // Refresh functionality for Web Network feed
  const aiNetworkRefresh = useDoubleClickRefresh({
    onRefresh: refreshAITools
  });
  
  // Listen for profile updates
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'lokips_current_user') {
        console.log('🔄 XLayout: User profile updated, forcing re-render');
        setForceUpdate(prev => prev + 1);
      }
      // Refresh the Switch Account list when another tab logs in/out.
      if (e.key === 'lokips_accounts') {
        setStoredAccounts(listAccounts());
      }
    };

    // Same-tab updates (profile edit, park-on-add-account, login/logout) don't
    // fire `storage`, so also listen for the custom event the store dispatches.
    const handleAccountsChanged = () => setStoredAccounts(listAccounts());

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('lokips-accounts-changed', handleAccountsChanged);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('lokips-accounts-changed', handleAccountsChanged);
    };
  }, []);

  // Load the stored-accounts list whenever the Switch Account modal opens, so
  // a fresh avatar / new login from elsewhere in the app is reflected.
  useEffect(() => {
    if (showSwitchAccount) {
      setStoredAccounts(listAccounts());
    }
  }, [showSwitchAccount]);
  
  // Who to follow. This used to be hardcoded to `[]`, so the panel was an empty
  // card for everyone (client 2026-08-10). The endpoint falls back to popular
  // and random accounts, so there is always something real to show.
  useEffect(() => {
    let cancelled = false;
    fetchSuggestedUsers({ limit: 3 })
      .then((users) => { if (!cancelled) setSuggestedUsers(users as unknown as UserType[]); })
      .catch(() => { if (!cancelled) setSuggestedUsers([]); });
    return () => { cancelled = true; };
  }, [forceUpdate, user?.id]);
  
  // Simulate new content availability (for demo)
  useEffect(() => {
    const interval = setInterval(() => {
      if (Math.random() > 0.7) {
        socialRefresh.simulateNewContent();
      }
      if (Math.random() > 0.8) {
        aiNetworkRefresh.simulateNewContent();
      }
    }, 30000); // Check every 30 seconds
    
    return () => clearInterval(interval);
  }, []);
  
  // Scroll direction detection for mobile header Row 2 hide/show
  useEffect(() => {
    let lastScrollY = window.scrollY;
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY;
          
          // Only hide/show Row 2 if scrolled past a threshold
          if (currentScrollY > 100) {
            if (currentScrollY > lastScrollY) {
              // Scrolling down - hide Row 2
              setIsHeaderVisible(false);
            } else {
              // Scrolling up - show Row 2
              setIsHeaderVisible(true);
            }
          } else {
            // At top of page - always show Row 2
            setIsHeaderVisible(true);
          }
          
          lastScrollY = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);
  
  // Add swipe gesture for mobile sidebar (X.com style)
  useSwipeGesture({
    onSwipeRight: () => {
      // Open sidebar on mobile
      setShowLogoMenu(true);
    },
    onSwipeLeft: () => {
      // Close sidebar
      setShowLogoMenu(false);
    },
    threshold: 80
  });
  
  // Close profile options when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileOptionsRef.current && !profileOptionsRef.current.contains(event.target as Node)) {
        setShowProfileOptions(false);
      }
    };

    if (showProfileOptions) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showProfileOptions]);
  
  // Close more menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (showMoreMenu && !target.closest('.more-menu-container')) {
        setShowMoreMenu(false);
      }
    };

    if (showMoreMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showMoreMenu]);
  
  // Follow system handlers
  // Actually follow, then drop that row and pull a replacement suggestion —
  // this used to just blank the whole panel without following anyone.
  const handleFollow = (userId: string) => {
    setSuggestedUsers((prev) => prev.filter((u) => u.id !== userId));
    void followUserApi(userId)
      .then(() => fetchSuggestedUsers({ limit: 3 }))
      .then((users) => setSuggestedUsers(users as unknown as UserType[]))
      .catch(() => { /* keep the optimistic removal; the panel refills next load */ });
  };
  
  const handleUserClick = (user: UserType) => {
    navigate(`/profile/${user.username}`);
  };
  
  // PRIORITY 2: Mobile Header Hide-on-Scroll Logic
  useEffect(() => {
    let ticking = false;
    
    function handleScroll() {
      if (ticking) return;
      ticking = true;
      
      requestAnimationFrame(() => {
        const currentScrollY = window.scrollY || document.documentElement.scrollTop;
        
        // Scrolling DOWN → hide header
        if (currentScrollY > lastScrollY && currentScrollY > 60) {
          setIsHeaderVisible(false);
        }
        // Scrolling UP → show header
        else if (currentScrollY < lastScrollY) {
          setIsHeaderVisible(true);
        }
        
        setLastScrollY(currentScrollY);
        ticking = false;
      });
    }
    
    // Try window scroll first, then main content container
    const scrollContainer = document.querySelector('.main-content') ||
                            document.querySelector('[class*="main-content"]') ||
                            window;
    
    scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    
    return () => {
      if (scrollContainer !== window) {
        scrollContainer.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [lastScrollY]);

  
  // Check if we're on home page to show split-screen layout
  const isHomePage = location.pathname === ROUTE_PATHS.HOME;
  const isSocialPage = location.pathname === ROUTE_PATHS.SOCIAL;
  const isVideosPage = location.pathname === ROUTE_PATHS.VIDEOS;
  const isAINetworkPage = location.pathname === ROUTE_PATHS.AI_NETWORK || location.pathname.startsWith('/tool/');
  // A post — and a reply opened as a post — is the feed's own content, so it
  // keeps the feed's chrome: same narrow centre column, same right sidebar.
  // Opened from the feed it inherited that automatically; navigated to
  // directly it used to land in the generic wide, sidebar-less shell and look
  // like a different app (client 2026-08-05).
  const isPostDetail = location.pathname.startsWith('/post/');
  const isFeedChrome = isHomePage || isSocialPage || isVideosPage || isPostDetail;

  // Use shared navigation config
  const navigationItems = getNavigationItems(user?.username);

  return (
    <div className="min-h-screen bg-background relative">

      

      
      {/* Mobile Header - Top Bar Only (Profile, Lokips, Notification) */}
      {/* ROW 1: Top Bar - Always visible */}
      <div
        className="lg:hidden mobile-header-row1 sticky top-0 z-50 bg-background border-b border-border"
        style={{ height: 'calc(52px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="flex items-center justify-between px-4 h-full">
          {/* Left: user avatar — opens the full navigation drawer */}
          <button
            onClick={() => setShowLogoMenu(!showLogoMenu)}
            aria-label="Open menu"
            className="h-10 w-10 -ml-1 flex items-center justify-center rounded-full transition-colors"
          >
            <UserAvatar name={user?.name || 'U'} imageUrl={user?.avatar} size="sm" />
          </button>
          
          {/* Center: Lokips logo */}
          <div className="absolute left-1/2 transform -translate-x-1/2">
            <div style={{width:36,height:36,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
              <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
            </div>
          </div>
          
          {/* Right: Notification bell */}
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-10 w-10 p-0 relative"
            onClick={() => navigate(ROUTE_PATHS.NOTIFICATIONS)}
          >
            <Bell className="h-5 w-5" />
            {unreadNotifications > 0 && (
              <div className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </div>
            )}
          </Button>
        </div>
      </div>

      {/* ROW 2: Tab Navigation REMOVED - Pages have their own tabs */}

      {/* Main Container */}
      <div className="flex max-w-7xl mx-auto">
        
        {/* Left Sidebar - Hidden on mobile, visible on desktop */}
        <div className="hidden lg:flex lg:w-64 xl:w-80 lg:fixed lg:h-screen lg:border-r lg:border-border lg:bg-background/95 lg:backdrop-blur-sm">
          <div className="flex flex-col h-full p-4 overflow-y-auto scrollbar-hide">
            
            {/* Logo */}
            <div className="mb-8 mt-2 relative">
              <button
                onClick={() => setShowLogoMenu(!showLogoMenu)}
                className="flex items-center gap-3 hover:bg-accent/50 rounded-lg p-2 -m-2 transition-colors w-full"
              >
                <div style={{width:36,height:36,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
                  <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
                </div>
                <span className="linkedin-heading-lg">Lokips</span>
              </button>

            </div>

            {/* Navigation */}
            <nav className="flex-1 space-y-2">
              {navigationItems.map((item) => {
                const isSocialItem = item.label === 'Social';
                const isAINetworkItem = item.label === 'Web Network';
                const isNotificationsItem = item.label === 'Notifications';
                const hasNewContent = (isSocialItem && socialRefresh.hasNewContent) || 
                                    (isAINetworkItem && aiNetworkRefresh.hasNewContent);
                const isRefreshing = (isSocialItem && (socialRefresh.isRefreshing || isSocialRefreshing)) || 
                                   (isAINetworkItem && (aiNetworkRefresh.isRefreshing || isAIRefreshing));
                
                const itemPath = typeof item.path === 'function' ? item.path(user?.username) : item.path;
                
                // Handle "Services" - Navigate to /services
                if (item.label === 'Services') {
                  return (
                    <NavLink
                      key="services"
                      to="/services"
                      className={({ isActive }) =>
                        `flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 ${
                          isActive ? 'font-bold bg-accent' : 'font-medium'
                        }`
                      }
                    >
                      <item.icon className="w-6 h-6" />
                      <span className="text-xl">{item.label}</span>
                    </NavLink>
                  );
                }
                
                // Handle "Work" - Navigate to /work
                if (item.label === 'Work') {
                  return (
                    <NavLink
                      key="work"
                      to="/work"
                      className={({ isActive }) =>
                        `flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 ${
                          isActive ? 'font-bold bg-accent' : 'font-medium'
                        }`
                      }
                    >
                      <item.icon className="w-6 h-6" />
                      <span className="text-xl">{item.label}</span>
                    </NavLink>
                  );
                }
                
                // Handle "More" menu specially
                if (item.isMore) {
                  return (
                    <div key="more-menu" className="relative more-menu-container">
                      <button
                        onClick={() => setShowMoreMenu(!showMoreMenu)}
                        className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left"
                      >
                        <item.icon className="w-6 h-6" />
                        <span className="text-xl">{item.label}</span>
                      </button>
                      
                      {/* More Menu Dropdown */}
                      {showMoreMenu && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 10 }}
                          className="absolute bottom-full left-0 mb-2 w-64 bg-background border border-border rounded-xl shadow-2xl overflow-hidden z-50"
                        >
                          <button
                            onClick={() => {
                              navigate('/clubs');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <Users className="w-5 h-5" />
                            <span className="text-xl">Clubs</span>
                          </button>
                          <button
                            onClick={() => {
                              navigate('/ads-office');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <Megaphone className="w-5 h-5" />
                            <span className="text-xl">Ads Office</span>
                          </button>
                          {/* Innovation temporarily hidden
                          <button
                            onClick={() => {
                              navigate('/innovation');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <Lightbulb className="w-5 h-5" />
                            <span className="text-xl">Innovation</span>
                          </button>
                          */}
                          <button
                            onClick={() => {
                              navigate('/dashboard');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <BarChart3 className="w-5 h-5" />
                            <span className="text-xl">Dashboard</span>
                          </button>
                          <button
                            onClick={() => {
                              navigate('/help');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <HelpCircle className="w-5 h-5" />
                            <span className="text-xl">Help Centre</span>
                          </button>
                          <button
                            onClick={() => {
                              navigate('/revenue-analytics');
                              setShowMoreMenu(false);
                            }}
                            className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                          >
                            <IndianRupee className="w-5 h-5" />
                            <span className="text-xl">Revenue Analytics</span>
                          </button>
                        </motion.div>
                      )}
                    </div>
                  );
                }
                
                return (
                  <NavLink
                    key={itemPath}
                    to={itemPath}
                    className={({ isActive }) =>
                      `flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 ${
                        isActive ? 'font-bold bg-accent' : 'font-medium'
                      }`
                    }
                    onClick={(e) => {
                      // Handle double-click refresh for Social and Web Network
                      if (isSocialItem) {
                        socialRefresh.handleDoubleClick();
                        // Also dispatch refresh-feed event so Social.tsx reloads mock posts
                        window.dispatchEvent(new Event('refresh-feed'));
                      } else if (isAINetworkItem) {
                        aiNetworkRefresh.handleDoubleClick();
                      }
                    }}
                  >
                    <div className="relative">
                      <item.icon className={`w-6 h-6 ${isRefreshing ? 'animate-pulse' : ''}`} />
                      {/* Blue dot indicator for new content */}
                      {hasNewContent && (
                        <div className="absolute -top-1 -right-1 w-3 h-3 bg-blue-500 rounded-full animate-pulse" />
                      )}
                      {/* Notification badge */}
                      {isNotificationsItem && unreadNotifications > 0 && (
                        <div className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
                          {unreadNotifications > 99 ? '99+' : unreadNotifications}
                        </div>
                      )}
                    </div>
                    <span className="text-xl">{item.label}</span>
                    {isRefreshing && (
                      <div className="ml-auto">
                        <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      </div>
                    )}
                  </NavLink>
                );
              })}
              
              <button
                onClick={() => setShowPublishOptions(true)}
                className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left"
              >
                <PlusCircle className="w-6 h-6" />
                <span className="linkedin-body-lg">Publish</span>
              </button>
            </nav>

            {/* User Profile Section */}
            <div className="mt-auto pt-4 border-t border-border">
              {user ? (
                <div className="relative" ref={profileOptionsRef}>
                  <div className="flex items-center gap-3 p-3 rounded-full hover:bg-accent/50 transition-colors w-full">
                    {/* Profile Avatar and Name - Clickable to go to profile */}
                    <button
                      onClick={() => navigate(`/profile/${user.username}`)}
                      className="flex items-center gap-3 flex-1 text-left hover:opacity-80 transition-opacity"
                    >
                      <Avatar className="w-10 h-10">
                        <AvatarImage src={user.avatar} alt={user.name} />
                        <AvatarFallback className="bg-gradient-to-br from-primary/20 to-primary/10">
                          <span className="text-primary font-bold">{user.name?.charAt(0).toUpperCase() || user.username?.charAt(0).toUpperCase()}</span>
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <p className="font-semibold">{user.name || user.username}</p>
                        <p className="text-sm text-muted-foreground">@{user.username}</p>
                      </div>
                    </button>
                    
                    {/* Three Dots Menu */}
                    <button
                      onClick={() => setShowProfileOptions(!showProfileOptions)}
                      className="p-2 hover:bg-accent/50 rounded-full transition-colors"
                    >
                      <MoreHorizontal className="w-5 h-5 text-muted-foreground" />
                    </button>
                  </div>

                  {/* Profile Options Dropdown */}
                  {showProfileOptions && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="absolute bottom-full left-0 right-0 mb-2 bg-card border border-border rounded-2xl shadow-lg overflow-hidden"
                    >
                      {/* Account Management Options */}
                      <button
                        onClick={() => {
                          setShowProfileOptions(false);
                          // Park the current account + clear the active session so
                          // /auth renders a clean, unauthenticated slate.
                          beginAddAccount();
                          navigate('/auth?action=signup');
                        }}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                      >
                        <UserPlus className="w-5 h-5" />
                        <span>Create new account</span>
                      </button>

                      <button
                        onClick={() => {
                          setShowProfileOptions(false);
                          beginAddAccount();
                          navigate('/auth?action=login');
                        }}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                      >
                        <LogIn className="w-5 h-5" />
                        <span>Log into existing account</span>
                      </button>
                      
                      <button
                        onClick={() => {
                          setShowSwitchAccount(true);
                          setShowProfileOptions(false);
                        }}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                      >
                        <RefreshCw className="w-5 h-5" />
                        <span>Switch account</span>
                      </button>
                      
                      <div className="border-t border-border">
                        <button
                          onClick={() => {
                            navigate(ROUTE_PATHS.HELP_CENTRE);
                            setShowProfileOptions(false);
                          }}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                        >
                          <HelpCircle className="w-5 h-5" />
                          <span>Help Centre</span>
                        </button>
                        
                        <button
                          onClick={() => {
                            navigate(ROUTE_PATHS.SETTINGS);
                            setShowProfileOptions(false);
                          }}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                        >
                          <Settings className="w-5 h-5" />
                          <span>Settings & Privacy</span>
                        </button>
                        
                        <button
                          onClick={async () => {
                            await logout();
                            setShowProfileOptions(false);
                            navigate('/auth');
                          }}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left text-destructive"
                        >
                          <LogOut className="w-5 h-5" />
                          <span>Log out @{user.username}</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Button
                    onClick={() => navigate('/login')}
                    variant="outline"
                    className="w-full rounded-full"
                  >
                    <LogIn className="w-4 h-4 mr-2" />
                    Log in
                  </Button>
                  <Button
                    onClick={() => navigate('/signup')}
                    className="w-full rounded-full"
                  >
                    Sign up
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 lg:ml-64 xl:ml-80">
          <div className="flex h-screen overflow-hidden">
            {/* Center Content */}
            <div id="main-scroll-container" className={`flex-1 w-full ${isFeedChrome ? 'lg:max-w-2xl lg:border-r lg:border-border' : isAINetworkPage ? 'max-w-none' : 'lg:max-w-4xl'} h-full overflow-y-auto scrollbar-hide pt-[calc(52px_+_env(safe-area-inset-top))] lg:pt-0 pb-8 lg:pb-0`}>
              {children}
            </div>

            {/* Right Sidebar — feed, videos, and post/reply detail */}
            {isFeedChrome && (
                <div className="w-80 hidden lg:flex flex-col h-screen overflow-hidden sticky top-0">
                  {/* Fixed Search Bar - Never scrolls */}
                  <div className="flex-shrink-0 px-4 py-3 bg-background w-full">
                    <button 
                      onClick={() => navigate(ROUTE_PATHS.SEARCH)}
                      className="w-full relative"
                    >
                      <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <div className="pl-12 h-12 bg-muted/50 border-none rounded-full flex items-center text-muted-foreground hover:bg-muted/70 transition-colors cursor-pointer w-full">
                          Search Lokips
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Scrollable Content - Trending Topics + Who to Follow */}
                  <div className="flex-1 overflow-y-auto scrollbar-hide px-4 pt-4 pb-6 space-y-4">
                    {/* Trending Topics */}
                    <TrendingTopics />

{/* Who to Follow - Enhanced */}
                  <div className="bg-card rounded-2xl border border-black/20 p-4">
                    <h3 className="text-xl font-bold mb-4">Who to follow</h3>
                    <div className="space-y-3">
                      {/* Suggested users from API */}
                      {suggestedUsers.map((user) => (
                        <div key={user.id} className="flex items-center gap-3">
                          <UserAvatar
                            name={user.name}
                            imageUrl={user.avatar}
                            size="sm"
                            onClick={() => handleUserClick(user)}
                            className="hover:scale-105 transition-transform"
                          />
                          <div className="flex-1 cursor-pointer" onClick={() => handleUserClick(user)}>
                            <div className="flex items-center gap-1">
                              <p className="font-semibold hover:underline">{user.name}</p>
                              {user.verified && <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                                <span className="text-primary-foreground text-xs">✓</span>
                              </div>}
                            </div>
                            <p className="text-sm text-muted-foreground hover:underline">@{user.username}</p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-full border-black/20 hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleFollow(user.id);
                            }}
                          >
                            Follow
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                  </div>
                </div>
              )}
          </div>
        </div>
      </div>

      {/* Mobile navigation lives entirely in the slide-in drawer (hamburger in
          the top bar). The old bottom tab bar was removed for a cleaner,
          full-height content area on phones. A floating compose button keeps
          posting one tap away. */}
      <button
        onClick={() => setShowPublishOptions(true)}
        aria-label="Create"
        className="lg:hidden fixed z-[55] right-4 bottom-5 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 flex items-center justify-center active:scale-95 transition-transform"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
      >
        <Plus className="h-7 w-7" />
      </button>

      {/* Logo Dropdown Menu - Rendered at root level for proper z-index */}
      <LogoDropdownMenu 
        isOpen={showLogoMenu}
        onClose={() => setShowLogoMenu(false)}
        onShowPublishOptions={() => setShowPublishOptions(true)}
      />

      {/* Publish Options Modal */}
      {showPublishOptions && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg mx-4 shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">What would you like to publish?</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowPublishOptions(false)}
                className="h-8 w-8 p-0"
              >
                <Plus className="h-4 w-4 rotate-45" />
              </Button>
            </div>
            
            <div className="p-6 space-y-4">
              <button 
                onClick={() => {
                  navigate(ROUTE_PATHS.PUBLISH);
                  setShowPublishOptions(false);
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl hover:bg-accent/50 transition-colors text-left"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">Publish Your AI Tools/Projects</h3>
                  <p className="text-sm opacity-90">Publish Your AI Tools & Projects to Web Network or Profile</p>
                </div>
              </button>
              
              <button 
                onClick={() => {
                  // On mobile, navigate to full-page post creation
                  if (window.innerWidth <= 768) {
                    navigate(ROUTE_PATHS.MOBILE_CREATE_POST);
                  } else {
                    // On desktop, show modal
                    setShowCreatePost(true);
                  }
                  setShowPublishOptions(false);
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl hover:bg-accent/50 transition-colors text-left"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Plus className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">Post</h3>
                  <p className="text-sm opacity-90">Share your thoughts, updates, insights with Everyone</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post Creation Modal */}
      {showCreatePost && (
        <PostCreationModal
          isOpen={showCreatePost}
          onClose={() => setShowCreatePost(false)}
        />
      )}
      
      {/* Switch Account Modal */}
      {showSwitchAccount && (
        <div
          className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4"
          onClick={() => setShowSwitchAccount(false)}
        >
          <div
            className="bg-card rounded-2xl max-w-md w-full max-h-[80vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-border">
              <h2 className="text-2xl font-bold">Switch Account</h2>
              <p className="text-sm text-muted-foreground mt-1">Select an account to switch to</p>
            </div>

            <div className="p-4 space-y-2">
              {(() => {
                const others = storedAccounts.filter((a) => a.id !== user?.id);
                if (others.length === 0) {
                  return (
                    <div className="text-center py-8 text-muted-foreground">
                      <p>No other accounts found.</p>
                      <p className="text-sm mt-2">Log into another account to see it here.</p>
                    </div>
                  );
                }
                return others.map((account) => {
                  const busy = switchingTo === account.id;
                  const initial = (account.name || account.username || 'U').charAt(0).toUpperCase();
                  return (
                    <button
                      key={account.id}
                      disabled={busy}
                      onClick={async () => {
                        setSwitchingTo(account.id);
                        const ok = await switchAccount(account.id);
                        if (!ok) setSwitchingTo(null);
                      }}
                      className="w-full flex items-center gap-3 p-4 rounded-xl hover:bg-accent/50 transition-colors text-left disabled:opacity-60"
                    >
                      <div className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-lg overflow-hidden flex-shrink-0">
                        {account.avatar
                          ? <img src={account.avatar} alt="" className="w-full h-full object-cover" />
                          : initial}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate">{account.name || account.username}</div>
                        <div className="text-sm text-muted-foreground truncate">@{account.username}</div>
                      </div>
                      {busy && <span className="text-xs text-muted-foreground">Switching…</span>}
                    </button>
                  );
                });
              })()}
            </div>

            <div className="p-4 border-t border-border">
              <button
                onClick={() => {
                  setShowSwitchAccount(false);
                  beginAddAccount();
                  navigate('/auth?action=login');
                }}
                className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-primary text-primary-foreground hover:opacity-90 transition-opacity font-semibold"
              >
                <LogIn className="w-5 h-5" />
                Log into another account
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}