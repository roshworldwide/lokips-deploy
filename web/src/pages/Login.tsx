import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Phone,
  ArrowLeft,
  Sparkles,
  Users,
  Zap
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ROUTE_PATHS } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { apiErrorMessage } from '@/lib/apiClient';
import { useToast } from '@/hooks/use-toast';
import { SEO } from '@/components/SEO';
import { useLanguage } from '@/contexts/LanguageContext';

export default function Login() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const notifyComingSoon = (provider: string) => {
    toast({
      title: `${provider} sign-in coming soon`,
      description: `Use email/password for now — ${provider} OAuth will be enabled in a future update.`,
    });
  };
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    email: '',
    phone: '',
    password: ''
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (loginMethod === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email)) {
        setErrorMsg('Please enter a valid email address');
        return;
      }
    }

    // Phone login is not yet supported by the backend; the API accepts email or username.
    if (loginMethod === 'phone' && !formData.phone) {
      setErrorMsg('Please enter your phone number');
      return;
    }

    if (!formData.password) {
      setErrorMsg('Please enter your password');
      return;
    }

    setIsLoading(true);
    try {
      const identifier = loginMethod === 'email' ? formData.email : formData.phone;
      await signIn({ identifier, password: formData.password });
      navigate(ROUTE_PATHS.HOME);
    } catch (err) {
      setErrorMsg(apiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20 flex items-center justify-center p-4">
      <SEO
        title="Log In"
        description="Log in to Lokips to connect with innovators, discover cutting-edge AI tools, and collaborate on the Web Network."
        keywords="lokips login, sign in, ai tools social network"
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
              Welcome back to the future of AI collaboration
            </h2>
            
            <p className="text-xl text-muted-foreground">
              Connect with AI innovators, discover cutting-edge tools, and grow your AI business.
            </p>
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl">
              <div className="w-10 h-10 bg-blue-500/10 rounded-full flex items-center justify-center">
                <Users className="w-5 h-5 text-blue-500" />
              </div>
              <div>
                <h3 className="font-semibold">Connect with AI Creators</h3>
                <p className="text-sm text-muted-foreground">Join 10K+ AI developers and researchers</p>
              </div>
            </div>

            <div className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl">
              <div className="w-10 h-10 bg-green-500/10 rounded-full flex items-center justify-center">
                <Zap className="w-5 h-5 text-green-500" />
              </div>
              <div>
                <h3 className="font-semibold">Discover AI Tools</h3>
                <p className="text-sm text-muted-foreground">Access 1000+ cutting-edge AI tools and models</p>
              </div>
            </div>

            <div className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl">
              <div className="w-10 h-10 bg-purple-500/10 rounded-full flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-purple-500" />
              </div>
              <div>
                <h3 className="font-semibold">AI-Powered Insights</h3>
                <p className="text-sm text-muted-foreground">Get personalized recommendations and analytics</p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Side - Login Form */}
        <motion.div
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="w-full max-w-md mx-auto"
        >
          <Card className="border-2 shadow-2xl">
            <CardHeader className="space-y-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-2xl">{t('auth.login', 'Sign In')}</CardTitle>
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
                {t('auth.welcome_back', 'Welcome back! Please sign in to your account.')}
              </p>

              {/* Login Method Toggle */}
              <div className="flex bg-muted rounded-lg p-1">
                <Button
                  variant={loginMethod === 'email' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setLoginMethod('email')}
                  className="flex-1 gap-2"
                >
                  <Mail className="w-4 h-4" />
                  {t('auth.email', 'Email')}
                </Button>
                <Button
                  variant={loginMethod === 'phone' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setLoginMethod('phone')}
                  className="flex-1 gap-2"
                >
                  <Phone className="w-4 h-4" />
                  {t('auth.phone', 'Phone')}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <form onSubmit={handleLogin} className="space-y-4">
                {errorMsg && (
                  <div className="p-3 rounded-md border border-red-300 bg-red-50 text-sm text-red-700" role="alert">
                    {errorMsg}
                  </div>
                )}
                {/* Email/Phone Input */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    {loginMethod === 'email' ? t('auth.email', 'Email Address') : t('auth.phone', 'Phone Number')}
                  </label>
                  <div className="relative">
                    {loginMethod === 'email' ? (
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    ) : (
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    )}
                    <Input
                      type={loginMethod === 'email' ? 'email' : 'tel'}
                      placeholder={loginMethod === 'email' ? t('auth.email', 'Enter your email') : t('auth.phone', 'Enter your phone number')}
                      value={loginMethod === 'email' ? formData.email : formData.phone}
                      onChange={(e) => handleInputChange(loginMethod, e.target.value)}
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
                      placeholder={t('auth.password', 'Enter your password')}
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
                </div>

                {/* Remember Me & Forgot Password */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="rounded" />
                    Remember me
                  </label>
                  <Button variant="link" size="sm" className="p-0 h-auto">
                    {t('auth.forgot_password', 'Forgot password?')}
                  </Button>
                </div>

                {/* Login Button */}
                <Button
                  type="submit"
                  className="w-full h-12 text-base font-semibold"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      {t('common.loading', 'Signing in...')}
                    </div>
                  ) : (
                    t('auth.login', 'Sign In')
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

                {/* Social Login Options */}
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

              {/* Sign Up Link */}
              <div className="text-center">
                <p className="text-sm text-muted-foreground">
                  {t('auth.dont_have_account', "Don't have an account?")}{' '}
                  <Link 
                    to={ROUTE_PATHS.SIGNUP} 
                    className="font-medium text-primary hover:underline"
                  >
                    {t('auth.signup', 'Sign up for free')}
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