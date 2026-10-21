import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  Search,
  Home,
  ShoppingBag,
  Users,
  MessageSquare,
  PlusSquare,
  Bell,
  TrendingUp,
  Menu,
  X,
  ChevronRight,
  User as UserIcon,
  LogOut,
  Sparkles,
  Upload,
  PlusCircle,
  Globe,
  Wallet
} from 'lucide-react';
import { ROUTE_PATHS, formatCompactNumber } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { ProfileAvatar } from '@/components/ProfileAvatar';

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [showPublishOptions, setShowPublishOptions] = useState(false);
  const [showCreatePost, setShowCreatePost] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(80); // h-20 = 80px — matches actual header height

  useEffect(() => {
    const updateHeight = () => {
      if (headerRef.current) {
        setHeaderHeight(headerRef.current.offsetHeight);
      }
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    if (headerRef.current) ro.observe(headerRef.current);
    return () => ro.disconnect();
  }, []);

  const navItems = [
    { label: t('nav.home', 'Home'), path: ROUTE_PATHS.HOME, icon: Home },
    { label: 'Web Network', path: ROUTE_PATHS.HOME, icon: Globe },
    { label: t('nav.social', 'Social'), path: ROUTE_PATHS.SOCIAL, icon: Users },
    { label: t('nav.messages', 'Messages'), path: ROUTE_PATHS.MESSAGES, icon: MessageSquare },
  ];

  const trendingTopics = [
    { name: '#QuantumLLM', posts: '12.4k' },
    { name: '#MorganFeedConf', posts: '8.2k' },
    { name: '#AutoAgents2026', posts: '5.1k' },
    { name: '#EthicalAI', posts: '3.9k' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* Navigation Header */}
      <header
        ref={headerRef}
        className="fixed top-0 w-full z-50 border-b border-border bg-background/80 backdrop-blur-md transition-all duration-300"
      >
        <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-20">
            {/* Logo Section */}
            <div className="flex items-center gap-8">
              <Link to={ROUTE_PATHS.HOME} className="flex items-center gap-2 group">
                <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-primary-foreground shadow-lg shadow-primary/20 group-hover:scale-105 transition-transform">
                  <Sparkles size={24} />
                </div>
                <span className="hidden sm:block text-xl font-bold tracking-tight text-foreground">
                  Lokips
                </span>
              </Link>

              {/* Desktop Search Bar */}
              <div className="hidden md:flex relative group">
                <div className={`flex items-center bg-muted rounded-full px-4 py-2 transition-all duration-200 border ${isSearchFocused ? 'ring-2 ring-primary/20 border-primary w-80' : 'border-transparent w-64'}`}>
                  <Search className="text-muted-foreground mr-2" size={18} />
                  <input
                    type="text"
                    // Web Network's own search bar. The multilingual spec
                    // excludes all of Web Network, so this stays English even
                    // when the account language is set to Hindi.
                    placeholder="Search tools, models, or people..."
                    className="bg-transparent border-none outline-none text-sm w-full placeholder:text-muted-foreground"
                    onFocus={() => setIsSearchFocused(true)}
                    onBlur={() => setIsSearchFocused(false)}
                  />
                </div>
              </div>
            </div>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`
                  }
                >
                  <item.icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            {/* User Actions */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => setShowPublishOptions(true)}
                className="hidden lg:flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity shadow-md shadow-primary/20"
              >
                <PlusSquare size={18} />
                <span>{t('nav.publish', 'Publish')}</span>
              </button>

              <button className="relative p-2 text-muted-foreground hover:text-foreground transition-colors">
                <Bell size={22} />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-destructive rounded-full border-2 border-background"></span>
              </button>

              {user ? (
                <div className="flex items-center gap-3 pl-2 border-l border-border">
                  <Link 
                    to={ROUTE_PATHS.PROFILE.replace(':username', user.username)}
                    className="flex items-center gap-3 group"
                  >
                    <img
                      src={user.avatar}
                      alt={user.name}
                      className="w-9 h-9 rounded-full object-cover ring-2 ring-transparent group-hover:ring-primary/40 transition-all"
                    />
                    <div className="hidden xl:block">
                      <p className="text-xs font-semibold leading-none">{user.name}</p>
                      <p className="text-[10px] text-muted-foreground">@{user.username}</p>
                    </div>
                  </Link>
                  <button 
                    onClick={async () => {
                      await logout();
                      navigate('/auth');
                    }}
                    className="p-2 text-muted-foreground hover:text-destructive transition-colors"
                    title="Logout"
                  >
                    <LogOut size={18} />
                  </button>
                </div>
              ) : (
                <Link
                  to="/auth?action=login"
                  className="text-sm font-semibold bg-secondary text-secondary-foreground px-5 py-2 rounded-full hover:bg-accent transition-colors"
                >
                  Sign In
                </Link>
              )}

              {/* Mobile Menu Toggle */}
              <button
                className="md:hidden p-2 text-muted-foreground"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              >
                {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu Overlay */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-border bg-background animate-in slide-in-from-top duration-300">
            <div className="px-4 pt-2 pb-6 space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className="flex items-center gap-4 p-4 rounded-xl text-foreground hover:bg-muted"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <item.icon size={22} className="text-primary" />
                  <span className="font-medium">{item.label}</span>
                </Link>
              ))}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setShowPublishOptions(true);
                }}
                className="flex items-center gap-4 p-4 rounded-xl bg-primary text-primary-foreground w-full text-left"
              >
                <PlusSquare size={22} />
                <span className="font-semibold">{t('nav.publish', 'Publish')}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Layout - Proper Desktop Grid */}
      <main
        style={{ paddingTop: `${headerHeight}px` }}
        className="min-h-screen bg-background pb-0 md:pb-0"
      >
        <div className="md:pb-0 pb-20">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-lg border-t border-border flex justify-around items-center h-16 z-50 px-2">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center w-full h-full gap-1 transition-colors ${
                isActive ? 'text-primary' : 'text-muted-foreground'
              }`
            }
          >
            <item.icon size={20} />
          </NavLink>
        ))}
        {user && (
          <NavLink
            to={ROUTE_PATHS.PROFILE.replace(':username', user.username)}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center w-full h-full gap-1 transition-colors ${
                isActive ? 'text-primary' : 'text-muted-foreground'
              }`
            }
          >
            <ProfileAvatar
              src={user.avatar}
              alt={user.name}
              fallback={user.name}
              className="w-5 h-5"
            />
          </NavLink>
        )}
      </nav>
      
      {/* Publish Options Modal */}
      {showPublishOptions && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg mx-4 shadow-2xl animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">{t('compose.what_publish', 'What would you like to publish?')}</h2>
              <button 
                onClick={() => setShowPublishOptions(false)}
                className="rounded-full w-8 h-8 p-0 hover:bg-accent transition-colors flex items-center justify-center text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            {/* Modal Content */}
            <div className="p-6 space-y-4">
              <button 
                onClick={() => {
                  setShowPublishOptions(false);
                  navigate(ROUTE_PATHS.PUBLISH);
                }}
                className="w-full p-5 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-all flex items-center gap-4"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  {/* Web Network project upload: excluded from translation by
                      the multilingual spec. Deliberately left in English. */}
                  <h3 className="font-bold text-lg">Publish Your AI Tools/Projects</h3>
                  <p className="text-sm opacity-90">Publish Your AI Tools & Projects to Web Network or Profile</p>
                </div>
              </button>
              
              <button 
                onClick={() => {
                  setShowPublishOptions(false);
                  setShowCreatePost(true);
                }}
                className="w-full p-5 bg-secondary text-secondary-foreground rounded-xl font-semibold border border-border hover:bg-accent transition-all flex items-center gap-4"
              >
                <div className="w-14 h-14 bg-accent rounded-xl flex items-center justify-center">
                  <PlusCircle className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">{t('compose.post', 'Post')}</h3>
                  <p className="text-sm text-muted-foreground">{t('compose.post_subtitle', 'Share your thoughts, updates, insights with Everyone')}</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* X.com Style Create Post Modal */}
      {showCreatePost && (
        <div className="fixed inset-0 z-[9999] flex items-start justify-center pt-12 bg-black/30 backdrop-blur-[2px]">
          <div className="bg-card border border-border rounded-2xl w-full max-w-2xl mx-4 shadow-2xl animate-in slide-in-from-top-4 duration-300">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">{t('compose.create_post', 'Create Post')}</h2>
              <button 
                onClick={() => setShowCreatePost(false)}
                className="rounded-full w-8 h-8 p-0 hover:bg-accent transition-colors flex items-center justify-center text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            {/* Modal Content */}
            <div className="p-6">
              <div className="flex gap-4">
                {/* User Avatar */}
                <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-lg">
                  {user?.name?.charAt(0) || 'U'}
                </div>
                
                {/* Post Content */}
                <div className="flex-1 space-y-6">
                  <textarea
                    placeholder="What's Going on?"
                    className="w-full min-h-[200px] p-4 bg-transparent border border-border rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 text-xl placeholder:text-muted-foreground"
                    maxLength={280}
                  />
                  
                  {/* Post Options */}
                  <div className="flex items-center justify-between pt-4 border-t border-border">
                    <div className="flex items-center gap-6">
                      <button className="text-primary hover:bg-primary/10 p-3 rounded-full transition-colors text-lg">
                        📷 Photo
                      </button>
                      <button className="text-primary hover:bg-primary/10 p-3 rounded-full transition-colors text-lg">
                        🔗 Link
                      </button>
                      <button className="text-primary hover:bg-primary/10 p-3 rounded-full transition-colors text-lg">
                        #️⃣ Tag
                      </button>
                    </div>
                    
                    <div className="flex items-center gap-4">
                      <span className="text-lg text-muted-foreground">280</span>
                      <button 
                        className="rounded-full px-8 py-3 bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors disabled:opacity-50 text-lg"
                        onClick={() => {
                          // Add post logic here
                          setShowCreatePost(false);
                        }}
                      >
                        Post
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Hamburger Menu Button */}
      <button
        className="mobile-hamburger"
        onClick={() => setIsMobileMenuOpen(true)}
        aria-label={t('nav.open_menu', 'Open menu')}
      >
        <Menu size={24} />
      </button>

      {/* Mobile Drawer Overlay */}
      <div
        className={`mobile-drawer-overlay ${isMobileMenuOpen ? 'open' : ''}`}
        onClick={() => setIsMobileMenuOpen(false)}
      />

      {/* Mobile Drawer */}
      <div className={`mobile-drawer ${isMobileMenuOpen ? 'open' : ''}`}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <div style={{width:40,height:40,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
              <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
            </div>
            <span className="text-xl font-bold">Lokips</span>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="p-2 hover:bg-accent rounded-lg"
          >
            <X size={24} />
          </button>
        </div>

        {/* User Profile in Drawer */}
        {user && (
          <Link
            to={ROUTE_PATHS.PROFILE.replace(':username', user.username)}
            className="flex items-center gap-3 p-3 rounded-lg hover:bg-accent mb-4"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <img
              src={user.avatar}
              alt={user.name}
              className="w-12 h-12 rounded-full object-cover"
            />
            <div>
              <p className="font-semibold">{user.name}</p>
              <p className="text-sm text-muted-foreground">@{user.username}</p>
            </div>
          </Link>
        )}

        {/* Navigation Items in Drawer */}
        <nav className="space-y-1">
          <NavLink
            to={ROUTE_PATHS.HOME}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground hover:bg-accent'
              }`
            }
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <Home size={22} />
            <span className="font-medium">Home</span>
          </NavLink>

          <NavLink
            to={ROUTE_PATHS.SOCIAL}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground hover:bg-accent'
              }`
            }
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <Users size={22} />
            <span className="font-medium">Social</span>
          </NavLink>

          <NavLink
            to={ROUTE_PATHS.AI_NETWORK}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground hover:bg-accent'
              }`
            }
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <Globe size={22} />
            <span className="font-medium">Web Network</span>
          </NavLink>

          <NavLink
            to={ROUTE_PATHS.MESSAGES}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground hover:bg-accent'
              }`
            }
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <MessageSquare size={22} />
            <span className="font-medium">Messages</span>
          </NavLink>

          <button
            onClick={() => {
              setIsMobileMenuOpen(false);
              // Navigate to notifications
            }}
            className="flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-foreground hover:bg-accent w-full text-left"
          >
            <Bell size={22} />
            <span className="font-medium">Notifications</span>
          </button>

          <button
            onClick={() => {
              setIsMobileMenuOpen(false);
              setShowPublishOptions(true);
            }}
            className="flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-foreground hover:bg-accent w-full text-left"
          >
            <Upload size={22} />
            <span className="font-medium">{t('nav.publish', 'Publish')}</span>
          </button>

          <button
            onClick={async () => {
              await logout();
              setIsMobileMenuOpen(false);
              navigate('/auth');
            }}
            className="flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-destructive hover:bg-destructive/10 w-full text-left mt-4"
          >
            <LogOut size={22} />
            <span className="font-medium">Logout</span>
          </button>
        </nav>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav">
        <NavLink
          to={ROUTE_PATHS.HOME}
          className={({ isActive }) =>
            `nav-item ${isActive ? 'active' : ''}`
          }
        >
          <Home className="icon" />
          <span>Home</span>
        </NavLink>

        <NavLink
          to={ROUTE_PATHS.SEARCH}
          className={({ isActive }) =>
            `nav-item ${isActive ? 'active' : ''}`
          }
        >
          <Search className="icon" />
          <span>{t('nav.search', 'Search')}</span>
        </NavLink>

        <button
          className="nav-item post-btn"
          onClick={() => setShowCreatePost(true)}
          aria-label="Create post"
        >
          <PlusCircle size={28} />
        </button>

        <button
          className="nav-item"
          onClick={() => {
            // Navigate to notifications
          }}
        >
          <Bell className="icon" />
          <span>{t('nav.notifs_short', 'Notifs')}</span>
        </button>

        {user && (
          <NavLink
            to={ROUTE_PATHS.PROFILE.replace(':username', user.username)}
            className={({ isActive }) =>
              `nav-item ${isActive ? 'active' : ''}`
            }
          >
            <ProfileAvatar
              src={user.avatar}
              alt={user.name}
              fallback={user.name}
              className="w-6 h-6"
            />
            <span>Profile</span>
          </NavLink>
        )}
      </nav>
    </div>
  );
}