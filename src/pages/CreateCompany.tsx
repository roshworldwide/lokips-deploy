import React, { useState, useRef, useEffect } from 'react';
import { validatePassword, PASSWORD_HINT } from '@/lib/passwordPolicy';
import { LEGAL_LINKS } from '@/lib/legalLinks';
import { useNavigate } from 'react-router-dom';
import { Building2, Globe, MapPin, Mail, Phone, ArrowLeft, CheckCircle, X, Image as ImageIcon, Eye, EyeOff, ShieldCheck, Loader2 } from 'lucide-react';
import { COUNTRIES } from '@/data/countries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { motion, AnimatePresence } from 'framer-motion';
import { CustomToast } from '@/components/CustomToast';
import { useAuth, establishSession } from '@/hooks/useAuth';
import { createCompany, fetchMyCompanies } from '@/lib/api/companies';
import { uploadFile } from '@/lib/api/users';
import { requestEmailVerification, confirmEmailVerification } from '@/lib/api/auth';
import { apiErrorMessage } from '@/lib/apiClient';
import {
  useIdentifierAvailability,
  USERNAME_REGEX,
  USERNAME_RULE_HINT,
  type AvailabilityStatus,
} from '@/hooks/useIdentifierAvailability';
import {
  clearCompanyWizardDraft,
  resumableCompanyWizardDraft,
  saveCompanyWizardDraft,
} from '@/lib/companyWizardDraft';

function normalizeWebsite(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AvailabilityHint({
  status,
  value,
  label,
  invalidMessage,
}: {
  status: AvailabilityStatus;
  value: string;
  label: string;
  invalidMessage: string;
}) {
  if (status === 'idle') return null;
  if (status === 'checking') {
    return (
      <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1.5">
        <Loader2 className="w-3 h-3 animate-spin" />
        Checking availability…
      </p>
    );
  }
  if (status === 'available') {
    return <p className="text-xs text-green-600 mt-1.5">✓ {value} is available</p>;
  }
  if (status === 'taken') {
    return (
      <p className="text-xs text-red-500 mt-1.5">
        ✗ {value} is already registered. {label === 'email' ? 'Sign in instead, or use another address.' : 'Try another one.'}
      </p>
    );
  }
  return <p className="text-xs text-red-500 mt-1.5">{invalidMessage}</p>;
}

export default function CreateCompany() {
  const navigate = useNavigate();
  const { signUp, isAuthenticated, updateProfile, user, isLoading: authLoading } = useAuth();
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
  const logoFileRef = useRef<File | null>(null);
  const bannerFileRef = useRef<File | null>(null);
  const sessionReadyRef = useRef(false);
  const [resumeMode, setResumeMode] = useState(false);
  const [resumeChecked, setResumeChecked] = useState(false);

  const totalSteps = resumeMode ? 3 : 5;

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ show: true, message, type });
  };
  
  
  const [formData, setFormData] = useState({
    companyName: '',
    username: '',
    industry: '',
    companySize: '',
    logo: '',
    banner: '',
    
    website: '',
    email: '',
    phoneCode: '+91',
    phone: '',
    country: 'India',
    city: '',
    address: '',
    
    description: '',
    tagline: '',
    
    adminEmail: '',
    password: '',
    confirmPassword: ''
  });

  const usernameStatus = useIdentifierAvailability(formData.username, {
    enabled: !resumeMode,
    validate: (v) => USERNAME_REGEX.test(v),
  });
  const companyEmailStatus = useIdentifierAvailability(formData.email, {
    enabled: !resumeMode,
    validate: (v) => EMAIL_REGEX.test(v),
  });
  const adminEmailStatus = useIdentifierAvailability(formData.adminEmail, {
    enabled: !resumeMode && !isAuthenticated,
    validate: (v) => EMAIL_REGEX.test(v),
  });

  const persistDraft = (
    nextStep: number,
    emailVerified = sessionReadyRef.current,
    ownerId: string | null = user?.id ?? null,
  ) => {
    saveCompanyWizardDraft({
      userId: ownerId,
      step: nextStep,
      emailVerified,
      form: {
        companyName: formData.companyName,
        username: formData.username,
        industry: formData.industry,
        companySize: formData.companySize,
        website: formData.website,
        email: formData.email,
        phoneCode: formData.phoneCode,
        phone: formData.phone,
        country: formData.country,
        city: formData.city,
        address: formData.address,
        description: formData.description,
        tagline: formData.tagline,
        adminEmail: formData.adminEmail,
      },
    });
  };

  useEffect(() => {
    if (resumeChecked || authLoading) return;
    if (sessionReadyRef.current || !user || user.type !== 'company') {
      if (!authLoading) setResumeChecked(true);
      return;
    }
    let cancelled = false;
    fetchMyCompanies()
      .then((companies) => {
        if (cancelled) return;
        setResumeChecked(true);
        if (companies.length > 0) return;
        const draft = resumableCompanyWizardDraft(user.id);
        setFormData((prev) => ({
          ...prev,
          ...draft?.form,
          companyName: draft?.form?.companyName || user.name || '',
          username: draft?.form?.username || user.username || '',
          adminEmail: draft?.form?.adminEmail || user.email || '',
        }));
        sessionReadyRef.current = true;
        setResumeMode(true);
        setStep(Math.min(Math.max(draft?.step ?? 1, 1), 3));
      })
      .catch(() => {
        if (!cancelled) setResumeChecked(true);
      });
    return () => { cancelled = true; };
  }, [user, authLoading, resumeChecked]);

  useEffect(() => {
    return () => {
      if (!sessionReadyRef.current) clearCompanyWizardDraft();
    };
  }, []);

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
    const freeEmailProviders = [
      'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
      'aol.com', 'icloud.com', 'mail.com', 'protonmail.com',
      'zoho.com', 'yandex.com', 'gmx.com'
    ];
    
    const domain = email.split('@')[1]?.toLowerCase();
    return domain && !freeEmailProviders.includes(domain);
  };

  const handleNext = () => {
    if (step === 1) {
      if (!formData.companyName || !formData.username || !formData.industry || !formData.companySize) {
        showToast('Please fill in all required fields', 'error');
        return;
      }
      if (!resumeMode) {
        if (!USERNAME_REGEX.test(formData.username)) {
          showToast(`Company User ID: ${USERNAME_RULE_HINT}`, 'error');
          return;
        }
        if (usernameStatus === 'taken') {
          showToast(`@${formData.username} is already registered. Please choose another Company User ID.`, 'error');
          return;
        }
        if (usernameStatus === 'checking') {
          showToast('Just checking that ID is free — one moment.', 'info');
          return;
        }
      }
    } else if (step === 2) {
      if (!formData.email || !formData.country || !formData.city) {
        showToast('Please fill in all required fields', 'error');
        return;
      }
      if (!EMAIL_REGEX.test(formData.email)) {
        showToast('Please enter a valid company email address', 'error');
        return;
      }
      if (!resumeMode && companyEmailStatus === 'taken') {
        showToast(`${formData.email} already belongs to a Lokips account. Sign in instead, or use another address.`, 'error');
        return;
      }
    } else if (step === 3) {
      if (!formData.description) {
        showToast('Please provide a company description', 'error');
        return;
      }
    }
    persistDraft(step + 1);
    setStep(step + 1);
  };

  const handleBack = () => {
    setStep(step - 1);
  };

  const handleSendVerification = async () => {
    if (!formData.adminEmail || !formData.password || !formData.confirmPassword) {
      showToast('Please fill in all required fields', 'error');
      return;
    }
    if (!EMAIL_REGEX.test(formData.adminEmail)) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    if (adminEmailStatus === 'taken') {
      showToast(`${formData.adminEmail} already belongs to a Lokips account. Sign in instead, or use another address.`, 'error');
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
    const policyError = validatePassword(formData.password);
    if (policyError) {
      showToast(policyError, 'error');
      return;
    }
    if (isSendingCode) return;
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
        await requestEmailVerification(adminEmail);
      } else {
        await signUp({
          name: formData.companyName,
          username: formData.username.toLowerCase(),
          email: adminEmail,
          password: formData.password,
          type: 'company',
        });
      }
      persistDraft(5);
      setStep(5);
      showToast(`✉️ Verification code sent to ${adminEmail}`, 'success');
    } catch (err) {
      showToast(apiErrorMessage(err) || 'Could not send verification code', 'error');
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleResendCode = async () => {
    if (isSendingCode) return;
    const adminEmail = formData.adminEmail || formData.email;
    setIsSendingCode(true);
    try {
      await requestEmailVerification(adminEmail);
      setVerificationCode('');
      setVerificationError('');
      showToast(`✉️ Code resent to ${adminEmail}`, 'success');
    } catch (err) {
      showToast(apiErrorMessage(err) || 'Could not resend the code', 'error');
    } finally {
      setIsSendingCode(false);
    }
  };

  const createCompanyProfile = async () => {
    setIsVerifying(true);
    setSubmitError(null);
    try {
      let logoUrl: string | null = null;
      let bannerUrl: string | null = null;
      try {
        if (logoFileRef.current) logoUrl = await uploadFile(logoFileRef.current);
        if (bannerFileRef.current) bannerUrl = await uploadFile(bannerFileRef.current);
      } catch {
      }

      const website = normalizeWebsite(formData.website);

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

      clearCompanyWizardDraft();
      setShowSuccess(true);
      setTimeout(() => navigate('/'), 2000);
    } catch (err) {
      setSubmitError(
        `Your email is verified, but we couldn't finish creating the company page: ${apiErrorMessage(err)} ` +
          (resumeMode
            ? 'Please try again.'
            : 'Tap "Verify & Create Account" to retry — no new code is needed.'),
      );
      setIsVerifying(false);
    }
  };

  const handleSubmit = async () => {
    if (!verificationCode.trim()) {
      setVerificationError('Please enter the verification code.');
      return;
    }
    setVerificationError('');
    const adminEmail = formData.adminEmail || formData.email;

    if (!sessionReadyRef.current) {
      setIsVerifying(true);
      let confirmed;
      try {
        confirmed = await confirmEmailVerification(adminEmail, verificationCode.trim());
      } catch (err) {
        setVerificationError(apiErrorMessage(err) || 'Incorrect verification code. Please try again.');
        setIsVerifying(false);
        return;
      }
      if (confirmed.token && confirmed.user) {
        establishSession(confirmed.token, confirmed.user);
      }
      sessionReadyRef.current = true;
      persistDraft(1, true, confirmed.user?.id ?? user?.id ?? null);
    }

    await createCompanyProfile();
  };

  return (
    <div className="min-h-screen bg-background">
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

      <CustomToast
        show={toast.show}
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ ...toast, show: false })}
        duration={4000}
      />

      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="flex justify-between items-center mb-4">
          <button
            onClick={() => navigate('/auth')}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          
          {!resumeMode && (
            <p className="text-sm text-muted-foreground">
              Already have an account?{' '}
              <button
                onClick={() => navigate('/auth?action=login')}
                className="text-primary font-semibold hover:underline"
              >
                Login
              </button>
            </p>
          )}
        </div>

        <div className="mb-8">
          <div className="flex items-center gap-4 mb-4">
            {step > 1 && (
              <button
                onClick={handleBack}
                className="p-2 hover:bg-accent rounded-full transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-3">
                <Building2 className="w-8 h-8 text-primary" />
                {resumeMode ? 'Finish Your Company Account' : 'Create Company Account'}
              </h1>
              <p className="text-muted-foreground mt-2">
                Step {step} of {totalSteps} - {step === 1 ? 'Basic Information' : step === 2 ? 'Contact & Location' : step === 3 ? 'About Your Company' : step === 4 ? 'Account Credentials' : 'Email Verification'}
              </p>
            </div>
          </div>

          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${(step / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        {resumeMode && (
          <div className="mb-8 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-5">
            <CheckCircle className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium mb-1">Your email is verified — {totalSteps} steps left</p>
              <p className="text-muted-foreground">
                Your company account is registered, but your company page isn't set up yet. Finish
                these steps and you'll be able to post jobs and be found on Lokips. We've kept the
                details you filled in — you may need to add your logo and banner again.
              </p>
            </div>
          </div>
        )}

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
                    value={formData.username}
                    onChange={(e) => {
                      const value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
                      handleInputChange('username', value);
                    }}
                    placeholder="companyuserid"
                    className="text-lg p-6"
                    maxLength={20}
                    disabled={resumeMode}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Unique user ID for your company. {USERNAME_RULE_HINT} Cannot be changed later.
                  </p>
                  {!resumeMode && (
                    <AvailabilityHint
                      status={usernameStatus}
                      value={`@${formData.username}`}
                      label="username"
                      invalidMessage={USERNAME_RULE_HINT}
                    />
                  )}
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

            <div className="space-y-6 pt-6 border-t border-border">
              <h2 className="text-2xl font-semibold">Company Branding</h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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

            <Button
              onClick={handleNext}
              className="w-full py-6 text-lg"
              disabled={!resumeMode && (usernameStatus === 'taken' || usernameStatus === 'invalid')}
            >
              Next
            </Button>
          </div>
        )}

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
                {!resumeMode && (
                  <AvailabilityHint
                    status={companyEmailStatus}
                    value={formData.email}
                    label="email"
                    invalidMessage="Please enter a valid email address."
                  />
                )}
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

            <Button
              onClick={handleNext}
              className="w-full py-6 text-lg"
              disabled={!resumeMode && companyEmailStatus === 'taken'}
            >
              Next
            </Button>
          </div>
        )}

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

            {resumeMode ? (
              <>
                {submitError && (
                  <p className="text-sm text-destructive text-center">{submitError}</p>
                )}
                <Button
                  onClick={() => {
                    if (!formData.description) {
                      showToast('Please provide a company description', 'error');
                      return;
                    }
                    void createCompanyProfile();
                  }}
                  className="w-full py-6 text-lg"
                  disabled={isVerifying}
                >
                  {isVerifying ? 'Creating company page…' : 'Create Company Page'}
                </Button>
              </>
            ) : (
              <Button onClick={handleNext} className="w-full py-6 text-lg">
                Next
              </Button>
            )}
          </div>
        )}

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
                <AvailabilityHint
                  status={adminEmailStatus}
                  value={formData.adminEmail}
                  label="email"
                  invalidMessage="Please enter a valid email address."
                />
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
                      href={LEGAL_LINKS.terms} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-medium"
                    >
                      Terms of Service
                    </a>
                    {' '}and{' '}
                    <a 
                      href={LEGAL_LINKS.privacy} 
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

            <Button
              onClick={handleSendVerification}
              disabled={isSendingCode || adminEmailStatus === 'taken'}
              className="w-full py-6 text-lg"
            >
              {isSendingCode ? 'Sending code…' : 'Continue to Verification'}
            </Button>
          </div>
        )}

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