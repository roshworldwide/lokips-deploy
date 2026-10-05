import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Globe, MapPin, Mail, Phone, ArrowLeft, CheckCircle, X, Image as ImageIcon, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { COUNTRIES } from '@/data/countries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { motion, AnimatePresence } from 'framer-motion';
import { CustomToast } from '@/components/CustomToast';
import { useAuth, establishSession } from '@/hooks/useAuth';
import { createCompany } from '@/lib/api/companies';
import { uploadFile } from '@/lib/api/users';
import {
  requestEmailVerification,
  confirmEmailVerification,
  checkUsernameAvailable,
  USERNAME_PATTERN,
} from '@/lib/api/auth';
import { apiErrorMessage } from '@/lib/apiClient';

const USERNAME_RULE = 'Company User ID must be 3-20 characters: lowercase letters, numbers and underscores, starting with a letter.';

/** "www.example.com" → "https://www.example.com" (backend validates with z.url()). */
function normalizeWebsite(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export default function CreateCompany() {
  const navigate = useNavigate();
  const { signUp, isAuthenticated, updateProfile } = useAuth();
  const [step, setStep] = useState(1);
  const [showSuccess, setShowSuccess] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: 'info' as 'success' | 'error' | 'info' });
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  // Keep the raw File objects so we can upload them (POST /uploads) once the
  // session exists — PATCH /users/me caps avatar/banner URLs at 2048 chars, so
  // base64 data URLs can never persist on the user profile.
  const logoFileRef = useRef<File | null>(null);
  const bannerFileRef = useRef<File | null>(null);
  // Set once the OTP has been confirmed and the session established, so a retry
  // after a failed createCompany doesn't re-confirm the (now consumed) code.
  const sessionReadyRef = useRef(false);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ show: true, message, type });
  };

  // Company User ID availability (P-l), checked as it's typed — the same exact
  // check as the individual signup. A pending signup holds no name (A1), so
  // the server can still say at the code step that someone verified it first;
  // that answer (`usernameError`) brings the wizard back to step 1.
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error'>('idle');
  const [usernameError, setUsernameError] = useState('');
  const [usernameCheck, setUsernameCheck] = useState(0);
  
  
  const [formData, setFormData] = useState({
    // Step 1: Basic Info + Branding
    companyName: '',
    username: '', // Company User ID
    industry: '',
    companySize: '',
    logo: '',
    banner: '',
    
    // Step 2: Contact & Location
    website: '',
    email: '',
    phoneCode: '+91', // Default to India
    phone: '',
    country: 'India', // Default to India
    city: '',
    address: '',
    
    // Step 3: Description
    description: '',
    tagline: '',
    
    // Step 4: Account Credentials
    adminEmail: '',
    password: '',
    confirmPassword: ''
  });

  const industries = [
    'Technology',
    'Finance',
    'Healthcare',
    'Education',
    'Manufacturing',
    'Retail',
    'Real Estate',
    'Consulting',
    'Marketing & Advertising',
    'Media & Entertainment',
    'Transportation',
    'Energy',
    'Agriculture',
    'Construction',
    'Hospitality',
    'Other'
  ];

  const companySizes = [
    '1-10 employees',
    '11-50 employees',
    '51-200 employees',
    '201-500 employees',
    '501-1000 employees',
    '1001-5000 employees',
    '5001-10000 employees',
    '10000+ employees'
  ];

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    setUsernameError('');
    const name = formData.username;
    if (!name || name.length < 3) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(name)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const r = await checkUsernameAvailable(name);
        if (!cancelled) setUsernameStatus(r.available ? 'available' : r.reason === 'invalid' ? 'invalid' : 'taken');
      } catch {
        // Couldn't check — never claim "available".
        if (!cancelled) setUsernameStatus('error');
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.username, usernameCheck]);

  // Browser / phone back inside the wizard = one step back with everything
  // kept (A2) — on the code step that's step 4. The steps are state, not URLs,
  // so back used to leave /create-company and drop every field. Past step 1 we
  // keep ONE extra same-URL history entry; back consumes it, we step back and
  // re-arm it while still past step 1. The same guard as pages/Auth.tsx.
  const stepBackGuard = useRef(false);
  useEffect(() => {
    const wanted = step > 1;
    if (wanted && !stepBackGuard.current) {
      // Spread the router's own state (key/idx) so React Router reads the
      // guard as the page it already shows.
      window.history.pushState({ ...window.history.state, lokipsCompanyStep: true }, '');
      stepBackGuard.current = true;
    } else if (!wanted && stepBackGuard.current) {
      stepBackGuard.current = false;
      window.history.back();
    }
  }, [step]);
  useEffect(() => {
    const onPop = () => {
      if (!stepBackGuard.current) return;
      stepBackGuard.current = false;
      setStep((s) => Math.max(1, s - 1));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Those entries share one URL, so the browser's scroll restoration on them
  // only ever restores ANOTHER step's offset: the guard's own back() — on the
  // way to step 1 after a username refusal — put the page back where it was
  // when step 2 was pushed, burying the field just scrolled into view. The
  // wizard leaves the page where it is instead.
  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    const was = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = was;
    };
  }, []);

  /** Back to the Company User ID with the server's reason under it; every other field kept. */
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const [showUsernameField, setShowUsernameField] = useState(0);
  const backToUsername = (message: string) => {
    setStep(1);
    setVerificationCode('');
    setVerificationError('');
    setUsernameStatus('taken');
    setUsernameError(message);
    setShowUsernameField((n) => n + 1);
  };
  // …and put that field in front of the user: the press that got the refusal
  // was at the bottom of a later step, so step 1 used to open scrolled to its
  // own bottom on a phone, the field and the reason out of sight.
  useEffect(() => {
    if (!showUsernameField) return;
    const el = usernameInputRef.current;
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [showUsernameField]);

  const handleLogoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      logoFileRef.current = file;
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setLogoPreview(result);
        setFormData(prev => ({ ...prev, logo: result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      bannerFileRef.current = file;
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setBannerPreview(result);
        setFormData(prev => ({ ...prev, banner: result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const isBusinessEmail = (email: string): boolean => {
    // Check if email is business email (not free email providers)
    const freeEmailProviders = [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
      'aol.com', 'icloud.com', 'mail.com', 'protonmail.com',
      'zoho.com', 'yandex.com', 'gmx.com'
    ];
    
    const domain = email.split('@')[1]?.toLowerCase();
    return domain && !freeEmailProviders.includes(domain);
  };

  const handleNext = () => {
    // Basic validation for each step
    if (step === 1) {
      if (!formData.companyName || !formData.username || !formData.industry || !formData.companySize) {
        showToast('Please fill in all required fields', 'error');
        return;
      }
      // The server's rule (3-20, starts with a letter) — the old client rule
      // let through IDs the signup then rejected at step 4.
      if (!USERNAME_PATTERN.test(formData.username) || usernameStatus === 'invalid') {
        showToast(USERNAME_RULE, 'error');
        return;
      }
      if (usernameStatus === 'taken') {
        showToast(usernameError || `@${formData.username} is already taken. Try another.`, 'error');
        return;
      }
      if (usernameStatus === 'checking') {
        showToast('Still checking that Company User ID…', 'info');
        return;
      }
    } else if (step === 2) {
      if (!formData.email || !formData.country || !formData.city) {
        showToast('Please fill in all required fields', 'error');
        return;
      }
    } else if (step === 3) {
      if (!formData.description) {
        showToast('Please provide a company description', 'error');
        return;
      }
    }
    setStep(step + 1);
  };

  const handleBack = () => {
    setStep(step - 1);
  };

  // Step 4 → 5: validate credentials, start the signup (which reserves the
  // account and sends the code) and move to email verification.
  const handleSendVerification = async () => {
    if (!formData.adminEmail || !formData.password || !formData.confirmPassword) {
      showToast('Please fill in all required fields', 'error');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.adminEmail)) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    const freeEmailProviders = [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com',
      'aol.com', 'icloud.com', 'mail.com', 'protonmail.com',
      'zoho.com', 'yandex.com', 'gmx.com'
    ];
    const emailDomain = formData.adminEmail.split('@')[1]?.toLowerCase();
    if (emailDomain && freeEmailProviders.includes(emailDomain)) {
      showToast('❌ Invalid Email\n\nPlease use a business email address. Personal email providers (Gmail, Yahoo, Outlook, etc.) are not allowed for company accounts.', 'error');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      showToast('Passwords do not match. Please make sure both passwords are identical.', 'error');
      return;
    }
    if (formData.password.length < 8) {
      showToast('Password must be at least 8 characters long', 'error');
      return;
    }
    if (isSendingCode) return;
    // Already verified + signed in (retry after a later-step failure): no new
    // code is needed — go straight back to the final step.
    if (sessionReadyRef.current) {
      setStep(5);
      return;
    }
    setVerificationError('');
    setVerificationCode('');
    const adminEmail = formData.adminEmail || formData.email;
    setIsSendingCode(true);
    try {
      if (isAuthenticated) {
        // Already signed in — this is just an address (re)verification.
        await requestEmailVerification(adminEmail);
      } else {
        // POST /auth/signup only RESERVES the company account (24 h) and emails
        // the code; the row is created by email-verify/confirm below. A 409
        // ("username already taken") therefore has to keep us on step 4.
        await signUp({
          name: formData.companyName,
          username: formData.username.toLowerCase(),
          email: adminEmail,
          password: formData.password,
          type: 'company',
        });
      }
      setStep(5);
      showToast(`✉️ Verification code sent to ${adminEmail}`, 'success');
    } catch (err) {
      const msg = apiErrorMessage(err) || 'Could not send verification code';
      // "username already taken" / "invalid username" belong to step 1's field.
      if (/username/i.test(msg)) backToUsername(msg);
      else showToast(msg, 'error');
    } finally {
      setIsSendingCode(false);
    }
  };

  // Real resend — the previous UI only showed a "resent" toast without calling
  // the API, so users who clicked it kept typing a code that would never come.
  const handleResendCode = async () => {
    if (isSendingCode) return;
    const adminEmail = formData.adminEmail || formData.email;
    setIsSendingCode(true);
    try {
      await requestEmailVerification(adminEmail);
      // The new code invalidates the previous one — clear the input so the
      // user doesn't submit the stale code.
      setVerificationCode('');
      setVerificationError('');
      showToast(`✉️ Code resent to ${adminEmail}`, 'success');
    } catch (err) {
      showToast(apiErrorMessage(err) || 'Could not resend the code', 'error');
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleSubmit = async () => {
    if (!verificationCode.trim()) {
      setVerificationError('Please enter the verification code.');
      return;
    }
    setIsVerifying(true);
    setSubmitError(null);
    setVerificationError('');
    const adminEmail = formData.adminEmail || formData.email;

    try {
      // Confirming the code is what CREATES the reserved account and issues its
      // first token — so a wrong/expired code leaves nothing behind. Confirm
      // exactly ONCE: on a retry after a later step failed, the code is already
      // consumed, so re-confirming would wrongly report "incorrect code".
      if (!sessionReadyRef.current) {
        let confirmed;
        try {
          confirmed = await confirmEmailVerification(adminEmail, verificationCode.trim());
        } catch (err) {
          const msg = apiErrorMessage(err) || 'Incorrect verification code. Please try again.';
          setIsVerifying(false);
          // Someone verified with this Company User ID first (a pending signup
          // never holds it, A1): back to step 1 to choose another, with every
          // other field kept. "Continue to Verification" then re-posts the
          // signup (replacing the pending one) and sends a new code.
          if ((err as { status?: number })?.status === 409 && /username/i.test(msg)) {
            backToUsername(msg);
            return;
          }
          setVerificationError(msg);
          return;
        }
        // Publish the brand-new session so the calls below are authed. This
        // page is exempt from AuthGuard's redirect and nothing here navigates
        // until the awaits below finish, so the wizard stays mounted.
        if (confirmed.token && confirmed.user) {
          establishSession(confirmed.token, confirmed.user);
        }
        sessionReadyRef.current = true;
      }

      // Upload logo/banner to get real (short) URLs. Best-effort: on failure we
      // fall back to the data URLs for the company record and skip the user
      // avatar/banner (PATCH /users/me rejects URLs over 2048 chars).
      let logoUrl: string | null = null;
      let bannerUrl: string | null = null;
      try {
        if (logoFileRef.current) logoUrl = await uploadFile(logoFileRef.current);
        if (bannerFileRef.current) bannerUrl = await uploadFile(bannerFileRef.current);
      } catch {
        /* keep data-URL fallback below */
      }

      const website = normalizeWebsite(formData.website);

      // Create the company profile
      await createCompany({
        name: formData.companyName,
        industry: formData.industry || undefined,
        size: formData.companySize || undefined,
        website: website ?? null,
        country: formData.country || undefined,
        city: formData.city || undefined,
        address: formData.address || undefined,
        contactEmail: formData.email || undefined,
        description: formData.description || undefined,
        tagline: formData.tagline || undefined,
        avatar: logoUrl ?? (formData.logo || null),
        banner: bannerUrl ?? (formData.banner || null),
      });

      // Mirror the wizard's details onto the USER record too — Edit Profile
      // (company branch) reads description/industry/companySize/phone/country/
      // city/website/tagline from the user, not from the company entity, so
      // without this everything the wizard collected "vanished" afterwards.
      // Non-fatal: the account + company already exist, so a hiccup here must
      // not wedge the flow — surface it and let Edit Profile be the fallback.
      try {
        const profileSync: Record<string, unknown> = {
          description: formData.description || undefined,
          tagline: formData.tagline || undefined,
          industry: formData.industry || undefined,
          companySize: formData.companySize || undefined,
          country: formData.country || undefined,
          city: formData.city || undefined,
          address: formData.address || undefined,
        };
        if (website) profileSync.website = website;
        if (formData.phone) profileSync.phone = `${formData.phoneCode} ${formData.phone}`;
        if (logoUrl) profileSync.avatar = logoUrl;
        if (bannerUrl) profileSync.banner = bannerUrl;
        await updateProfile(profileSync as Parameters<typeof updateProfile>[0]);
      } catch (syncErr) {
        console.warn('[CreateCompany] company created but profile sync failed:', syncErr);
        showToast('Account created, but some details could not be saved to your profile. You can add them in Edit Profile.', 'error');
      }

      setShowSuccess(true);
      // `replace` overwrites the step guard's history entry.
      setTimeout(() => navigate('/', { replace: true }), 2000);
    } catch (err) {
      // NOT an OTP problem — the email is already verified by this point
      // (sessionReadyRef). Attribute the failure to company creation and make
      // clear the retry won't need a new code (handleSubmit skips re-confirm).
      setSubmitError(
        `Your email is verified, but we couldn't finish creating the company page: ${apiErrorMessage(err)} ` +
          'Tap "Verify & Create Account" to retry — no new code is needed.',
      );
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Success Screen */}
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="bg-background rounded-2xl p-8 max-w-md mx-4 shadow-2xl border border-border relative"
            >
              <button
                onClick={() => {
                  setShowSuccess(false);
                  navigate('/');
                  window.location.reload();
                }}
                className="absolute top-4 right-4 p-2 hover:bg-accent rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="text-center">
                <div className="w-20 h-20 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CheckCircle className="w-10 h-10 text-green-500" />
                </div>
                <h2 className="text-2xl font-bold mb-2">Company Account Created!</h2>
                <p className="text-muted-foreground mb-4">
                  Your company page has been successfully created.
                </p>
                <p className="text-sm text-muted-foreground">
                  Logging in...
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Toast Notification */}
      <CustomToast
        show={toast.show}
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ ...toast, show: false })}
        duration={4000}
      />

      {/* Main Content - Full Page */}
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        {/* Top Navigation Bar */}
        <div className="flex justify-between items-center mb-4">
          {/* Back: one step back inside the wizard, everything kept (A2) —
              on the code step it used to leave sign-up and drop every field.
              Only step 1 goes back to /auth. */}
          <button
            onClick={() => (step > 1 ? handleBack() : navigate('/auth'))}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          
          {/* Already have account link */}
          <p className="text-sm text-muted-foreground">
            Already have an account?{' '}
            <button
              onClick={() => navigate('/auth?action=login')}
              className="text-primary font-semibold hover:underline"
            >
              Login
            </button>
          </p>
        </div>

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-4 mb-4">
            {step > 1 && (
              <button
                onClick={handleBack}
                aria-label="Previous step"
                className="p-2 hover:bg-accent rounded-full transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-3">
                <Building2 className="w-8 h-8 text-primary" />
                Create Company Account
              </h1>
              <p className="text-muted-foreground mt-2">
                Step {step} of 5 - {step === 1 ? 'Basic Information' : step === 2 ? 'Contact & Location' : step === 3 ? 'About Your Company' : step === 4 ? 'Account Credentials' : 'Email Verification'}
              </p>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div 
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${(step / 5) * 100}%` }}
            />
          </div>
        </div>

        {/* Step 1: Basic Information + Branding */}
        {step === 1 && (
          <div className="space-y-8">
            <div className="space-y-6">
              <h2 className="text-2xl font-semibold">Basic Information</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Company Name <span className="text-red-500">*</span>
                  </label>
                  <Input
                    value={formData.companyName}
                    onChange={(e) => handleInputChange('companyName', e.target.value)}
                    placeholder="Enter your company name"
                    className="text-lg p-6"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Company User ID <span className="text-red-500">*</span>
                  </label>
                  <Input
                    ref={usernameInputRef}
                    value={formData.username}
                    onChange={(e) => {
                      // Only allow lowercase letters, numbers, and underscores
                      const value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
                      handleInputChange('username', value);
                    }}
                    placeholder="companyuserid"
                    aria-label="Company User ID"
                    aria-invalid={!!usernameError || usernameStatus === 'taken' || usernameStatus === 'invalid'}
                    className={`text-lg p-6 ${usernameError || usernameStatus === 'taken' ? 'border-red-500' : ''}`}
                    maxLength={20}
                  />
                  {/* The server's own words when it refused the ID (taken by
                      someone who verified first), else the live check. */}
                  {usernameError ? (
                    <p className="text-sm text-red-500 mt-1" role="alert">{usernameError}</p>
                  ) : usernameStatus === 'checking' ? (
                    <p className="text-xs text-muted-foreground mt-1">Checking availability…</p>
                  ) : usernameStatus === 'available' ? (
                    <p className="text-xs text-green-600 mt-1">✓ @{formData.username} is available</p>
                  ) : usernameStatus === 'taken' ? (
                    <p className="text-xs text-red-500 mt-1">✗ @{formData.username} is already taken. Try another.</p>
                  ) : usernameStatus === 'invalid' ? (
                    <p className="text-xs text-red-500 mt-1">{USERNAME_RULE}</p>
                  ) : usernameStatus === 'error' ? (
                    // `lk-reset`: the legacy phone CSS makes every button 44px
                    // tall, which pushed this inline link onto its own line.
                    <p className="lk-reset text-xs text-muted-foreground mt-1">
                      Couldn't check if @{formData.username} is available — check your connection.{' '}
                      <button type="button" onClick={() => setUsernameCheck((n) => n + 1)} className="bg-transparent p-0 align-baseline text-xs text-primary font-medium hover:underline">
                        Try again
                      </button>
                    </p>
                  ) : null}
                  <p className="text-xs text-muted-foreground mt-1">
                    Unique user ID for your company. Only lowercase letters, numbers, and underscores. Cannot be changed later.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Industry <span className="text-red-500">*</span>
                    </label>
                    <Select value={formData.industry} onValueChange={(value) => handleInputChange('industry', value)}>
                      <SelectTrigger className="p-6">
                        <SelectValue placeholder="Select industry" />
                      </SelectTrigger>
                      <SelectContent>
                        {industries.map((industry) => (
                          <SelectItem key={industry} value={industry}>
                            {industry}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Company Size <span className="text-red-500">*</span>
                    </label>
                    <Select value={formData.companySize} onValueChange={(value) => handleInputChange('companySize', value)}>
                      <SelectTrigger className="p-6">
                        <SelectValue placeholder="Select company size" />
                      </SelectTrigger>
                      <SelectContent>
                        {companySizes.map((size) => (
                          <SelectItem key={size} value={size}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </div>

            {/* Branding Section */}
            <div className="space-y-6 pt-6 border-t border-border">
              <h2 className="text-2xl font-semibold">Company Branding</h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Logo Upload */}
                <div>
                  <label className="text-sm font-medium mb-2 block">Company Logo</label>
                  <div className="border-2 border-dashed border-border rounded-lg p-6 text-center hover:border-primary transition-colors cursor-pointer"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {logoPreview ? (
                      <div className="relative">
                        <img src={logoPreview} alt="Logo preview" className="w-32 h-32 object-contain mx-auto rounded-lg" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setLogoPreview(null);
                            logoFileRef.current = null;
                            setFormData(prev => ({ ...prev, logo: '' }));
                          }}
                          className="absolute top-0 right-0 p-1 text-muted-foreground hover:text-foreground bg-background/80 rounded hover:bg-accent transition-colors"
                          title="Remove logo"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <ImageIcon className="w-12 h-12 mx-auto mb-2 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Click to upload logo</p>
                        <p className="text-xs text-muted-foreground mt-1">Recommended: Square image, 400x400px</p>
                      </>
                    )}
                  </div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </div>

                {/* Banner Upload */}
                <div>
                  <label className="text-sm font-medium mb-2 block">Company Banner</label>
                  <div className="border-2 border-dashed border-border rounded-lg p-6 text-center hover:border-primary transition-colors cursor-pointer"
                    onClick={() => bannerInputRef.current?.click()}
                  >
                    {bannerPreview ? (
                      <div className="relative">
                        <img src={bannerPreview} alt="Banner preview" className="w-full h-32 object-cover rounded-lg" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setBannerPreview(null);
                            bannerFileRef.current = null;
                            setFormData(prev => ({ ...prev, banner: '' }));
                          }}
                          className="absolute top-2 right-2 p-1 text-muted-foreground hover:text-foreground bg-background/80 rounded hover:bg-accent transition-colors"
                          title="Remove banner"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <ImageIcon className="w-12 h-12 mx-auto mb-2 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Click to upload banner</p>
                        <p className="text-xs text-muted-foreground mt-1">Recommended: 1500x500px</p>
                      </>
                    )}
                  </div>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            <Button onClick={handleNext} className="w-full py-6 text-lg">
              Next
            </Button>
          </div>
        )}

        {/* Step 2: Contact & Location */}
        {step === 2 && (
          <div className="space-y-6">
            <h2 className="text-2xl font-semibold">Contact & Location</h2>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block flex items-center gap-2">
                  <Globe className="w-4 h-4" />
                  Website
                </label>
                <Input
                  value={formData.website}
                  onChange={(e) => handleInputChange('website', e.target.value)}
                  placeholder="https://www.example.com"
                  type="url"
                  className="p-6"
                />
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block flex items-center gap-2">
                  <Mail className="w-4 h-4" />
                  Company Email <span className="text-red-500">*</span>
                </label>
                <Input
                  value={formData.email}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="contact@company.com"
                  type="email"
                  className="p-6"
                />
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block flex items-center gap-2">
                  <Phone className="w-4 h-4" />
                  Phone Number
                </label>
                <div className="flex gap-2">
                  <Select value={formData.phoneCode} onValueChange={(value) => handleInputChange('phoneCode', value)}>
                    <SelectTrigger className="w-32 p-6">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="+91">🇮🇳 +91</SelectItem>
                      <SelectItem value="+1">🇺🇸 +1</SelectItem>
                      <SelectItem value="+44">🇬🇧 +44</SelectItem>
                      <SelectItem value="+86">🇨🇳 +86</SelectItem>
                      <SelectItem value="+81">🇯🇵 +81</SelectItem>
                      <SelectItem value="+49">🇩🇪 +49</SelectItem>
                      <SelectItem value="+33">🇫🇷 +33</SelectItem>
                      <SelectItem value="+61">🇦🇺 +61</SelectItem>
                      <SelectItem value="+971">🇦🇪 +971</SelectItem>
                      <SelectItem value="+65">🇸🇬 +65</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={formData.phone}
                    onChange={(e) => {
                      // Only allow numbers
                      const value = e.target.value.replace(/[^0-9]/g, '');
                      handleInputChange('phone', value);
                    }}
                    placeholder="1234567890"
                    type="tel"
                    className="flex-1 p-6"
                    maxLength={15}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Country <span className="text-red-500">*</span>
                  </label>
                  <Select
                    value={formData.country}
                    onValueChange={(value) => handleInputChange('country', value)}
                  >
                    <SelectTrigger className="p-6">
                      <SelectValue placeholder="India" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      {COUNTRIES.map((country) => (
                        <SelectItem key={country} value={country}>
                          {country}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">
                    City <span className="text-red-500">*</span>
                  </label>
                  <Input
                    value={formData.city}
                    onChange={(e) => handleInputChange('city', e.target.value)}
                    placeholder="Mumbai"
                    className="p-6"
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  Address
                </label>
                <Input
                  value={formData.address}
                  onChange={(e) => handleInputChange('address', e.target.value)}
                  placeholder="123 Street, Wadala, 400031"
                  className="p-6"
                />
              </div>
            </div>

            <Button onClick={handleNext} className="w-full py-6 text-lg">
              Next
            </Button>
          </div>
        )}

        {/* Step 3: Company Description */}
        {step === 3 && (
          <div className="space-y-6">
            <h2 className="text-2xl font-semibold">About Your Company</h2>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">
                  Tagline
                </label>
                <Input
                  value={formData.tagline}
                  onChange={(e) => handleInputChange('tagline', e.target.value)}
                  placeholder="A short, catchy tagline (e.g., 'Innovating the future')"
                  maxLength={100}
                  className="p-6"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  {formData.tagline.length}/100 characters
                </p>
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block">
                  Company Description <span className="text-red-500">*</span>
                </label>
                <Textarea
                  value={formData.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  placeholder="Tell us about your company, what you do, your mission, and values..."
                  className="min-h-[250px] p-6 text-base"
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  {formData.description.length}/2000 characters
                </p>
              </div>
            </div>

            <Button onClick={handleNext} className="w-full py-6 text-lg">
              Next
            </Button>
          </div>
        )}

        {/* Step 4: Account Credentials */}
        {step === 4 && (
          <div className="space-y-6">
            <h2 className="text-2xl font-semibold">Account Credentials</h2>
            <p className="text-muted-foreground">
              Create login credentials for your company account
            </p>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-2 block">
                  Admin Email (Business Email) <span className="text-red-500">*</span>
                </label>
                <Input
                  value={formData.adminEmail}
                  onChange={(e) => handleInputChange('adminEmail', e.target.value)}
                  placeholder="admin@yourcompany.com"
                  type="email"
                  className="p-6"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Use your business email. Personal emails (Gmail, Yahoo, etc.) are not allowed.
                </p>
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block">
                  Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Input
                    value={formData.password}
                    onChange={(e) => handleInputChange('password', e.target.value)}
                    placeholder="Enter password"
                    type={showPassword ? "text" : "password"}
                    className="p-6 pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 hover:bg-accent rounded-md transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5 text-muted-foreground" /> : <Eye className="w-5 h-5 text-muted-foreground" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Minimum 8 characters
                </p>
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block">
                  Confirm Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Input
                    value={formData.confirmPassword}
                    onChange={(e) => handleInputChange('confirmPassword', e.target.value)}
                    placeholder="Confirm password"
                    type={showConfirmPassword ? "text" : "password"}
                    className="p-6 pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 hover:bg-accent rounded-md transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-5 h-5 text-muted-foreground" /> : <Eye className="w-5 h-5 text-muted-foreground" />}
                  </button>
                </div>
                {formData.confirmPassword && formData.password !== formData.confirmPassword && (
                  <p className="text-xs text-red-500 mt-1">
                    ❌ Passwords do not match
                  </p>
                )}
                {formData.confirmPassword && formData.password === formData.confirmPassword && (
                  <p className="text-xs text-green-500 mt-1">
                    ✓ Passwords match
                  </p>
                )}
              </div>
            </div>

            <div className="bg-muted/30 p-6 rounded-lg border border-border">
              <div className="flex items-start gap-3">
                <CheckCircle className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium mb-1">Review your information</p>
                  <p className="text-muted-foreground">
                    By creating a company account, you agree to our{' '}
                    <a 
                      href="/terms" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-medium"
                    >
                      Terms of Service
                    </a>
                    {' '}and{' '}
                    <a 
                      href="/privacy" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-medium"
                    >
                      Privacy Policy
                    </a>.
                  </p>
                </div>
              </div>
            </div>

            <Button onClick={handleSendVerification} disabled={isSendingCode} className="w-full py-6 text-lg">
              {isSendingCode ? 'Sending code…' : 'Continue to Verification'}
            </Button>
          </div>
        )}

        {/* Step 5: Email Verification */}
        {step === 5 && (
          <div className="space-y-6">
            <div className="text-center space-y-3 py-4">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                <ShieldCheck className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-2xl font-semibold">Verify Your Email</h2>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto">
                A 6-digit verification code has been sent to{' '}
                <span className="font-medium text-foreground">{formData.adminEmail}</span>.
                Enter it below to complete your company account setup.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium block">
                Verification Code <span className="text-red-500">*</span>
              </label>
              <Input
                value={verificationCode}
                onChange={(e) => {
                  setVerificationCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                  setVerificationError('');
                }}
                placeholder="Enter 6-digit code"
                className="p-6 text-center text-2xl tracking-[0.5em] font-mono"
                maxLength={6}
                autoFocus
              />
              {verificationError && (
                <p className="text-xs text-red-500 mt-1">{verificationError}</p>
              )}
              <p className="text-xs text-muted-foreground mt-1">
                Didn't receive the code?{' '}
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={isSendingCode}
                  className="text-primary hover:underline font-medium disabled:opacity-50"
                >
                  {isSendingCode ? 'Sending…' : 'Resend'}
                </button>
              </p>
            </div>

            {submitError && (
              <p className="text-sm text-destructive text-center">{submitError}</p>
            )}
            <Button
              onClick={handleSubmit}
              className="w-full py-6 text-lg"
              disabled={isVerifying || verificationCode.length < 6}
            >
              {isVerifying ? 'Creating Account...' : 'Verify & Create Account'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}