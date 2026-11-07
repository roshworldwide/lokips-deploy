import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { PushNotifications } from "@/lib/pushNotifications";
import { FileFingerprint } from "@/lib/index";
import { SplashScreen } from "@/components/SplashScreen";
import { MaintenanceScreen } from "@/components/MaintenanceScreen";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router-dom";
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
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AuthGateProvider } from "@/contexts/AuthGateContext";
import { AuthRequiredPanel } from "@/components/AuthRequiredPanel";
import { isPublicPath, isAuthPath } from "@/lib/publicRoutes";
import { trackWebLanding } from "@/seo/landing";
import Social from "@/pages/Social";
const Home = lazy(() => import("@/pages/Home"));
const Invite = lazy(() => import("@/pages/Invite"));
const Marketplace = lazy(() => import("@/pages/Marketplace"));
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

import { AtHandleRedirect, UsernameRedirect } from "@/components/HandleRedirects";

import Auth from "@/pages/Auth";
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
const HashtagPage = lazy(() => import("@/pages/HashtagPage"));
const TrendingPage = lazy(() => import("@/pages/TrendingPage"));
const MobileCreatePost = lazy(() => import("@/pages/MobileCreatePost"));
const Innovation = lazy(() => import("@/pages/Innovation"));
const CreateCompany = lazy(() => import("@/pages/CreateCompany"));
const Videos = lazy(() => import("@/pages/Videos"));
const Services = lazy(() => import("@/pages/Services"));
const AdsOffice = lazy(() => import("@/pages/AdsOffice"));
const EditProfilePage = lazy(() => import("@/pages/EditProfilePage"));
const RevenueAnalytics = lazy(() => import("@/pages/RevenueAnalytics"));

const PageFallback = () => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "50vh" }}>
    <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);
/**
 * Remembers where a signed-out visitor was heading, so `navigateAfterAuth` in
 * `pages/Auth.tsx` can send them back once they sign in.
 *
 * It used to *redirect* them to `/auth` as well. It no longer does: a visitor
 * can browse almost the whole app signed out (see `lib/publicRoutes.ts`), and
 * on the pages that do need an account `ProtectedRoute` shows the prompt in
 * place rather than throwing the URL away. Navigating from here as well would
 * race that and undo it.
 */
const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const { user, isLoading } = useAuth();

  /**
   * `web_landing` (spec section 12): how this session arrived.
   *
   * Once per session, after auth has hydrated so `is_logged_in` is true rather
   * than racing it. Only a coarse referrer CATEGORY is sent — never the
   * referrer URL or its query string, which can carry someone's search terms
   * (see `seo/landing.ts`).
   */
  useEffect(() => {
    if (isLoading) return;
    void trackWebLanding(!!user);
  }, [isLoading, user]);

  useEffect(() => {
    if (isLoading) return; // wait for auth to hydrate before deciding
    if (user || isAuthPath(location.pathname) || isPublicPath(location.pathname)) return;

    const destination = location.pathname + location.search;
    if (destination && destination !== '/' && destination !== '/auth') {
      try {
        sessionStorage.setItem('lokips_redirect_after_login', destination);
      } catch {
        /* private mode — they land on /social instead */
      }
    }
  }, [location.pathname, location.search, user, isLoading]);

  return <>{children}</>;
};

/**
 * Gate for a page that needs an account.
 *
 * Public paths fall straight through, so opening a page up is a one-line edit
 * to `lib/publicRoutes.ts` — the route JSX below doesn't change. For anything
 * still gated, a signed-out visitor gets `AuthRequiredPanel` (the prompt, on
 * this URL) instead of a redirect to `/auth`.
 */
const ProtectedRoute = ({ children, reason }: { children: React.ReactNode; reason?: string }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <PageFallback />; // avoid a flash of the prompt during hydration
  if (!user && !isPublicPath(location.pathname)) {
    return <AuthRequiredPanel reason={reason} />;
  }
  return <>{children}</>;
};

/**
 * Auth + subscription gate: the analytics dashboard is a subscriber feature.
 * Free-tier users get an upgrade prompt instead of the page.
 */
const SubscriberRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, isLoading } = useAuth();
  if (isLoading) return <PageFallback />;
  if (!user) return <AuthRequiredPanel reason="see your dashboard" />;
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
          href="/premium"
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

  const [isMaintenance, setIsMaintenance] = useState(false);

  useEffect(() => {
    FileFingerprint.migrateExistingFingerprints();
  }, []);

  useEffect(() => {
    const onMaintenance = () => setIsMaintenance(true);
    window.addEventListener('lokips-maintenance', onMaintenance);
    return () => window.removeEventListener('lokips-maintenance', onMaintenance);
  }, []);

  if (isMaintenance) return <MaintenanceScreen />;

  return (
    <>
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}

      
      <QueryClientProvider client={queryClient}>
      <LanguageProvider>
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
                <BrowserRouter>
                  {/* AuthGateProvider lives INSIDE the router: its prompt dialog
                      navigates to /auth, so it needs a router context. */}
                  <AuthGateProvider>
                  {/* Phone verification temporarily disabled (gate + nudge banner). */}
                  {/* <PhoneVerificationBlock /> */}
                  <PushPermissionBanner />
                  <AuthGuard>
                    {/* <PhoneVerifyBanner /> */}
                    <ScrollToTop />
                    <Suspense fallback={<PageFallback />}>
                    <Routes>
            {/* Public Routes - No Layout */}
            <Route path="/auth" element={<Auth />} />
            {/* Refer & User Fest: where a friend lands without the app. */}
            <Route path="/invite/:code" element={<Invite />} />
            {/* Sign-in and sign-up live only on /auth (its ?action= opens the
                right step); every older address lands there. */}
            <Route path="/auth/signup" element={<Navigate to="/auth?action=signup" replace />} />
            <Route path="/auth/login" element={<Navigate to="/auth?action=login" replace />} />
            <Route path="/login" element={<Navigate to="/auth?action=login" replace />} />
            <Route path="/signup" element={<Navigate to="/auth?action=signup" replace />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/create-company" element={<CreateCompany />} />
            
            {/* Protected Routes - Wrapped in Layout */}
            <Route path="*" element={
              <XLayout>
                <Routes>
                  {/* Which of these a signed-out visitor may open is decided by
                      `lib/publicRoutes.ts`, which `ProtectedRoute` consults —
                      NOT by the wrapper here. Most of the app is readable
                      without an account; the per-account pages below pass a
                      `reason` so the prompt can say what it's for. Actions on a
                      public page are gated by `requireAuth`, never by the route. */}
                  <Route path={ROUTE_PATHS.HOME} element={<Social />} />
                  <Route path={ROUTE_PATHS.SOCIAL} element={<Social />} />
                  <Route path={ROUTE_PATHS.VIDEOS} element={<ProtectedRoute><Videos /></ProtectedRoute>} />
                  {/* Opinions was removed from the web app (2026-10-22). Old
                      links and bookmarks land on the feed rather than the 404. */}
                  <Route path="/opinions/*" element={<Navigate to={ROUTE_PATHS.HOME} replace />} />
                  <Route path={ROUTE_PATHS.AI_NETWORK} element={<ProtectedRoute><Marketplace /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.MARKETPLACE} element={<Navigate to={ROUTE_PATHS.AI_NETWORK} replace />} />
                  <Route path="/profile" element={<ProtectedRoute reason="see your own profile"><ProfileRedirect /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PROFILE} element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                  <Route path="/profile/:username/followers-following" element={<ProtectedRoute><FollowersFollowing /></ProtectedRoute>} />
                  <Route path="/followers/:username" element={<FollowersAlias />} />
                  {/* Short share links: /@username and /u/username → /profile/username.
                      (See src/components/HandleRedirects.tsx for why "/@:username" can't
                      be its own route pattern in React Router v6.) */}
                  <Route path="/u/:username" element={<UsernameRedirect />} />
                  <Route path={ROUTE_PATHS.MESSAGES} element={<ProtectedRoute reason="read your messages"><Messages /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PUBLISH} element={<ProtectedRoute reason="publish a tool"><Publish /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.MANAGE_PROJECTS} element={<ProtectedRoute reason="manage your projects"><ManageProjects /></ProtectedRoute>} />
                  <Route path="/edit-tool/:id" element={<ProtectedRoute reason="edit a tool"><EditTool /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.TOOL_DETAIL} element={<ProtectedRoute><ToolDetail /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.POST_DETAIL} element={<ProtectedRoute><SinglePostPage /></ProtectedRoute>} />
                  {/* X-style: a reply opened as its own thread. */}
                  <Route path="/post/:postId/thread/:replyId" element={<ProtectedRoute><SinglePostPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.COLLABORATION} element={<ProtectedRoute reason="collaborate on a project"><CollaborationSection /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SAVED} element={<ProtectedRoute reason="keep saved items"><Saved /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SETTINGS} element={<ProtectedRoute reason="change your settings"><Settings /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.PREMIUM} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.FINANCE_OFFICE} element={<ProtectedRoute><Premium /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.ANALYTICS} element={<ProtectedRoute reason="see your analytics"><Analytics /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.DASHBOARD} element={<SubscriberRoute><EnhancedDashboard /></SubscriberRoute>} />
                  <Route path={ROUTE_PATHS.NOTIFICATIONS} element={<ProtectedRoute reason="see your notifications"><Notifications /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH} element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.SEARCH_RESULTS} element={<ProtectedRoute><SearchResultsPage /></ProtectedRoute>} />
                  <Route path={ROUTE_PATHS.HELP_CENTRE} element={<ProtectedRoute><HelpCentre /></ProtectedRoute>} />
                  <Route path="/contact-support" element={<ProtectedRoute><ContactSupport /></ProtectedRoute>} />
                  <Route path="/search" element={<ProtectedRoute><HashtagSearch /></ProtectedRoute>} />
                  {/* Public hub page. `linkify` points every #tag at this, so
                      it must exist or the whole site emits dead links. */}
                  <Route path="/hashtag/:tag" element={<ProtectedRoute><HashtagPage /></ProtectedRoute>} />
                  {/* Public hub page: the crawl path to every active topic. */}
                  <Route path="/trending" element={<ProtectedRoute><TrendingPage /></ProtectedRoute>} />
                  <Route path="/mobile/create-post" element={<ProtectedRoute reason="post"><MobileCreatePost /></ProtectedRoute>} />
                  <Route path="/innovation" element={<ProtectedRoute><Innovation /></ProtectedRoute>} />
                  <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
                  <Route path="/ads-office" element={<ProtectedRoute reason="run ads"><AdsOffice /></ProtectedRoute>} />
                  <Route path="/edit-profile" element={<ProtectedRoute reason="edit your profile"><EditProfilePage /></ProtectedRoute>} />
                  <Route path="/revenue-analytics" element={<SubscriberRoute><RevenueAnalytics /></SubscriberRoute>} />

                  {/* Twitter/Instagram-style short link, e.g. /@arjun.mehta. Dynamic,
                      so it only wins when nothing static above it matched. */}
                  <Route path="/:handle" element={<AtHandleRedirect />} />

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
                  </AuthGateProvider>
                </BrowserRouter>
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
      </LanguageProvider>
    </QueryClientProvider>
    </>
  );
};

export default App;