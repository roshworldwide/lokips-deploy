import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { PushNotifications } from "@/lib/pushNotifications";
import { FileFingerprint } from "@/lib/index";
import { SplashScreen } from "@/components/SplashScreen";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router-dom";
import { ReactivationModal } from "@/components/AccountLifecycleModals";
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
import { BlocksProvider } from "@/contexts/BlocksContext";
import { ToolInteractionsProvider } from "@/contexts/ToolInteractionsContext";
import { fetchMyCompanies } from "@/lib/api/companies";
// Core/first-paint pages stay eager; everything else is code-split via React.lazy.
import Social from "@/pages/Social";
const Home = lazy(() => import("@/pages/Home"));
const Marketplace = lazy(() => import("@/pages/Marketplace"));
const Clubs = lazy(() => import("@/pages/Clubs"));
const CreateClub = lazy(() => import("@/pages/CreateClub"));
const ClubDetail = lazy(() => import("@/pages/ClubDetail"));
const Profile = lazy(() => import("@/pages/Profile"));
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

import Auth from "@/pages/Auth";
import Login from "@/pages/Login";
import Signup from "@/pages/Signup";
const FollowersFollowing = lazy(() => import("@/pages/FollowersFollowing"));
const Messages = lazy(() => import("@/pages/Messages"));
const Publish = lazy(() => import("@/pages/Publish"));
const ManageProjects = lazy(() => import("@/pages/ManageProjects"));
const EditTool = lazy(() => import("@/pages/EditTool"));
const ToolDetail = lazy(() => import("@/pages/ToolDetail"));
const CollaborationSection = lazy(() => import("@/pages/CollaborationSection"));
const SinglePostPage = lazy(() => import("@/pages/SinglePostPage"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const EnhancedDashboard = lazy(() => import("@/pages/EnhancedDashboard"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const Saved = lazy(() => import("@/pages/Saved"));
const Settings = lazy(() => import("@/pages/Settings"));
const Premium = lazy(() => import("@/pages/Premium"));
const SearchPage = lazy(() => import("@/pages/SearchPage"));
const SearchResultsPage = lazy(() => import("@/pages/SearchResultsPage"));
const HelpCentre = lazy(() => import("@/pages/HelpCentre"));
const ContactSupport = lazy(() => import("@/pages/ContactSupport"));
const Onboarding = lazy(() => import("@/pages/Onboarding"));
const HashtagSearch = lazy(() => import("@/pages/HashtagSearch"));
const MobileCreatePost = lazy(() => import("@/pages/MobileCreatePost"));
const Innovation = lazy(() => import("@/pages/Innovation"));
const CreateCompany = lazy(() => import("@/pages/CreateCompany"));
const Videos = lazy(() => import("@/pages/Videos"));
const Work = lazy(() => import("@/pages/Work"));
const Services = lazy(() => import("@/pages/Services"));
const AdsOffice = lazy(() => import("@/pages/AdsOffice"));
const EditProfilePage = lazy(() => import("@/pages/EditProfilePage"));
const RevenueAnalytics = lazy(() => import("@/pages/RevenueAnalytics"));

const PageFallback = () => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "50vh" }}>
    <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);
// Auth Guard - Checks for valid session on app load
const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return; // wait for auth to hydrate before deciding
    const isAuthPage = location.pathname.includes('/auth') ||
                       location.pathname.includes('/onboarding') ||
                       location.pathname.includes('/create-company') ||
                       location.pathname.includes('/login') ||
                       location.pathname.includes('/signup');

    if (!user && !isAuthPage) {
      // Save the intended destination so we can redirect back after login
      const destination = location.pathname + location.search;
      if (destination && destination !== '/' && destination !== '/auth') {
        sessionStorage.setItem('lokips_redirect_after_login', destination);
      }
      navigate('/auth', { replace: true });
    }
  }, [navigate, location.pathname, user, isLoading]);

  return <>{children}</>;
};

/**
 * Finish-your-company-registration gate.
 *
 * A company account becomes real the moment its email is verified — but the
 * company page is only created by the LAST step of the wizard. Someone who
 * closes the tab in between owns an account with no company: they can't post
 * jobs, and nobody can find them. Rather than dropping them into a normal
 * signed-in app, send them back to the wizard, which resumes at the steps they
 * still owe (prefilled from `lokips_company_wizard_draft`).
 *
 * Mirrors AuthGuard: an effect + navigate, with the auth/onboarding/wizard
 * pages exempt so the flow itself — and the way out (log out, switch account) —
 * stays reachable.
 */
const CompanySetupGuard = (): null => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading } = useAuth();
  const checkedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (isLoading || !user || user.type !== 'company') return;
    const exempt = ['/auth', '/onboarding', '/create-company', '/login', '/signup'];
    if (exempt.some((p) => location.pathname.startsWith(p))) return;
    // One check per account per session — this must not run on every navigation.
    if (checkedForRef.current === user.id) return;
    checkedForRef.current = user.id;
    let cancelled = false;
    fetchMyCompanies()
      .then((companies) => {
        // Only an empty list is actionable. On any error we stay put: a network
        // hiccup must never bounce a working company account into the wizard.
        if (!cancelled && companies.length === 0) navigate('/create-company', { replace: true });
      })
      .catch(() => {
        checkedForRef.current = null; // let a later navigation retry
      });
    return () => { cancelled = true; };
  }, [navigate, location.pathname, user, isLoading]);

  return null;
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, isLoading, logout } = useAuth();
  if (isLoading) return <PageFallback />; // avoid a flash-redirect during hydration
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  // Reactivation gate (client spec 2026-08-24, Flow 3). A deactivated or
  // pending-deletion account signs in SUCCESSFULLY — that is what lets them
  // restore it — so every protected page is covered until they choose. This
  // is the single choke point, so no page can be reached around it.
  const status = (user as { status?: string }).status;
  if (status === 'deactivated' || status === 'pending_deletion') {
    const u = user as { deactivatedAt?: number | null; deletionScheduledAt?: number | null };
    return (
      <ReactivationModal
        status={status}
        deactivatedAt={u.deactivatedAt}
        deletionScheduledAt={u.deletionScheduledAt}
        onRestored={() => window.location.reload()}
        onLogout={() => { void logout(); }}
      />
    );
  }
  return <>{children}</>;
};

/**
 * Auth + subscription gate for the DASHBOARD only. Revenue Analytics is NOT
 * gated — it is open to every signed-in user (client 2026-08-10).
 * Free-tier users get an upgrade prompt instead of the page.
 */
const SubscriberRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, isLoading } = useAuth();
  if (isLoading) return <PageFallback />;
  if (!user) return <Navigate to="/auth" replace />;
  const tier = (user as { subscriptionTier?: string }).subscriptionTier ?? 'free';
  if (tier === 'free') {
    return (
      <div className="max-w-md mx-auto mt-24 px-6 text-center space-y-4">
        <h2 className="text-2xl font-bold">Dashboard is a subscriber feature</h2>
        <p className="text-muted-foreground">
          Analytics and revenue dashboards are available on the Portfolio and Bureaucrat plans.
          Upgrade to see how your posts, tools, and audience are performing.
        </p>
        <a
          href="#/premium"
          className="inline-block px-6 py-2.5 rounded-full bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity"
        >
          View subscription plans
        </a>
      </div>
    );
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
                  <UniversalPostActionsProvider>
                    <ReplyProvider>
                    <BlocksProvider>
                    <ToolInteractionsProvider>
                  <Toaster />
                <Sonner position="top-right" expand={false} richColors />
                <HashRouter>
                  {/* Phone verification temporarily disabled (gate + nudge banner). */}
                  {/* <PhoneVerificationBlock /> */}
                  <PushPermissionBanner />
                  <AuthGuard>
                    {/* <PhoneVerifyBanner /> */}
                    <CompanySetupGuard />
                    <ScrollToTop />
                    <Suspense fallback={<PageFallback />}>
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
                  {/* X-style: a reply opened as its own thread. */}
                  <Route path="/post/:postId/thread/:replyId" element={<ProtectedRoute><SinglePostPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.COLLABORATION} element={<ProtectedRoute><CollaborationSection /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SAVED} element={<ProtectedRoute><Saved /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SETTINGS} element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PREMIUM} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.FINANCE_OFFICE} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.ANALYTICS} element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.DASHBOARD} element={<SubscriberRoute><EnhancedDashboard /></SubscriberRoute>} />
                  <Route path={ROUTE_PATHS.NOTIFICATIONS} element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH} element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH_RESULTS} element={<ProtectedRoute><SearchResultsPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.HELP_CENTRE} element={<ProtectedRoute><HelpCentre /></ProtectedRoute>} />
                  <Route path="/contact-support" element={<ProtectedRoute><ContactSupport /></ProtectedRoute>} />
                  <Route path="/search" element={<ProtectedRoute><HashtagSearch /></ProtectedRoute>} />
                  <Route path="/mobile/create-post" element={<ProtectedRoute><MobileCreatePost /></ProtectedRoute>} />
                  <Route path="/innovation" element={<ProtectedRoute><Innovation /></ProtectedRoute>} />
                  <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
                  <Route path="/ads-office" element={<ProtectedRoute><AdsOffice /></ProtectedRoute>} />
                  <Route path="/edit-profile" element={<ProtectedRoute><EditProfilePage /></ProtectedRoute>} />
                  {/* Revenue Analytics is open to EVERY signed-in user. Only the
                      Dashboard is a subscriber feature — gating both was wrong
                      (client 2026-08-10). */}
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
                    </Suspense>
                  </AuthGuard>
                </HashRouter>
                    </ToolInteractionsProvider>
                    </BlocksProvider>
                    </ReplyProvider>
                  </UniversalPostActionsProvider>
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