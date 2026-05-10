import { useEffect, useState, useRef } from "react";
import { PushNotifications } from "@/lib/pushNotifications";
import { FileFingerprint } from "@/lib/index";
import { SplashScreen } from "@/components/SplashScreen";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router-dom";
import { ROUTE_PATHS } from "@/lib/index";
import { XLayout } from "@/components/XLayout";
import { ScrollToTop } from "@/components/ScrollToTop";
import { NotificationProvider } from "@/components/NotificationSystem";
import { RealTimeProvider } from "@/components/RealTimeSystem";
import { PhoneVerificationBlock, PhoneVerifyBanner } from "@/components/PhoneVerification";
import { RefreshProvider } from "@/contexts/RefreshContext";
import { UserInteractionsProvider } from "@/contexts/UserInteractionsContext";
import { PostDistributionProvider } from "@/contexts/PostDistributionContext";
import { ReplyProvider } from "@/contexts/ReplyContext";
import { UniversalPostActionsProvider } from "@/contexts/UniversalPostActionsContext";
import Home from "@/pages/Home";
import Marketplace from "@/pages/Marketplace";
import Social from "@/pages/Social";
import Clubs from "@/pages/Clubs";
import CreateClub from "@/pages/CreateClub";
import ClubDetail from "@/pages/ClubDetail";
import Profile from "@/pages/Profile";
import { useAuth } from "@/hooks/useAuth";

function ProfileRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user?.username) return <Navigate to="/auth" replace />;
  return <Navigate to={`/profile/${user.username}`} replace />;
}

function FollowersAlias() {
  const { username } = useParams<{ username: string }>();
  return <Navigate to={`/profile/${username}/followers-following?tab=followers`} replace />;
}

import FollowersFollowing from "@/pages/FollowersFollowing";
import Messages from "@/pages/Messages";
import Publish from "@/pages/Publish";
import ManageProjects from "@/pages/ManageProjects";
import EditTool from "@/pages/EditTool";
import ToolDetail from "@/pages/ToolDetail";
import CollaborationSection from "@/pages/CollaborationSection";
import SinglePostPage from "@/pages/SinglePostPage";
import Analytics from "@/pages/Analytics";
import EnhancedDashboard from "@/pages/EnhancedDashboard";
import Notifications from "@/pages/Notifications";
import Login from "@/pages/Login";
import Signup from "@/pages/Signup";
import Saved from "@/pages/Saved";
import Settings from "@/pages/Settings";
import Premium from "@/pages/Premium";
import SearchPage from "@/pages/SearchPage";
import SearchResultsPage from "@/pages/SearchResultsPage";
import HelpCentre from "@/pages/HelpCentre";
import ContactSupport from "@/pages/ContactSupport";
import FinanceOffice from "@/pages/FinanceOffice";
import Auth from "@/pages/Auth";
import Onboarding from "@/pages/Onboarding";
import HashtagSearch from "@/pages/HashtagSearch";
import MobileCreatePost from "@/pages/MobileCreatePost";
import Innovation from "@/pages/Innovation";
import CreateCompany from "@/pages/CreateCompany";
import Videos from "@/pages/Videos";
import Work from "@/pages/Work";
import Services from "@/pages/Services";
import AdsOffice from "@/pages/AdsOffice";
import EditProfilePage from "@/pages/EditProfilePage";
import RevenueAnalytics from "@/pages/RevenueAnalytics";
// Auth Guard - Checks for valid session on app load
const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const currentUser = localStorage.getItem('lokips_current_user');
    const isAuthPage = location.pathname.includes('/auth') || 
                       location.pathname.includes('/onboarding') ||
                       location.pathname.includes('/create-company') ||
                       location.pathname.includes('/login') ||
                       location.pathname.includes('/signup');
    
    if (!currentUser && !isAuthPage) {
      console.log('No valid session found, redirecting to auth...');
      // Save the intended destination so we can redirect back after login
      const destination = location.pathname + location.search;
      if (destination && destination !== '/' && destination !== '/auth') {
        sessionStorage.setItem('lokips_redirect_after_login', destination);
      }
      navigate('/auth', { replace: true });
    }
  }, [navigate, location.pathname]);

  return <>{children}</>;
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const currentUser = localStorage.getItem('lokips_current_user');
  if (!currentUser) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
};

/** One-time banner to ask for browser push notification permission */
const PushPermissionBanner = () => {
  const [show, setShow] = useState(() => {
    if (!('Notification' in window)) return false;
    if (Notification.permission !== 'default') return false;
    if (sessionStorage.getItem('push_banner_dismissed')) return false;
    const user = localStorage.getItem('lokips_current_user');
    return !!user; // Only show when logged in
  });
  const dismissed = useRef(false);

  const dismiss = () => {
    dismissed.current = true;
    sessionStorage.setItem('push_banner_dismissed', '1');
    setShow(false);
  };

  const allow = async () => {
    await PushNotifications.requestPermission();
    dismiss();
  };

  if (!show) return null;

  return (
    <div style={{
      position: 'fixed', bottom: 80, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, width: 'calc(100% - 32px)', maxWidth: 420,
      background: '#0F1419', color: '#fff',
      borderRadius: 14, padding: '14px 16px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
      display: 'flex', gap: 12, alignItems: 'center',
    }}>
      <span style={{ fontSize: 22 }}>🔔</span>
      <div style={{ flex: 1 }}>
        <p style={{ margin: '0 0 3px', fontWeight: 700, fontSize: 14 }}>Stay in the loop</p>
        <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Get notified about likes, comments & follows</p>
      </div>
      <button
        onClick={allow}
        style={{ padding: '7px 14px', background: '#1D9BF0', color: '#fff', border: 'none', borderRadius: 9999, fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
      >Allow</button>
      <button
        onClick={dismiss}
        style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 20, padding: 0, lineHeight: 1 }}
      >×</button>
    </div>
  );
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
});

const App = () => {
  // Show splash screen only on initial app load (not on page navigation)
  const [showSplash, setShowSplash] = useState(() => {
    if (sessionStorage.getItem('lokips_splash_shown')) return false;
    sessionStorage.setItem('lokips_splash_shown', 'true');
    return true;
  });

  useEffect(() => {
    FileFingerprint.migrateExistingFingerprints();
  }, []);


  return (
    <>
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}

      
      <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <NotificationProvider>
          <RealTimeProvider>
            <RefreshProvider>
              <UserInteractionsProvider>
                <PostDistributionProvider>
                  <ReplyProvider>
                    <UniversalPostActionsProvider>
                  <Toaster />
                <Sonner position="top-right" expand={false} richColors />
                <HashRouter>
                  <PhoneVerificationBlock />
                  <PushPermissionBanner />
                  <AuthGuard>
                    <PhoneVerifyBanner />
                    <ScrollToTop />
                    <Routes>
            {/* Public Routes - No Layout */}
            <Route path="/auth" element={<Auth />} />
            <Route path="/auth/signup" element={<Navigate to="/signup" replace />} />
            <Route path="/auth/login" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/create-company" element={<CreateCompany />} />
            
            {/* Protected Routes - Wrapped in Layout */}
            <Route path="*" element={
              <XLayout>
                <Routes>
                  <Route path={ROUTE_PATHS.HOME} element={<ProtectedRoute><Social /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SOCIAL} element={<ProtectedRoute><Social /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.VIDEOS} element={<ProtectedRoute><Videos /></ProtectedRoute>} />
                  <Route path="/work" element={<ProtectedRoute><Work /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.CLUBS} element={<ProtectedRoute><Clubs /></ProtectedRoute>} />
                  <Route path="/clubs/create" element={<ProtectedRoute><CreateClub /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.CLUB_DETAIL} element={<ProtectedRoute><ClubDetail /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.AI_NETWORK} element={<ProtectedRoute><Marketplace /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.MARKETPLACE} element={<Navigate to={ROUTE_PATHS.AI_NETWORK} replace />} />
                  <Route path="/profile" element={<ProtectedRoute><ProfileRedirect /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PROFILE} element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                  <Route path="/profile/:username/followers-following" element={<ProtectedRoute><FollowersFollowing /></ProtectedRoute>} />
                  <Route path="/followers/:username" element={<FollowersAlias />} />
                  <Route path={ROUTE_PATHS.MESSAGES} element={<ProtectedRoute><Messages /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PUBLISH} element={<ProtectedRoute><Publish /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.MANAGE_PROJECTS} element={<ProtectedRoute><ManageProjects /></ProtectedRoute>} />
                  <Route path="/edit-tool/:id" element={<ProtectedRoute><EditTool /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.TOOL_DETAIL} element={<ProtectedRoute><ToolDetail /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.POST_DETAIL} element={<ProtectedRoute><SinglePostPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.COLLABORATION} element={<ProtectedRoute><CollaborationSection /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SAVED} element={<ProtectedRoute><Saved /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SETTINGS} element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PREMIUM} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.FINANCE_OFFICE} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.ANALYTICS} element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.DASHBOARD} element={<ProtectedRoute><EnhancedDashboard /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.NOTIFICATIONS} element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH} element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH_RESULTS} element={<ProtectedRoute><SearchResultsPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.HELP_CENTRE} element={<ProtectedRoute><HelpCentre /></ProtectedRoute>} />
                  <Route path="/contact-support" element={<ProtectedRoute><ContactSupport /></ProtectedRoute>} />
                  <Route path="/finance-office" element={<ProtectedRoute><FinanceOffice /></ProtectedRoute>} />
                  <Route path="/search" element={<ProtectedRoute><HashtagSearch /></ProtectedRoute>} />
                  <Route path="/mobile/create-post" element={<ProtectedRoute><MobileCreatePost /></ProtectedRoute>} />
                  <Route path="/innovation" element={<ProtectedRoute><Innovation /></ProtectedRoute>} />
                  <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
                  <Route path="/ads-office" element={<ProtectedRoute><AdsOffice /></ProtectedRoute>} />
                  <Route path="/edit-profile" element={<ProtectedRoute><EditProfilePage /></ProtectedRoute>} />
                  <Route path="/revenue-analytics" element={<ProtectedRoute><RevenueAnalytics /></ProtectedRoute>} />
                  
                  
                  <Route
                    path="*" 
                    element={
                      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
                        <h1 className="text-4xl font-bold mb-4 text-foreground">404</h1>
                        <p className="text-muted-foreground mb-8">The page you are looking for does not exist in Lokips.</p>
                        <a 
                          href={ROUTE_PATHS.HOME} 
                          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-opacity font-medium"
                        >
                          Back to Home
                        </a>
                      </div>
                    } 
                  />
                </Routes>
              </XLayout>
            } />
          </Routes>
                  </AuthGuard>
                </HashRouter>
                    </UniversalPostActionsProvider>
                  </ReplyProvider>
                </PostDistributionProvider>
              </UserInteractionsProvider>
            </RefreshProvider>
          </RealTimeProvider>
        </NotificationProvider>
      </TooltipProvider>
    </QueryClientProvider>
    </>
  );
};

export default App;