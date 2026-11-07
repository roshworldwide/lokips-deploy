import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { Eye, EyeOff, X, ArrowLeft, Building2 } from 'lucide-react';
import { SEO } from '@/components/SEO';
import { EmailVerificationStep } from '@/components/EmailVerification';
import { ForgotPasswordFlow } from '@/components/ForgotPassword';
import { useAuth, cancelAddAccount, establishSession } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiErrorMessage } from '@/lib/apiClient';
import { fetchMe } from '@/lib/api/auth';
import { checkIdentifierExists } from '@/lib/api/auth';
import { searchUsers } from '@/lib/api/users';
import {
  completeOnboarding,
  requestPasswordReset,
  type EmailVerifyConfirmResponse,
} from '@/lib/api/auth';
const FloatingInput = ({
  label,
  type = "text",
  value,
  onChange,
  rightElement,
  error,
  ...props
}: any) => {
  const [focused, setFocused] = useState(false);
  const active = focused || value && value.length > 0;
  return <div className="relative w-full mb-6">
      <input type={type} value={value} onChange={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={{
      width: '100%',
      padding: '24px 12px 8px 12px',
      fontSize: 17,
      background: '#FFFFFF',
      border: `1px solid ${error ? '#F4212E' : focused ? '#1D9BF0' : '#CFD9DE'}`,
      borderRadius: 4,
      color: '#0F1419',
      outline: 'none'
    }} {...props} />
      <label style={{
      position: 'absolute',
      left: 12,
      transition: 'all 0.2s',
      pointerEvents: 'none',
      top: active ? 6 : 16,
      fontSize: active ? 13 : 17,
      color: error ? '#F4212E' : focused ? '#1D9BF0' : '#536471'
    }}>
        {label}
      </label>
      {rightElement && <div style={{
      position: 'absolute',
      right: 12,
      top: '50%',
      transform: 'translateY(-50%)'
    }}>
          {rightElement}
        </div>}
      {error && <div style={{
      color: '#F4212E',
      fontSize: 13,
      marginTop: 4
    }}>
          {error}
        </div>}
    </div>;
};
const Modal = ({
  children,
  onClose,
  onBack,
  showBack = false
}: any) => <div className="fixed inset-0 bg-[rgba(0,0,0,0.4)] z-50 flex items-center justify-center p-0 md:p-4">
    <div className="bg-[#FFFFFF] w-full h-full md:h-auto md:min-h-[400px] md:max-h-[90vh] md:max-w-[600px] md:rounded-2xl flex flex-col relative overflow-hidden auth-modal modal-content">
      <div className="flex items-center justify-between p-4 h-14">
        <div className="w-14 flex items-center justify-start">
          {showBack ? <button onClick={onBack} className="p-2 hover:bg-[#EFF3F4] rounded-full transition-colors">
              <ArrowLeft className="w-5 h-5 text-[#0F1419]" />
            </button> : <button onClick={onClose} className="p-2 hover:bg-[#EFF3F4] rounded-full transition-colors">
              <X className="w-5 h-5 text-[#0F1419]" />
            </button>}
        </div>
        <div className="flex-1 flex justify-center">
          <div style={{width:36,height:36,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
            <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
          </div>
        </div>
        <div className="w-14"></div>
      </div>
      <div className="flex-1 overflow-y-auto p-8 flex flex-col text-[#0F1419]">
        {children}
      </div>
    </div>
  </div>;
export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const {
    toast
  } = useToast();
  const { signIn, signUp, user: currentAuthUser } = useAuth();
  const currentUserId = currentAuthUser?.id ?? null;

  // Helper: navigate to saved destination after login, or fall back to /social.
  // This is the single choke-point for "auth is done" — clear the add-account
  // flag here so the new account B is finally promoted and normal redirects
  // resume.
  const navigateAfterAuth = () => {
    try {
      sessionStorage.removeItem('lokips_adding_account');
    } catch {
      /* ignore */
    }
    const redirect = sessionStorage.getItem('lokips_redirect_after_login');
    sessionStorage.removeItem('lokips_redirect_after_login');
    navigate(redirect || '/social', { replace: true });
  };

  // Check URL parameters to open specific modals. Depends on location.search so
  // entering the add-account flow (which navigates to /auth?action=…) re-opens
  // the correct modal even if the Auth page was already mounted.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const action = params.get('action');
    if (action === 'signup') {
      setShowSignupModal(true);
    } else if (action === 'login') {
      setShowLoginModal(true);
    }
  }, [location.search]);

  // Modal states
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showSignupModal, setShowSignupModal] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showSocialAuthMessage, setShowSocialAuthMessage] = useState(false);
  const [socialAuthType, setSocialAuthType] = useState('');

  // Onboarding states
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [followedUsers, setFollowedUsers] = useState<string[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<{ id: string; name: string; username: string; bio: string; avatar?: string | null }[]>([]);

  // Pull a fresh list of suggested accounts the moment the user enters step 2.
  useEffect(() => {
    if (!(showOnboarding && onboardingStep === 2)) return;
    let cancelled = false;
    (async () => {
      try {
        const users = await searchUsers('a', 10);
        if (cancelled) return;
        const filtered = users
          .filter((u) => u.id !== currentAuthUser?.id)
          .map((u) => ({ id: u.id, name: u.name, username: u.username, bio: u.bio, avatar: u.avatar }));
        setSuggestedUsers(filtered);
      } catch (err) {
        console.warn('[onboarding] failed to fetch suggested users:', err);
        if (!cancelled) setSuggestedUsers([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showOnboarding, onboardingStep, currentAuthUser?.id]);

  // Step states
  const [loginStep, setLoginStep] = useState(1);
  const [signupStep, setSignupStep] = useState(1);

  // Browser / phone back inside the signup wizard = one step back. The steps
  // are component state, not URLs, so back used to leave /auth and drop
  // everything typed so far (worst on the email-code step). While past step 1
  // we keep ONE extra same-URL history entry; back consumes it, we step back
  // and re-arm it if still past step 1. Returning to step 1 by the in-modal
  // arrow removes it. When the modal closes on success it is left alone: the
  // redirect after sign-up navigates with `replace`, which overwrites it.
  const signupBackGuard = useRef(false);
  useEffect(() => {
    const wanted = showSignupModal && signupStep > 1;
    if (wanted && !signupBackGuard.current) {
      // Spread the router's own state (key/idx) so React Router reads the
      // guard as the page it already shows.
      window.history.pushState({ ...window.history.state, lokipsSignupStep: true }, '');
      signupBackGuard.current = true;
    } else if (!wanted && signupBackGuard.current) {
      signupBackGuard.current = false;
      if (showSignupModal) window.history.back();
    }
  }, [showSignupModal, signupStep]);
  useEffect(() => {
    const onPop = () => {
      if (!signupBackGuard.current) return;
      signupBackGuard.current = false;
      setSignupStep((s) => Math.max(1, s - 1));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Form state
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginId, setLoginId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // The email the backend reserved for the pending signup. The OTP step used to
  // read the address off the (already signed-in) user; there is no user until
  // the code is confirmed now, so it has to be carried through the wizard.
  const [pendingEmail, setPendingEmail] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);

  // DOB state
  const [dobMonth, setDobMonth] = useState('');
  const [dobDay, setDobDay] = useState('');
  const [dobYear, setDobYear] = useState('');

  // Error states for inline validation
  const [loginError, setLoginError] = useState('');
  /** True while the identifier pre-check (exists? already on device?) runs. */
  const [checkingIdentifier, setCheckingIdentifier] = useState(false);
  // The identifier belongs to the account that is LIVE on this device right now.
  const [sessionConflict, setSessionConflict] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [dobError, setDobError] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');

  // Clear login errors when user starts typing
  useEffect(() => {
    setLoginError('');
  }, [loginId]);
  useEffect(() => {
    setPasswordError('');
  }, [password]);

  // Clear signup errors when user starts typing
  useEffect(() => {
    setEmailError('');
  }, [email]);
  useEffect(() => {
    setUsernameError('');
  }, [username]);
  useEffect(() => {
    setDobError('');
  }, [dobMonth, dobDay, dobYear]);

  // Real-time username availability check
  useEffect(() => {
    if (!username || username.length < 3) {
      setUsernameStatus('idle');
      return;
    }

    // Validate format
    const regex = /^[a-z][a-z0-9_]{2,19}$/;
    if (!regex.test(username)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const users = await searchUsers(username, 10);
        if (cancelled) return;
        const taken = users.some((u) => u.username.toLowerCase() === username.toLowerCase());
        setUsernameStatus(taken ? 'taken' : 'available');
      } catch {
        if (!cancelled) setUsernameStatus('available'); // assume free; real signup will reject if not
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username]);
  useEffect(() => {
    // Check if user wants to create new account or login (URL params)
    const params = new URLSearchParams(location.search);
    const action = params.get('action');

    // While the add-account flow is active, never bounce to the feed — the
    // flow deliberately (re)authenticates and we must let it run to completion
    // (onboarding for a new account, login for an existing one). navigateAfterAuth
    // clears this flag when auth genuinely finishes.
    let addingAccount = false;
    try {
      addingAccount = sessionStorage.getItem('lokips_adding_account') === '1';
    } catch {
      /* ignore */
    }
    if (addingAccount) {
      return;
    }

    // Onboarding runs *after* the session exists (a signup's session is only
    // issued once the email code is confirmed). Without this guard the freshly
    // broadcast user would immediately bounce us to the feed and the
    // interests/follow steps would never render.
    if (showOnboarding) {
      return;
    }

    // If action is specified, don't redirect - show the modal
    if (action === 'signup' || action === 'login') {
      return;
    }
    if (currentAuthUser) {
      // The backend marks `isOnboarded` on the API user; useAuth maps the public
      // fields, so we re-fetch via /auth/me when needed. For now, trust the cache:
      // if a token + cached user exist, send the user straight to the feed.
      window.dispatchEvent(new Event('lokips-user-ready'));
      navigateAfterAuth();
    }
  }, [navigate, currentAuthUser, location.search, showOnboarding]);

  // Helper to close modal and navigate back if user came from another page
  const handleCloseModal = () => {
    const params = new URLSearchParams(location.search);
    const action = params.get('action');

    // If we're mid add-account, the active session was parked/cleared. Restore
    // the previous account instead of dumping the user on an unauthenticated
    // page. cancelAddAccount reloads on success, so bail out here.
    let addingAccount = false;
    try {
      addingAccount = sessionStorage.getItem('lokips_adding_account') === '1';
    } catch {
      /* ignore */
    }
    if (addingAccount && cancelAddAccount()) {
      return;
    }

    // If user came via URL params (from another page), navigate back
    if (action) {
      navigate(-1); // Go back to previous page
    } else {
      // Just close the modal
      setShowLoginModal(false);
      setShowSignupModal(false);
      setLoginStep(1);
      setSignupStep(1);
      setLoginId('');
      setPassword('');
      setFullName('');
      setUsername('');
      setEmail('');
      setPendingEmail('');
      // Never let an old attempt's error ("password incorrect") reappear the
      // next time the auth modal opens — for any account.
      setLoginError('');
      setPasswordError('');
    }
  };
  const validateUsername = (uname: string) => {
    const regex = /^[a-z][a-z0-9_]{2,19}$/;
    if (!regex.test(uname)) return {
      valid: false,
      message: 'Username must be 3-20 characters. Lowercase letters, numbers, underscores only.'
    };
    return { valid: true } as const;
  };
  const validateEmail = (mail: string) => {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!regex.test(mail)) return {
      valid: false,
      message: 'Enter a valid email address.'
    };
    const validTLDs = ['com', 'net', 'org', 'edu', 'gov', 'mil', 'co', 'io', 'ai', 'app', 'dev', 'tech', 'info', 'biz', 'me', 'us', 'uk', 'ca', 'au', 'de', 'fr', 'jp', 'cn', 'in', 'br', 'ru', 'it', 'es', 'nl', 'se', 'no', 'dk', 'fi', 'pl', 'be', 'at', 'ch', 'nz', 'sg', 'hk', 'kr', 'tw', 'mx', 'ar', 'cl', 'co.uk', 'co.in', 'co.jp', 'co.nz', 'co.za', 'com.au', 'com.br', 'com.cn', 'com.mx', 'com.ar'];
    const domain = mail.split('@')[1];
    const tld = domain.split('.').slice(-1)[0].toLowerCase();
    const fullTld = domain.split('.').slice(-2).join('.').toLowerCase();
    if (!validTLDs.includes(tld) && !validTLDs.includes(fullTld)) {
      return {
        valid: false,
        message: 'Please enter a valid email address with a recognized domain (e.g., .com, .net, .org).'
      };
    }
    return { valid: true } as const;
  };

  // Login Handlers
  //
  // Validate the identifier BEFORE asking for a password:
  //   1. does the account exist at all?
  //   2. is that exact account already signed in on this device?
  // Either way the user gets a precise message at the step where they can act
  // on it, instead of a generic failure after typing a password.
  const handleLoginNext = async () => {
    const identifier = loginId.trim().replace(/^@/, '');
    if (!identifier) {
      setLoginError('Enter email or username');
      return;
    }
    setLoginError('');
    setCheckingIdentifier(true);
    try {
      const { exists, userId } = await checkIdentifierExists(identifier);
      if (!exists) {
        setLoginError('This username/email is not registered. Please check and try again.');
        return;
      }
      // Is this the account ACTIVELY signed in right now? Only a LIVE session
      // blocks — not mere membership in the saved-accounts list, and not the
      // cached user either. The token is re-probed against /auth/me first: if it
      // has expired or been revoked (the ~12-14 day silent logout), the probe
      // 401s, useAuth force-signs-out exactly like a manual logout, and the user
      // simply signs in again. Blocking on the cache locked people out of their
      // own account until they cleared site data.
      if (!!userId && currentUserId === userId) {
        const live = await fetchMe().then((me) => me.id === userId).catch(() => false);
        if (live) {
          setSessionConflict(true);
          return;
        }
      }
      setLoginStep(2);
    } catch (e) {
      // Never strand the user on a network hiccup — let them try the password.
      console.warn('identifier pre-check failed', e);
      setLoginStep(2);
    } finally {
      setCheckingIdentifier(false);
    }
  };
  const handleLogin = async () => {
    if (!password) {
      setPasswordError('Please enter your password');
      return;
    }
    try {
      const identifier = loginId.replace(/^@/, '').trim();
      const user = await signIn({ identifier, password });
      console.log('✅ Logged in as:', user.username);
      if (!user.isOnboarded) {
        setShowOnboarding(true);
        setOnboardingStep(1);
        setShowLoginModal(false);
      } else {
        window.dispatchEvent(new Event('lokips-user-ready'));
        navigateAfterAuth();
      }
    } catch (err) {
      // The backend answers wrong credentials with "invalid credentials" —
      // say it in plain words instead (and never as "session expired").
      const msg = apiErrorMessage(err);
      setPasswordError(/invalid credentials/i.test(msg) ? 'Your password is incorrect. Please try again.' : msg);
    }
  };
  // Signup Handlers
  const handleSignupNext1 = () => {
    if (!fullName.trim()) {
      setEmailError('Name is required');
      return;
    }
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setEmailError(emailCheck.message);
      return;
    }
    if (!dobMonth || !dobDay || !dobYear) {
      setDobError('Date of birth is required');
      return;
    }
    setEmailError('');
    setDobError('');
    setSignupStep(2);
  };
  const handleSignupNext2 = () => {
    if (usernameStatus !== 'available') {
      if (usernameStatus === 'taken') {
        setUsernameError('Username already taken. Try another.');
      } else if (usernameStatus === 'invalid') {
        setUsernameError('Username must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.');
      } else {
        setUsernameError('Please enter a valid username');
      }
      return;
    }
    setSignupStep(3);
  };
  /**
   * Step 3 → 4. This now *starts* the signup: the backend reserves the
   * username/email for 24 h and emails the code, but creates nothing. Only
   * advance to the OTP step if that succeeded — a 409 ("username already
   * taken" / "email already registered") has to land back on the offending
   * step with the server's own wording.
   */
  const handleSignUp = async () => {
    if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }
    if (isCreatingAccount) return;
    setIsCreatingAccount(true);
    setPasswordError('');
    try {
      const pending = await signUp({
        name: fullName,
        username,
        email,
        password,
        type: 'individual',
        inviteCode: new URLSearchParams(location.search).get('invite') ?? undefined,
      });
      setPendingEmail(pending.email || email);
      setSignupStep(4);
    } catch (err) {
      const msg = apiErrorMessage(err);
      // Surface to the closest matching field; otherwise stay on the password step.
      if (/username/i.test(msg)) {
        setUsernameError(msg);
        setSignupStep(2);
      } else if (/email/i.test(msg)) {
        setEmailError(msg);
        setSignupStep(1);
      } else {
        setPasswordError(msg);
        setSignupStep(3);
      }
    } finally {
      setIsCreatingAccount(false);
    }
  };

  /**
   * The OTP was accepted — which is the moment the account actually gets
   * created server-side, so this response carries the very first token + user
   * for it. Throwing here bubbles back into the OTP step's error line.
   */
  const handleEmailVerified = async (result: EmailVerifyConfirmResponse) => {
    if (!result.token || !result.user) {
      throw new Error('Verified, but no session was returned. Please sign in.');
    }
    // Flip into onboarding BEFORE publishing the session, so the redirect
    // effect never sees an authenticated user without `showOnboarding` set.
    setShowOnboarding(true);
    setOnboardingStep(1);
    setShowSignupModal(false);
    const user = establishSession(result.token, result.user);
    console.log('✅ New account created:', user.name, user.username);
  };
  const handleForgotPassword = async () => {
    if (!loginId.trim()) {
      toast({
        title: "Error",
        description: "Enter email or username",
        variant: "destructive"
      });
      return;
    }
    try {
      await requestPasswordReset(loginId.replace(/^@/, '').trim());
      toast({
        title: 'Check your email',
        description: 'If an account exists for that identifier, a reset link has been sent.',
      });
    } catch (err) {
      toast({
        title: 'Could not start password reset',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    }
    setShowForgotPassword(false);
  };
  function handleSocialAuth(type: string) {
    setSocialAuthType(type);
    setShowSocialAuthMessage(true);
  }

  // If onboarding is active - show onboarding UI instead of auth landing page
  if (showOnboarding) {
    const TOPICS = ['AI & ML', 'Web Dev', 'Mobile Dev', 'Blockchain', 'Data Science', 'Design', 'DevOps', 'Security', 'Open Source', 'Startups', 'Gaming', 'Finance', 'Science', 'Education', 'Photography', 'Technology', 'Business', 'News', 'Creative', 'Lifestyle'];
    return <div className="min-h-screen flex items-center justify-center bg-[#FFFFFF] p-4 text-[#0F1419]">
        <div className="bg-[#FFFFFF] border border-[#CFD9DE] rounded-2xl p-8 w-full max-w-[500px] shadow-sm">
          
          {/* STEP 1: Select Topics */}
          {onboardingStep === 1 && <>
              <h2 className="text-2xl font-bold mb-2 text-[#0F1419]">What are you interested in?</h2>
              <p className="text-[#536471] mb-6">Select topics to personalize your feed</p>
              
              <div className="flex flex-wrap gap-2 mb-6">
                {TOPICS.map(topic => <button key={topic} onClick={() => {
              if (selectedTopics.includes(topic)) {
                setSelectedTopics(selectedTopics.filter(t => t !== topic));
              } else {
                setSelectedTopics([...selectedTopics, topic]);
              }
            }} style={{
              padding: '8px 16px',
              borderRadius: 9999,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              border: selectedTopics.includes(topic) ? '1px solid #1D9BF0' : '1px solid #CFD9DE',
              background: selectedTopics.includes(topic) ? '#1D9BF0' : 'transparent',
              color: selectedTopics.includes(topic) ? '#FFFFFF !important' : '#0F1419',
              transition: 'all 0.15s'
            } as React.CSSProperties}>
                    {topic}
                  </button>)}
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#536471]">
                  {selectedTopics.length < 3 ? `Select ${3 - selectedTopics.length} more` : `${selectedTopics.length} selected ✓`}
                </span>
                <button onClick={() => setOnboardingStep(2)} disabled={selectedTopics.length < 3} style={{
              padding: '10px 24px',
              borderRadius: 9999,
              background: selectedTopics.length >= 3 ? '#1D9BF0' : '#8ECDF8',
              color: '#FFFFFF',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              cursor: selectedTopics.length >= 3 ? 'pointer' : 'not-allowed',
              opacity: selectedTopics.length >= 3 ? 1 : 0.6
            }}>
                  Next →
                </button>
              </div>
            </>}
          
          {/* STEP 2: Follow Accounts */}
          {onboardingStep === 2 && <>
              <h2 className="text-2xl font-bold mb-2 text-[#0F1419]">Suggested accounts to follow</h2>
              <p className="text-[#536471] mb-6">Follow at least 3 accounts</p>
              
              <div className="space-y-3 mb-6">
                {suggestedUsers.length === 0 && (
                  <div className="text-sm text-[#536471] py-4 text-center">
                    Loading suggestions…
                  </div>
                )}
                {suggestedUsers.map((user) => <div key={user.id} className="flex items-center justify-between p-3 border border-[#CFD9DE] rounded-lg">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-12 h-12 rounded-full bg-[#1D9BF0] flex items-center justify-center text-white font-semibold flex-shrink-0" style={{
                    borderRadius: '50%',
                    minWidth: '48px',
                    minHeight: '48px',
                    maxWidth: '48px',
                    maxHeight: '48px'
                  }}>
                          {user.name?.charAt(0) || 'U'}
                        </div>
                        <div className="text-left">
                          <div className="font-semibold text-[#0F1419]">{user.name}</div>
                          <div className="text-sm text-[#536471]">@{user.username}</div>
                          {user.bio && <div className="text-sm text-[#536471]">{user.bio}</div>}
                        </div>
                      </div>
                      <button onClick={() => {
                  if (followedUsers.includes(user.id)) {
                    setFollowedUsers(followedUsers.filter(id => id !== user.id));
                  } else {
                    setFollowedUsers([...followedUsers, user.id]);
                  }
                }} style={{
                  padding: '6px 16px',
                  borderRadius: 9999,
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: followedUsers.includes(user.id) ? '1px solid #CFD9DE' : 'none',
                  background: followedUsers.includes(user.id) ? 'transparent' : '#1D9BF0',
                  color: followedUsers.includes(user.id) ? '#0F1419' : '#FFFFFF',
                  minWidth: 90
                }}>
                        {followedUsers.includes(user.id) ? 'Following' : 'Follow'}
                      </button>
                    </div>)}
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#536471]">
                  {followedUsers.length < 3 ? `Follow ${3 - followedUsers.length} more` : `${followedUsers.length} followed ✓`}
                </span>
                <button onClick={async () => {
              try {
                await completeOnboarding({
                  interests: selectedTopics,
                  follow: followedUsers,
                });
                console.log('✅ Onboarding completed');
                window.dispatchEvent(new Event('lokips-user-ready'));
                navigateAfterAuth();
              } catch (err) {
                toast({
                  title: 'Could not finish onboarding',
                  description: apiErrorMessage(err),
                  variant: 'destructive',
                });
              }
            }} disabled={followedUsers.length < 3} style={{
              padding: '10px 24px',
              borderRadius: 9999,
              background: followedUsers.length >= 3 ? '#1D9BF0' : '#8ECDF8',
              color: '#FFFFFF',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              cursor: followedUsers.length >= 3 ? 'pointer' : 'not-allowed',
              opacity: followedUsers.length >= 3 ? 1 : 0.6
            }}>
                  Finish →
                </button>
              </div>
            </>}
          
        </div>
      </div>;
  }
  return <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#0F1419] items-center justify-center p-4 relative">
      {/* The homepage SEO lives on the public feed (Social.tsx) — that is
          what lokips.com/ renders, signed in or not. */}
      <SEO
        title="Sign up or log in"
        description="Join Lokips, a microblogging and AI platform: post, watch clips, connect and discuss what's happening around us, and explore AI tools on Web Network."
        keywords="lokips, sign up, log in, social network, creators"
      />
      {/* Company Account Button - Top Right */}
      <button 
        onClick={() => navigate('/create-company')}
        className="absolute top-4 right-4 flex items-center gap-2 px-4 py-2 rounded-full border border-[#CFD9DE] hover:bg-[#EFF3F4] transition-colors text-sm sm:text-base font-medium"
      >
        <span className="hidden sm:inline">Company Account</span>
        <span className="sm:hidden">Company</span>
      </button>

      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-[400px] text-center">
        
        {/* Lokips Logo */}
        <div style={{ width: 72, height: 72, borderRadius: '50%', overflow: 'hidden', marginBottom: 8, flexShrink: 0 }}>
          <img src="/lokips-logo.jpg" alt="Lokips" style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.2)', transformOrigin: 'center', display: 'block' }} />
        </div>
        
        {/* Company Name — the page's h1 (the brand is what people search for);
            the tags below changed level only, the classes keep the look. */}
        <h1 className="text-xl font-semibold mb-8 text-[#0F1419]">Lokips</h1>

        {/* Tagline */}
        <h2 className="text-4xl sm:text-5xl font-extrabold leading-tight mb-4 tracking-tight text-[#0F1419]">It Starts Here</h2>

        {/* Subtitle */}
        <p className="text-2xl font-bold mb-8 text-[#0F1419]">Join Now.</p>
        
        <div className="w-full flex flex-col items-center">
          {/* Google Sign Up */}
          <button onClick={() => handleSocialAuth('google')} style={{
          width: '100%',
          maxWidth: 300,
          padding: '12px 0',
          borderRadius: 9999,
          background: '#FFFFFF',
          color: '#0F1419',
          fontSize: 15,
          fontWeight: 500,
          border: '1px solid #CFD9DE',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          marginBottom: 12
        }}>
            <svg viewBox="0 0 48 48" width="20" height="20"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
            Sign up with Google
          </button>
          
          {/* Apple Sign Up */}
          <button onClick={() => handleSocialAuth('apple')} style={{
          width: '100%',
          maxWidth: 300,
          padding: '12px 0',
          borderRadius: 9999,
          background: '#FFFFFF',
          color: '#0F1419',
          fontSize: 15,
          fontWeight: 500,
          border: '1px solid #CFD9DE',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          marginBottom: 16
        }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.62-1.496 3.6-2.947 1.13-1.653 1.595-3.257 1.615-3.34-.033-.013-3.136-1.203-3.16-4.82-.026-3.03 2.482-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" /></svg>
            Sign up with Apple
          </button>
          
          {/* Divider */}
          <div className="flex items-center gap-2 w-full max-w-[300px] mb-4">
            <div className="flex-1 h-px bg-[#CFD9DE]"></div>
            <span className="text-[#536471] text-sm">or</span>
            <div className="flex-1 h-px bg-[#CFD9DE]"></div>
          </div>
          
          {/* Create Account */}
          <button onClick={() => setShowSignupModal(true)} style={{
          width: '100%',
          maxWidth: 300,
          padding: '12px 0',
          borderRadius: 9999,
          background: '#1D9BF0',
          color: '#FFFFFF',
          fontSize: 15,
          fontWeight: 700,
          border: 'none',
          cursor: 'pointer',
          marginBottom: 8
        }}>
            {t('auth.create_account', 'Create account')}
          </button>
          
          {/* Terms */}
          <p className="text-[11px] text-[#536471] leading-tight mb-12 max-w-[300px]">
            By signing up, you agree to the Terms of Service and Privacy Policy, including Cookie Use.
          </p>
          
          {/* Already have account */}
          <h3 className="text-[17px] font-bold mb-4 text-[#0F1419]">{t('auth.already_have_account', 'Already have an account?')}</h3>
          
          <button onClick={() => setShowLoginModal(true)} style={{
          width: '100%',
          maxWidth: 300,
          padding: '12px 0',
          borderRadius: 9999,
          background: 'transparent',
          color: '#1D9BF0',
          fontSize: 15,
          fontWeight: 700,
          border: '1px solid #CFD9DE',
          cursor: 'pointer',
          marginBottom: 40
        }}>
            {t('auth.login', 'Sign in')}
          </button>
        </div>
      </div>
      
      {/* Footer */}
      {/* Real <a href> links (crawlers don't follow onClick), and one line
          saying what Lokips is — the only product text on this page. */}
      <footer className="w-full p-4 text-[13px] text-[#536471] mt-auto text-center">
        <p className="mb-2">Lokips is a microblogging and AI platform: post, watch clips, connect and discuss, with Web Network, an AI tools marketplace.</p>
        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2">
          <a className="hover:underline" href="https://about.lokips.com/" target="_blank" rel="noopener">About</a>
          <a className="hover:underline" href="https://about.lokips.com/terms" target="_blank" rel="noopener">Terms of Service</a>
          <a className="hover:underline" href="https://about.lokips.com/privacy" target="_blank" rel="noopener">Privacy Policy</a>
          <a className="hover:underline" href="https://apps.apple.com/in/app/lokips/id6795841896" target="_blank" rel="noopener">App Store</a>
          <a className="hover:underline" href="https://play.google.com/store/apps/details?id=com.lokips.app" target="_blank" rel="noopener">Google Play</a>
          <span>© 2026 Lokips</span>
        </nav>
      </footer>
      {/* SIGN IN MODAL */}
      {showLoginModal && <Modal onClose={handleCloseModal}>
          <div className="max-w-[300px] mx-auto w-full flex flex-col h-full">
            <h2 className="text-3xl font-bold mb-8 text-[#0F1419]">Sign in to Lokips</h2>
            
            {loginStep === 1 && <>
                <button onClick={() => handleSocialAuth('google')} style={{
            width: '100%',
            padding: '10px 0',
            borderRadius: 9999,
            background: '#FFFFFF',
            color: '#0F1419',
            fontSize: 15,
            fontWeight: 500,
            border: '1px solid #CFD9DE',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            marginBottom: 12
          }}>
                  <svg viewBox="0 0 48 48" width="20" height="20"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
                  Sign in with Google
                </button>
                
                <button onClick={() => handleSocialAuth('apple')} style={{
            width: '100%',
            padding: '10px 0',
            borderRadius: 9999,
            background: '#FFFFFF',
            color: '#0F1419',
            fontSize: 15,
            fontWeight: 500,
            border: '1px solid #CFD9DE',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            marginBottom: 16
          }}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.62-1.496 3.6-2.947 1.13-1.653 1.595-3.257 1.615-3.34-.033-.013-3.136-1.203-3.16-4.82-.026-3.03 2.482-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" /></svg>
                  Sign in with Apple
                </button>
                
                <div className="flex items-center gap-2 mb-4">
                  <div className="flex-1 h-px bg-[#CFD9DE]"></div>
                  <span className="text-[#536471] text-sm">or</span>
                  <div className="flex-1 h-px bg-[#CFD9DE]"></div>
                </div>
                
                <FloatingInput label="Email, or username" value={loginId} onChange={(e: any) => setLoginId(e.target.value)} error={loginError} />

                {sessionConflict && <div style={{ marginBottom: 16, padding: 12, borderRadius: 12, background: '#F7F9FA', border: '1px solid #CFD9DE' }}>
                  <p style={{ fontSize: 14, color: '#0F1419', margin: '0 0 10px' }}>This account is already signed in on this device.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => { setSessionConflict(false); navigateAfterAuth(); }} style={{ padding: '8px 14px', borderRadius: 9999, background: '#1D9BF0', color: '#FFFFFF', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
                      Continue this session
                    </button>
                    <button onClick={() => { setSessionConflict(false); setLoginStep(2); }} style={{ padding: '8px 14px', borderRadius: 9999, background: 'transparent', color: '#1D9BF0', fontSize: 14, fontWeight: 700, border: '1px solid #1D9BF0', cursor: 'pointer' }}>
                      Sign in again
                    </button>
                  </div>
                </div>}
                
                <button onClick={handleLoginNext} disabled={checkingIdentifier} style={{
            width: '100%',
            padding: '14px 0',
            borderRadius: 9999,
            background: '#1D9BF0',
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            border: 'none',
            cursor: checkingIdentifier ? 'default' : 'pointer',
            opacity: checkingIdentifier ? 0.7 : 1,
            marginBottom: 24
          }}>
                  {checkingIdentifier ? 'Checking…' : t('common.next', 'Next')}
                </button>
                
                <button onClick={() => {
            setShowLoginModal(false);
            setShowForgotPassword(true);
          }} style={{
            width: '100%',
            padding: '10px 0',
            borderRadius: 9999,
            background: 'transparent',
            color: '#1D9BF0',
            fontSize: 15,
            fontWeight: 700,
            border: '1px solid #1D9BF0',
            cursor: 'pointer',
            marginBottom: 24
          }}>
                  {t('auth.forgot_password', 'Forgot password?')}
                </button>
                
                <p className="text-[15px] text-[#536471] mt-auto">
                  {t('auth.dont_have_account', "Don't have an account?")} <span onClick={() => {
              setShowLoginModal(false);
              setShowSignupModal(true);
            }} className="text-[#1D9BF0] cursor-pointer hover:underline">{t('auth.signup', 'Sign up')}</span>
                </p>
              </>}

            {loginStep === 2 && <>
                <FloatingInput label="Password" type={showPassword ? "text" : "password"} value={password} onChange={(e: any) => setPassword(e.target.value)} error={passwordError} rightElement={<button type="button" onClick={() => setShowPassword(!showPassword)} className="text-[#536471] hover:text-[#0F1419]">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>} />
                
                <button onClick={handleLogin} style={{
            width: '100%',
            padding: '14px 0',
            borderRadius: 9999,
            background: '#1D9BF0',
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            border: 'none',
            cursor: 'pointer',
            marginBottom: 24
          }}>
                  {t('auth.login', 'Log in')}
                </button>
                
                <p className="text-[15px] text-[#536471] mt-auto">
                  {t('auth.dont_have_account', "Don't have an account?")} <span onClick={() => {
              setShowLoginModal(false);
              setShowSignupModal(true);
            }} className="text-[#1D9BF0] cursor-pointer hover:underline">{t('auth.signup', 'Sign up')}</span>
                </p>
              </>}
          </div>
        </Modal>}
      {/* SIGN UP MODAL */}
      {showSignupModal && <Modal onClose={handleCloseModal} onBack={() => setSignupStep(signupStep - 1)} showBack={signupStep > 1}>
          <div className="max-w-[400px] mx-auto w-full flex flex-col h-full">
            {signupStep === 1 && <>
                <h2 className="text-3xl font-bold mb-8 text-[#0F1419]">{t('auth.create_account', 'Create your account')}</h2>
                
                <FloatingInput label="Name" value={fullName} onChange={(e: any) => setFullName(e.target.value)} maxLength={50} rightElement={<span className="text-xs text-[#536471]">{fullName.length}/50</span>} />
                
                <FloatingInput label="Email" type="email" value={email} onChange={(e: any) => setEmail(e.target.value)} error={emailError} />
                
                <div className="mt-4 mb-8">
                  <h3 className="font-bold mb-1 text-[#0F1419]">Date of birth</h3>
                  <p className="text-sm text-[#536471] mb-4">This will not be shown publicly. Confirm your own age, even if this account is for a business, a pet, or something else.</p>
                  
                  <div className="flex gap-4">
                    <div className="relative flex-[2]">
                      <select value={dobMonth} onChange={e => setDobMonth(e.target.value)} className={`w-full bg-transparent border rounded pt-6 pb-2 px-3 text-[#0F1419] focus:border-[#1D9BF0] outline-none appearance-none ${dobError ? 'border-red-500' : 'border-[#CFD9DE]'}`}>
                        <option value="" disabled hidden></option>
                        {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map(m => <option key={m} value={m} className="bg-white">{m}</option>)}
                      </select>
                      <label className={`absolute left-3 transition-all duration-200 pointer-events-none ${dobMonth ? 'top-1.5 text-xs text-[#536471]' : 'top-4 text-base text-[#536471]'}`}>Month</label>
                    </div>
                    <div className="relative flex-1">
                      <select value={dobDay} onChange={e => setDobDay(e.target.value)} className={`w-full bg-transparent border rounded pt-6 pb-2 px-3 text-[#0F1419] focus:border-[#1D9BF0] outline-none appearance-none ${dobError ? 'border-red-500' : 'border-[#CFD9DE]'}`}>
                        <option value="" disabled hidden></option>
                        {Array.from({
                    length: 31
                  }, (_, i) => i + 1).map(d => <option key={d} value={d} className="bg-white">{d}</option>)}
                      </select>
                      <label className={`absolute left-3 transition-all duration-200 pointer-events-none ${dobDay ? 'top-1.5 text-xs text-[#536471]' : 'top-4 text-base text-[#536471]'}`}>Day</label>
                    </div>
                    <div className="relative flex-1">
                      <select value={dobYear} onChange={e => setDobYear(e.target.value)} className={`w-full bg-transparent border rounded pt-6 pb-2 px-3 text-[#0F1419] focus:border-[#1D9BF0] outline-none appearance-none ${dobError ? 'border-red-500' : 'border-[#CFD9DE]'}`}>
                        <option value="" disabled hidden></option>
                        {Array.from({
                    length: 100
                  }, (_, i) => new Date().getFullYear() - i).map(y => <option key={y} value={y} className="bg-white">{y}</option>)}
                      </select>
                      <label className={`absolute left-3 transition-all duration-200 pointer-events-none ${dobYear ? 'top-1.5 text-xs text-[#536471]' : 'top-4 text-base text-[#536471]'}`}>Year</label>
                    </div>
                  </div>
                  {dobError && <p className="text-red-500 text-sm mt-2">{dobError}</p>}
                </div>
                
                <div className="mt-auto pt-4">
                  <button onClick={handleSignupNext1} style={{
              width: '100%',
              padding: '14px 0',
              borderRadius: 9999,
              background: '#1D9BF0',
              color: '#FFFFFF',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              cursor: 'pointer'
            }}>
                    Next
                  </button>
                </div>
              </>}

            {signupStep === 2 && <>
                <h2 className="text-3xl font-bold mb-8 text-[#0F1419]">Choose your username</h2>
                
                <FloatingInput label="@ username" value={username} onChange={(e: any) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} error={usernameError} />
                
                {/* Username availability status */}
                {usernameStatus === 'checking' && <div style={{
            color: '#536471',
            fontSize: 13,
            marginTop: -16,
            marginBottom: 16
          }}>
                    Checking availability...
                  </div>}
                {usernameStatus === 'available' && <div style={{
            color: '#00BA7C',
            fontSize: 13,
            marginTop: -16,
            marginBottom: 16
          }}>
                    ✓ @{username} is available
                  </div>}
                {usernameStatus === 'taken' && <div style={{
            color: '#F4212E',
            fontSize: 13,
            marginTop: -16,
            marginBottom: 16
          }}>
                    ✗ @{username} is already taken. Try another.
                  </div>}
                {usernameStatus === 'invalid' && <div style={{
            color: '#F4212E',
            fontSize: 13,
            marginTop: -16,
            marginBottom: 16
          }}>
                    Username must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.
                  </div>}
                
                <div className="mt-auto pt-4">
                  <button onClick={handleSignupNext2} disabled={usernameStatus !== 'available'} style={{
              width: '100%',
              padding: '14px 0',
              borderRadius: 9999,
              background: usernameStatus === 'available' ? '#1D9BF0' : '#EFF3F4',
              color: usernameStatus === 'available' ? '#FFFFFF' : '#536471',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              cursor: usernameStatus === 'available' ? 'pointer' : 'not-allowed'
            }}>
                    Next
                  </button>
                </div>
              </>}

            {signupStep === 3 && <>
                <h2 className="text-3xl font-bold mb-2 text-[#0F1419]">You'll need a password</h2>
                <p className="text-[#536471] mb-8">Make sure it's 8 characters or more.</p>
                
                <FloatingInput label="Password" type={showPassword ? "text" : "password"} value={password} onChange={(e: any) => setPassword(e.target.value)} error={passwordError} rightElement={<button type="button" onClick={() => setShowPassword(!showPassword)} className="text-[#536471] hover:text-[#0F1419]">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>} />
                
                <div className="mt-auto pt-4">
                  <button onClick={handleSignUp} disabled={isCreatingAccount} style={{
              width: '100%',
              padding: '14px 0',
              borderRadius: 9999,
              background: '#1D9BF0',
              color: '#FFFFFF',
              fontSize: 15,
              fontWeight: 700,
              border: 'none',
              cursor: isCreatingAccount ? 'not-allowed' : 'pointer',
              opacity: isCreatingAccount ? 0.6 : 1
            }}>
                    {isCreatingAccount ? 'Sending code…' : 'Create account'}
                  </button>
                </div>
              </>}

            {signupStep === 4 && (
              <EmailVerificationStep
                email={pendingEmail || email}
                onVerified={handleEmailVerified}
                onBack={() => setSignupStep(3)}
                onUsernameTaken={(message) => {
                  setUsernameError(message);
                  setUsernameStatus('taken');
                  setSignupStep(2);
                }}
              />
            )}
          </div>
        </Modal>}

      {/* FORGOT PASSWORD MODAL */}
      {showForgotPassword && <Modal onClose={() => setShowForgotPassword(false)}>
          <div className="max-w-[400px] mx-auto w-full flex flex-col h-full">
            <ForgotPasswordFlow
              onBack={() => setShowForgotPassword(false)}
              onSuccess={() => {
                setShowForgotPassword(false);
                setShowLoginModal(true);
              }}
            />
          </div>
        </Modal>}

      {/* SOCIAL AUTH MESSAGE MODAL */}
      {showSocialAuthMessage && <Modal onClose={() => setShowSocialAuthMessage(false)}>
          <div className="max-w-[400px] mx-auto w-full flex flex-col h-full items-center text-center pt-8">
            <div className="w-16 h-16 bg-[#FFFFFF] border border-[#CFD9DE] rounded-full flex items-center justify-center mb-6 shadow-sm">
              {socialAuthType === 'google' ? <svg viewBox="0 0 48 48" width="32" height="32"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg> : <svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.62-1.496 3.6-2.947 1.13-1.653 1.595-3.257 1.615-3.34-.033-.013-3.136-1.203-3.16-4.82-.026-3.03 2.482-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" /></svg>}
            </div>
            
            <h2 className="text-2xl font-bold mb-4 text-[#0F1419]">
              {socialAuthType === 'google' ? 'Google' : 'Apple'} Sign-In
            </h2>
            
            <p className="text-[#536471] mb-8 leading-relaxed">
              {socialAuthType === 'google' ? 'Google' : 'Apple'} authentication will be available soon. For now, please create an account using email and password.
            </p>
            
            <div className="w-full flex flex-col gap-3 mt-auto">
              <button onClick={() => {
            setShowSocialAuthMessage(false);
            setShowSignupModal(true);
          }} style={{
            width: '100%',
            padding: '14px 0',
            borderRadius: 9999,
            background: '#1D9BF0',
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            border: 'none',
            cursor: 'pointer'
          }}>
                Create account
              </button>
              
              <button onClick={() => setShowSocialAuthMessage(false)} style={{
            width: '100%',
            padding: '14px 0',
            borderRadius: 9999,
            background: 'transparent',
            color: '#0F1419',
            fontSize: 15,
            fontWeight: 700,
            border: '1px solid #CFD9DE',
            cursor: 'pointer'
          }}>
                Close
              </button>
            </div>
          </div>
        </Modal>}
    </div>;
}