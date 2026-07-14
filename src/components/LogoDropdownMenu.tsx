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
  Wallet,
  MoreHorizontal,
  Plus,
  ExternalLink
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ROUTE_PATHS } from '@/lib/index';
import { getNavigationItems } from '@/lib/navigationConfig';
import { UserAvatar } from '@/components/UserAvatar';

interface LogoDropdownMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onShowPublishOptions?: () => void;
}

export function LogoDropdownMenu({ isOpen, onClose, onShowPublishOptions }: LogoDropdownMenuProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showMoreExpanded, setShowMoreExpanded] = useState(false);

  // Prevent body scroll when menu is open on mobile
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      // Ensure menu appears above everything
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

  // Use shared navigation config - EXACT same as desktop sidebar
  const navigationItems = getNavigationItems(user?.username);
  const menuItems = navigationItems.map(item => ({
    icon: item.icon,
    label: item.label,
    action: () => {
      const path = typeof item.path === 'function' ? item.path(user?.username) : item.path;
      navigate(path);
      onClose();
    }
  }));

  // Real other accounts from localStorage — excludes seed users and current user
  const otherAccounts: Array<{ id: string; name: string; username: string; avatar: string }> = (() => {
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    return allUsers.filter((u: any) =>
      u.isOnboarded &&
      u.id !== user?.id &&
      !u.isSeedUser &&             // Exclude seed/demo users seeded on first launch
      !u.id.startsWith('demo-') &&
      !u.id.startsWith('mock-') &&
      !u.id.startsWith('test-')
    );
  })();

const handleAccountSwitch = (account: { id: string; name: string; username: string; avatar: string }) => {
    localStorage.setItem('lokips_current_user', JSON.stringify(account));
    localStorage.removeItem('said_matter_user_profiles');
    setShowAccountMenu(false);
    onClose();
    // Use hash-based reload: go to root hash then reload — avoids "page not found" on deploy
    const socialPath = ROUTE_PATHS.SOCIAL || '/social';
    window.location.href = window.location.origin + window.location.pathname + '#' + socialPath;
    setTimeout(() => window.location.reload(), 50);
  };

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
            
            {/* Slide-in Drawer - 70% width like X.com */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ 
                type: 'tween', 
                duration: 0.3, 
                ease: [0.4, 0.0, 0.2, 1] // Custom cubic-bezier for smooth entry/exit
              }}
              className="absolute left-0 top-0 bottom-0 w-[80%] max-w-xs bg-background border-r border-border shadow-2xl overflow-y-auto z-50"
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
                      <p className="font-semibold truncate">{user?.name}</p>
                      <p className="text-sm text-muted-foreground truncate">@{user?.username}</p>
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
                        {/* Other signed-in accounts — only shown if they exist */}
                        {otherAccounts.map((account) => (
                          <button
                            key={account.id}
                            onClick={() => handleAccountSwitch(account)}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-sm flex-shrink-0">
                              {(account.name || account.username || 'U')[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate text-sm">{account.name}</p>
                              <p className="text-xs text-muted-foreground truncate">@{account.username}</p>
                            </div>
                          </button>
                        ))}

                        <div className="pt-2 border-t border-border space-y-1">
                          <button
                            onClick={() => { navigate('/auth?action=login'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Plus className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium">Add an existing account</span>
                          </button>
                          <button
                            onClick={() => { navigate('/auth?action=signup'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Users className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium">Create a new account</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Menu Items. 'Settings & Privacy' is excluded here because it
                  has its own dedicated row below — otherwise it appears twice
                  (and the long label wrapped awkwardly at this text size). */}
              <div className="py-2">
                {navigationItems.filter((item) => item.label !== 'Settings & Privacy').map((item, index) => {
                  // Handle "More" item — expand inline sub-menu
                  if (item.isMore) {
                    return (
                      <div key={index} className="relative more-menu-container">
                        <button
                          onClick={() => setShowMoreExpanded(!showMoreExpanded)}
                          className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left"
                        >
                          <item.icon className="w-6 h-6" />
                          <span className="text-xl">{item.label}</span>
                        </button>

                        {/* More Menu — pops UP, exact same as desktop */}
                        <AnimatePresence>
                          {showMoreExpanded && (
                            <motion.div
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 10 }}
                              className="absolute bottom-full left-0 mb-2 w-64 bg-background border border-border rounded-xl shadow-2xl overflow-hidden z-50"
                            >
                              {[
                                { label: 'Clubs', path: '/clubs' },
                                { label: 'Ads Office', path: '/ads-office' },
                                { label: 'Innovation', path: '/innovation' },
                                { label: 'Dashboard', path: '/dashboard' },
                                { label: 'Help Centre', path: '/help' },
                                { label: 'Services', path: null },
                              ].map((subItem) => (
                                <button
                                  key={subItem.label}
                                  onClick={() => {
                                    if (!subItem.path) { alert('Services - Coming Soon!'); }
                                    else { navigate(subItem.path); }
                                    setShowMoreExpanded(false);
                                    onClose();
                                  }}
                                  className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors w-full text-left"
                                >
                                  <span className="text-xl">{subItem.label}</span>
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
                  return (
                    <button
                      key={index}
                      onClick={() => { navigate(path); onClose(); }}
                      className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left"
                    >
                      <item.icon className="w-6 h-6" />
                      <span className="text-xl">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Settings & Privacy — same markup as the nav items above so it
                  renders identically (the previous w-5/flex-shrink-0 icon was
                  being stretched full-width, shoving the label off-screen). */}
              <div className="border-t border-border">
                <button
                  onClick={() => { navigate(ROUTE_PATHS.SETTINGS); onClose(); }}
                  className="flex items-center gap-4 px-4 py-3 rounded-full transition-all hover:bg-accent/50 font-medium w-full text-left"
                >
                  <Settings className="w-6 h-6 shrink-0" />
                  <span className="text-base whitespace-nowrap">Settings &amp; Privacy</span>
                </button>
              </div>

              {/* Logout */}
              <div className="border-t border-border">
                <button
                  onClick={async () => {
                    await logout();
                    onClose();
                    navigate('/auth');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent transition-colors text-left text-destructive"
                >
                  <span className="text-sm font-medium">Log out @{user?.username}</span>
                </button>
              </div>
            </motion.div>
          </div>

          {/* Desktop: Positioned dropdown (unchanged) */}
          <div className="hidden lg:block">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -10 }}
              className="absolute top-full left-0 w-80 bg-background border border-border rounded-2xl shadow-2xl overflow-hidden z-50"
            >
              {/* Desktop content - same as before but simplified */}
              <div className="p-4 border-b border-border">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <UserAvatar 
                      name={user?.name || 'User'}
                      imageUrl={user?.avatar}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{user?.name}</p>
                      <p className="text-sm text-muted-foreground truncate">@{user?.username}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowAccountMenu(!showAccountMenu)}
                    className="p-2 hover:bg-accent rounded-full transition-colors"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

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
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-sm flex-shrink-0">
                              {(account.name || account.username || 'U')[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate text-sm">{account.name}</p>
                              <p className="text-xs text-muted-foreground truncate">@{account.username}</p>
                            </div>
                          </button>
                        ))}

                        <div className="pt-2 border-t border-border space-y-1">
                          <button
                            onClick={() => { navigate('/auth?action=login'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Plus className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium">Add an existing account</span>
                          </button>
                          <button
                            onClick={() => { navigate('/auth?action=signup'); setShowAccountMenu(false); onClose(); }}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                              <Users className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-medium">Create a new account</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="py-2">
                {menuItems.map((item, index) => (
                  <button
                    key={index}
                    onClick={item.action}
                    className="w-full flex items-center gap-4 px-4 py-3 hover:bg-accent transition-colors text-left"
                  >
                    <item.icon className="w-5 h-5" />
                    <span className="font-medium">{item.label}</span>
                    {item.label === 'Open LennbtAI' && (
                      <ExternalLink className="w-4 h-4 ml-auto text-muted-foreground" />
                    )}
                  </button>
                ))}
              </div>

              <div className="border-t border-border p-2">
                <button
                  onClick={async () => {
                    await logout();
                    onClose();
                    navigate('/auth');
                  }}
                  className="w-full flex items-center gap-4 px-4 py-3 hover:bg-accent transition-colors text-left text-destructive"
                >
                  <span className="font-medium">Log out @{user?.username}</span>
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}