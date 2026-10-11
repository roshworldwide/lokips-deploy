import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, 
  Bookmark, 
  Settings, 
  HelpCircle, 
  Users,
  X,
  MessageSquare,
  Bell,
  Sparkles,
  User as UserIcon,
  UserPlus,
  Globe,
  IndianRupee,
  MoreHorizontal,
  Plus,
  ExternalLink,
  BarChart3,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth, beginAddAccount } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { ROUTE_PATHS } from '@/lib/index';
import { getNavigationItems } from '@/lib/navigationConfig';
import { isPublicPath } from '@/lib/publicRoutes';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { UserAvatar } from '@/components/UserAvatar';
import { listAccounts, type StoredAccount } from '@/lib/multiAccountStore';

interface LogoDropdownMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onShowPublishOptions?: () => void;
}

export function LogoDropdownMenu({ isOpen, onClose }: LogoDropdownMenuProps) {
  const { user, logout, switchAccount } = useAuth();
  const { requireAuth } = useAuthGate();

  /**
   * Navigate from a drawer row, prompting instead when the destination needs
   * an account. The drawer opens for signed-out visitors (it's the whole
   * navigation on a phone), so each row has to gate itself —
   * `lib/publicRoutes.ts` decides which ones.
   */
  const goGated = (path: string, label: string) => {
    if (!isPublicPath(path) && !requireAuth(`open ${label}`)) return;
    navigate(path);
    onClose();
  };
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showMoreExpanded, setShowMoreExpanded] = useState(false);
  const [storedAccounts, setStoredAccounts] = useState<StoredAccount[]>([]);

  useEffect(() => {
    const refresh = () => setStoredAccounts(listAccounts());
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'lokips_accounts') refresh();
    };
    window.addEventListener('lokips-accounts-changed', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('lokips-accounts-changed', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'relative';
    } else {
      document.body.style.overflow = 'unset';
      document.body.style.position = 'unset';
    }
    
    return () => {
      document.body.style.overflow = 'unset';
      document.body.style.position = 'unset';
    };
  }, [isOpen]);

  const navigationItems = getNavigationItems(user?.username, (user as any)?.type);
  const otherAccounts = storedAccounts.filter((a) => a.id !== user?.id);

  const handleAccountSwitch = async (account: StoredAccount) => {
    setShowAccountMenu(false);
    onClose();
    await switchAccount(account.id);
  };

  // Items inside More menu as per specification:
  // "Side drawer, including More: Saved, Ads Office, Dashboard, Revenue, Help Centre"
  const moreSubItems = [
    { label: 'Saved', key: 'nav.saved', path: ROUTE_PATHS.SAVED, icon: Bookmark },
    { label: 'Ads Office', key: 'nav.ads_office', path: '/ads-office', icon: Sparkles },
    { label: 'Dashboard', key: 'nav.dashboard', path: ROUTE_PATHS.DASHBOARD, icon: IndianRupee },
    { label: 'Revenue', key: 'nav.revenue', path: '/revenue-analytics', icon: BarChart3 },
    { label: 'Help Centre', key: 'nav.help_centre', path: ROUTE_PATHS.HELP_CENTRE, icon: HelpCircle },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Mobile: Full screen overlay with slide-in drawer */}
          <div className="lg:hidden fixed inset-0 z-[60]">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              onClick={onClose}
            />
            
            {/* Slide-in Drawer - keeps white background, flexible row height for Kannada */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ 
                type: 'tween', 
                duration: 0.3, 
                ease: [0.4, 0.0, 0.2, 1]
              }}
              className="absolute left-0 top-0 bottom-0 w-[80%] max-w-xs bg-white dark:bg-background border-r border-border shadow-2xl overflow-y-auto z-50 flex flex-col"
            >
              {/* Header with logo */}
              <div className="flex items-center justify-between p-3 border-b border-border">
                <div style={{width:32,height:32,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
                  <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
                </div>
                <button
                  onClick={onClose}
                  className="p-2 hover:bg-accent rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* User Profile Section */}
              <div className="p-4 border-b border-border">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <UserAvatar 
                      name={user?.name || 'User'}
                      imageUrl={user?.avatar}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate leading-normal">{user?.name}</p>
                      <p className="text-sm text-muted-foreground truncate leading-normal">@{user?.username}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowAccountMenu(!showAccountMenu)}
                    className="p-2 hover:bg-accent rounded-full transition-colors"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {/* Account Management Menu */}
                <AnimatePresence>
                  {showAccountMenu && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-3 pt-3 border-t border-border"
                    >
                      <div className="space-y-1">
                        {otherAccounts.map((account) => (
                          <button
                            key={account.id}
                            onClick={() => handleAccountSwitch(account)}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left min-h-[44px]"
                          >
                            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-sm flex-shrink-0 overflow-hidden">
                              {account.avatar
                                ? <img src={account.avatar} alt="" className="w-full h-full object-cover" />
                                : (account.name || account.username || 'U')[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate text-sm leading-normal">{account.name}</p>
                              <p className="text-xs text-muted-foreground truncate leading-normal">@{account.username}</p>
                            </div>
                          </button>
                        ))}

                        <div className="pt-2 border-t border-border space-y-1">
                          <button
                            onClick={() => { beginAddAccount(); navigate('/auth?action=login'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left min-h-[44px]"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Plus className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium leading-normal">{t('nav.add_existing_account', 'Add an existing account')}</span>
                          </button>
                          <button
                            onClick={() => { beginAddAccount(); navigate('/auth?action=signup'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left min-h-[44px]"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Users className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium leading-normal">{t('nav.create_new_account', 'Create a new account')}</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Menu Items */}
              <div className="py-2 flex-1">
                {navigationItems.filter((item) => item.label !== 'Settings & Privacy').map((item, index) => {
                  // Handle "More" item — expand inline sub-menu inside the drawer (never open a floating card)
                  if (item.isMore) {
                    return (
                      <div key={index} className="more-menu-container">
                        <button
                          onClick={() => setShowMoreExpanded(!showMoreExpanded)}
                          className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left min-h-[48px]"
                        >
                          <item.icon className="w-6 h-6 shrink-0" />
                          <span className="text-xl leading-normal flex-1">{t(item.translationKey || '', item.label)}</span>
                          {showMoreExpanded ? (
                            <ChevronUp className="w-5 h-5 text-muted-foreground mr-2 shrink-0" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-muted-foreground mr-2 shrink-0" />
                          )}
                        </button>

                        {/* More Menu expands INSIDE the drawer */}
                        <AnimatePresence>
                          {showMoreExpanded && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="pl-4 space-y-1 overflow-hidden"
                            >
                              {moreSubItems.map((subItem) => (
                                <button
                                  key={subItem.key}
                                  onClick={() => {
                                    goGated(subItem.path, t(subItem.key, subItem.label));
                                    setShowMoreExpanded(false);
                                  }}
                                  className="flex items-center gap-4 px-4 py-3 rounded-full hover:bg-accent/50 transition-colors font-medium w-full text-left min-h-[48px]"
                                >
                                  <subItem.icon className="w-6 h-6 shrink-0" />
                                  <span className="text-xl leading-normal">{t(subItem.key, subItem.label)}</span>
                                </button>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  }

                  // Normal nav items
                  const path = typeof item.path === 'function' ? item.path(user?.username) : item.path;
                  // Web Network stays English verbatim!
                  const translatedLabel = item.label === 'Web Network'
                    ? 'Web Network'
                    : t(item.translationKey || '', item.label);

                  return (
                    <button
                      key={index}
                      onClick={() => goGated(path, translatedLabel)}
                      className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left min-h-[48px]"
                    >
                      <item.icon className="w-6 h-6 shrink-0" />
                      <span className="text-xl leading-normal">{translatedLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Settings & Privacy */}
              <div className="border-t border-border">
                <button
                  onClick={() => goGated(ROUTE_PATHS.SETTINGS, t('nav.settings_privacy', 'Settings & Privacy'))}
                  className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left min-h-[48px]"
                >
                  <Settings className="w-6 h-6 shrink-0" />
                  <span className="text-base leading-normal">{t('nav.settings_privacy', 'Settings & Privacy')}</span>
                </button>
              </div>

              {/* Logout — only when there's a session to end. Signed out this
                  row read "Log out @" with an empty handle. */}
              {user && (
                <div className="border-t border-border">
                  <button
                    onClick={async () => {
                      await logout();
                      onClose();
                      navigate('/auth');
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent transition-colors text-left text-destructive min-h-[48px]"
                  >
                    <span className="text-sm font-medium leading-normal">{t('nav.log_out', 'Log out')} @{user.username}</span>
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}