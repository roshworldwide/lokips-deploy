import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Phone,
  User,
  ArrowLeft,
  Sparkles,
  Users,
  Zap,
  Check
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ROUTE_PATHS } from '@/lib/index';
import { useToast } from '@/hooks/use-toast';
import { SEO } from '@/components/SEO';
import { useLanguage } from '@/contexts/LanguageContext';

export default function Signup() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { t } = useLanguage();
  const notifyComingSoon = (provider: string) => {
    toast({
      title: `${provider} sign-up coming soon`,
      description: `Use email/password for now — ${provider} OAuth will be enabled in a future update.`,
    });
  };
  const [signupMethod, setSignupMethod] = useState<'email' | 'phone'>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false
  });

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate email format if using email signup
    if (signupMethod === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email)) {
        alert('Please enter a valid email address');
        return;
      }
      
      // Check for valid TLD (top-level domain)
      const validTLDs = ['com', 'net', 'org', 'edu', 'gov', 'mil', 'co', 'io', 'ai', 'app', 'dev', 'tech', 'info', 'biz', 'me', 'us', 'uk', 'ca', 'au', 'de', 'fr', 'jp', 'cn', 'in', 'br', 'ru', 'it', 'es', 'nl', 'se', 'no', 'dk', 'fi', 'pl', 'be', 'at', 'ch', 'nz', 'sg', 'hk', 'kr', 'tw', 'mx', 'ar', 'cl', 'co.uk', 'co.in', 'co.jp', 'co.nz', 'co.za', 'com.au', 'com.br', 'com.cn', 'com.mx', 'com.ar'];
      const domain = formData.email.split('@')[1];
      const tld = domain.split('.').slice(-1)[0].toLowerCase();
      const fullTld = domain.split('.').slice(-2).join('.').toLowerCase();
      
      if (!validTLDs.includes(tld) && !validTLDs.includes(fullTld)) {
        alert('Please enter a valid email address with a recognized domain (e.g., .com, .net, .org)');
        return;
      }
    }
    
    if (formData.password !== formData.confirmPassword) {
      alert('Passwords do not match');
      return;
    }
    
    if (!formData.agreeToTerms) {
      alert('Please agree to the Terms of Service and Privacy Policy');
      return;
    }
    
    setIsLoading(true);
    
    // Simulate signup process
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // For demo purposes, always succeed
    console.log('Signup attempt:', formData);
    setIsLoading(false);
    
    // Redirect to home page
    navigate(ROUTE_PATHS.HOME);
  };

  const handleInputChange = (field: string, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const passwordStrength = (password: string) => {
    let strength = 0;
    if (password.length >= 8) strength++;
    if (/[A-Z]/.test(password)) strength++;
    if (/[a-z]/.test(password)) strength++;
    if (/[0-9]/.test(password)) strength++;
    if (/[^A-Za-z0-9]/.test(password)) strength++;
    return strength;
  };

  const getPasswordStrengthColor = (strength: number) => {
    if (strength <= 2) return 'bg-red-500';
    if (strength <= 3) return 'bg-yellow-500';
    return 'bg-green-500';
  };

  const getPasswordStrengthText = (strength: number) => {
    if (strength <= 2) return 'Weak';
    if (strength <= 3) return 'Medium';
    return 'Strong';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20 flex items-center justify-center p-4">
      <SEO
        title="Sign Up"
        description="Create your Lokips account to connect with innovators, discover cutting-edge AI tools, and join the Web Network."
        keywords="lokips signup, create account, ai tools social network"
      />
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">

        {/* Left Side - Branding */}
        <motion.div
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6 }}
          className="hidden lg:block space-y-8"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div style={{width:48,height:48,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
                <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
              </div>
              <div>
                <h1 className="text-3xl font-bold">Lokips</h1>
                <p className="text-muted-foreground">AI Tools Social Marketplace</p>
              </div>
            </div>
            
            <h2 className="text-4xl font-bold leading-tight">
              Join the AI revolution today
            </h2>
            
            <p className="text-xl text-muted-foreground">
              Create your account and start building the future of AI with thousands of innovators.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-3 text-sm">
              <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
              <span>Free to join and use</span>
            </div>
            
            <div className="flex items-center gap-3 text-sm">
              <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
              <span>Access to 1000+ AI tools and models</span>
            </div>
            
            <div className="flex items-center gap-3 text-sm">
              <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
              <span>Connect with 10K+ AI developers</span>
            </div>
            
            <div className="flex items-center gap-3 text-sm">
              <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
              <span>AI-powered recommendations and insights</span>
            </div>
            
            <div className="flex items-center gap-3 text-sm">
              <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
              <span>Publish and monetize your AI tools</span>
            </div>
          </div>

          <div className="p-6 bg-gradient-to-br from-primary/10 to-purple-500/10 rounded-2xl border border-primary/20">
            <h3 className="font-semibold mb-2">🚀 Special Launch Offer</h3>
            <p className="text-sm text-muted-foreground">
              Join now and get premium features free for the first 3 months. Limited time offer!
            </p>
          </div>
        </motion.div>

        {/* Right Side - Signup Form */}
        <motion.div
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="w-full max-w-md mx-auto"
        >
          <Card className="border-2 shadow-2xl">
            <CardHeader className="space-y-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-2xl">{t('auth.create_account', 'Create Account')}</CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(-1)}
                  className="gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('common.back', 'Back')}
                </Button>
              </div>
              
              <p className="text-muted-foreground">
                Join thousands of AI innovators and creators.
              </p>

              {/* Signup Method Toggle */}
              <div className="flex bg-muted rounded-lg p-1">
                <Button
                  variant={signupMethod === 'email' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setSignupMethod('email')}
                  className="flex-1 gap-2"
                >
                  <Mail className="w-4 h-4" />
                  {t('auth.email', 'Email')}
                </Button>
                <Button
                  variant={signupMethod === 'phone' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setSignupMethod('phone')}
                  className="flex-1 gap-2"
                >
                  <Phone className="w-4 h-4" />
                  {t('auth.phone', 'Phone')}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <form onSubmit={handleSignup} className="space-y-4">
                {/* Name Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('devhelp.full_name', 'Full Name')}</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      type="text"
                      placeholder="Enter your full name"
                      value={formData.name}
                      onChange={(e) => handleInputChange('name', e.target.value)}
                      className="pl-10 h-12"
                      required
                    />
                  </div>
                </div>

                {/* Username Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('auth.username', 'Username')}</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">@</span>
                    <Input
                      type="text"
                      placeholder="Choose a username"
                      value={formData.username}
                      onChange={(e) => handleInputChange('username', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      className="pl-8 h-12"
                      required
                    />
                  </div>
                  {formData.username && (
                    <p className="text-xs text-muted-foreground">
                      Your profile will be: morgan-feed.com/@{formData.username}
                    </p>
                  )}
                </div>

                {/* Email/Phone Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    {signupMethod === 'email' ? t('auth.email', 'Email Address') : t('auth.phone', 'Phone Number')}
                  </label>
                  <div className="relative">
                    {signupMethod === 'email' ? (
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    ) : (
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    )}
                    <Input
                      type={signupMethod === 'email' ? 'email' : 'tel'}
                      placeholder={signupMethod === 'email' ? t('auth.email', 'Enter your email') : t('auth.phone', 'Enter your phone number')}
                      value={signupMethod === 'email' ? formData.email : formData.phone}
                      onChange={(e) => handleInputChange(signupMethod, e.target.value)}
                      className="pl-10 h-12"
                      required
                    />
                  </div>
                </div>

                {/* Password Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('auth.password', 'Password')}</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      placeholder={t('auth.password', 'Create a strong password')}
                      value={formData.password}
                      onChange={(e) => handleInputChange('password', e.target.value)}
                      className="pl-10 pr-10 h-12"
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 p-0"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                  
                  {/* Password Strength Indicator */}
                  {formData.password && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all ${getPasswordStrengthColor(passwordStrength(formData.password))}`}
                            style={{ width: `${(passwordStrength(formData.password) / 5) * 100}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium">
                          {getPasswordStrengthText(passwordStrength(formData.password))}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground space-y-1">
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${formData.password.length >= 8 ? 'bg-green-500' : 'bg-muted'}`} />
                          <span>At least 8 characters</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${/[A-Z]/.test(formData.password) && /[a-z]/.test(formData.password) ? 'bg-green-500' : 'bg-muted'}`} />
                          <span>Upper and lowercase letters</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${/[0-9]/.test(formData.password) ? 'bg-green-500' : 'bg-muted'}`} />
                          <span>At least one number</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Confirm Password Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('auth.password', 'Confirm Password')}</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder={t('auth.password', 'Confirm your password')}
                      value={formData.confirmPassword}
                      onChange={(e) => handleInputChange('confirmPassword', e.target.value)}
                      className="pl-10 pr-10 h-12"
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 p-0"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                  {formData.confirmPassword && formData.password !== formData.confirmPassword && (
                    <p className="text-xs text-red-500">Passwords do not match</p>
                  )}
                </div>

                {/* Terms Agreement */}
                <div className="flex items-start gap-3">
                  <input 
                    type="checkbox" 
                    id="terms"
                    checked={formData.agreeToTerms}
                    onChange={(e) => handleInputChange('agreeToTerms', e.target.checked)}
                    className="mt-1 rounded"
                    required
                  />
                  <label htmlFor="terms" className="text-sm text-muted-foreground">
                    I agree to the{' '}
                    <Button variant="link" size="sm" className="p-0 h-auto text-primary">
                      Terms of Service
                    </Button>
                    {' '}and{' '}
                    <Button variant="link" size="sm" className="p-0 h-auto text-primary">
                      Privacy Policy
                    </Button>
                  </label>
                </div>

                {/* Signup Button */}
                <Button
                  type="submit"
                  className="w-full h-12 text-base font-semibold"
                  disabled={isLoading || formData.password !== formData.confirmPassword || !formData.agreeToTerms}
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      {t('common.loading', 'Creating account...')}
                    </div>
                  ) : (
                    t('auth.create_account', 'Create Account')
                  )}
                </Button>
              </form>

              <div className="space-y-4">
                <div className="relative">
                  <Separator />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="bg-card px-2 text-xs text-muted-foreground">
                      OR CONTINUE WITH
                    </span>
                  </div>
                </div>

                {/* Social Signup Options */}
                <div className="grid grid-cols-2 gap-3">
                  <Button type="button" variant="outline" className="h-12 gap-2" onClick={() => notifyComingSoon('Google')}>
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                      <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                    </svg>
                    Google
                  </Button>
                  <Button type="button" variant="outline" className="h-12 gap-2" onClick={() => notifyComingSoon('Apple')}>
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.62-1.496 3.6-2.947 1.13-1.653 1.595-3.257 1.615-3.34-.033-.013-3.136-1.203-3.16-4.82-.026-3.03 2.482-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" />
                    </svg>
                    Apple
                  </Button>
                </div>
              </div>

              {/* Login Link */}
              <div className="text-center">
                <p className="text-sm text-muted-foreground">
                  {t('auth.already_have_account', 'Already have an account?')}{' '}
                  <Link 
                    to={ROUTE_PATHS.LOGIN} 
                    className="font-medium text-primary hover:underline"
                  >
                    {t('auth.login', 'Sign in')}
                  </Link>
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Mobile Branding */}
          <div className="lg:hidden mt-8 text-center">
            <div className="flex items-center justify-center gap-2 mb-4">
              <div style={{width:32,height:32,borderRadius:'50%',overflow:'hidden',flexShrink:0}}>
                <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
              </div>
              <span className="text-xl font-bold">Lokips</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Join the AI revolution. Connect, discover, and grow.
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}