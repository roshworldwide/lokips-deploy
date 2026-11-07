import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '@/lib/apiClient';
import { AccountLifecycleModal } from '@/components/AccountLifecycleModal';
import {
  BlockedUser,
  fetchBlockedUsers,
  fetchMutedUsers,
  unblockUserApi,
  unmuteUserApi,
} from '@/lib/api/blocks';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage, translate } from '@/contexts/LanguageContext';
import { useBlocks } from '@/contexts/BlocksContext';
import { useToast } from '@/hooks/use-toast';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { PhoneVerifyModal } from '@/components/PhoneVerifyModal';
import { 
  Settings as SettingsIcon, 
  Shield, 
  Bell, 
  Eye, 
  Lock, 
  Users, 
  Palette, 
  Globe,
  ArrowLeft,
  X,
  ChevronRight
} from 'lucide-react';
import { SEO } from '@/components/SEO';
import { Switch } from '@/components/ui/switch';

// All topics from onboarding
const ALL_TOPICS = [
  'AI Research', 'Machine Learning', 'Deep Learning', 'NLP', 'Computer Vision',
  'Robotics', 'Data Science', 'Neural Networks', 'LLMs', 'Generative AI',
  'AI Ethics', 'AGI', 'AI Safety', 'Reinforcement Learning', 'AI Tools'
];

/**
 * Privacy toggle for the user's `is_private` flag. Persists to Supabase via
 * `useAuth().updateProfile`. Other privacy controls still use the localStorage
 * SettingToggle below.
 */
function PrivateAccountToggle() {
  const { user, updateProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const value = optimistic ?? Boolean(user?.isPrivate);

  async function handleToggle(next: boolean) {
    setOptimistic(next);
    setBusy(true);
    try {
      await updateProfile({ isPrivate: next });
    } catch {
      setOptimistic(!next); // rollback
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-between items-center py-3.5 border-b border-border">
      <div className="flex-1">
        <div className="font-medium text-foreground text-[15px]">Private account</div>
        <div className="text-[13px] text-muted-foreground mt-0.5">
          Only approved followers can see your posts and lists. New follows become requests.
        </div>
      </div>
      <Switch checked={value} onCheckedChange={handleToggle} disabled={busy || !user} />
    </div>
  );
}

/**
 * "Show my profile in search engines" — the `search_visible` flag (SEO spec
 * section 9.10, migration 055).
 *
 * Disabled for a private account, with its own explanation: a private account
 * is never listed whatever this says, so leaving the switch live would offer a
 * choice that has no effect.
 *
 * The copy spells out the replies caveat on purpose. Opting out stops the
 * owner's PROFILE and POSTS being listed, but their replies are part of other
 * people's public posts, so they can still surface there — and a setting that
 * over-promises is worse than one that explains itself.
 */
function SearchVisibilityToggle() {
  const { t } = useLanguage();
  const { user, updateProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const isPrivate = Boolean(user?.isPrivate);
  // Defaults on, matching the column: an account that has never been asked is
  // listed (decision 2.5).
  const stored = (user as { searchVisible?: boolean } | null)?.searchVisible;
  const value = optimistic ?? (stored === undefined ? true : stored);

  async function handleToggle(next: boolean) {
    setOptimistic(next);
    setBusy(true);
    try {
      await updateProfile({ searchVisible: next });
    } catch {
      setOptimistic(!next); // rollback
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-between items-center py-3.5 border-b border-border">
      <div className="flex-1">
        <div className="font-medium text-foreground text-[15px]">
          {t('settings.show_in_search', 'Show my profile in search engines')}
        </div>
        <div className="text-[13px] text-muted-foreground mt-0.5">
          {isPrivate
            ? t('settings.search_private', 'Private accounts are never listed in search engines.')
            : t(
                'settings.search_off_desc',
                "When this is off, search engines like Google won't list your profile or your posts. It can take a few weeks for them to disappear from results. Your replies on other people's public posts are part of those posts, so they can still appear in search results there.",
              )}
        </div>
      </div>
      <Switch
        checked={isPrivate ? false : value}
        onCheckedChange={handleToggle}
        disabled={busy || !user || isPrivate}
      />
    </div>
  );
}

// Reusable Toggle Component - Using standard Switch component
function SettingToggle({ label, description, settingKey, defaultValue = false }: any) {
  const [value, setValue] = useState(() => {
    const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
    return settings[settingKey] ?? defaultValue;
  });

  function handleToggle(newValue: boolean) {
    setValue(newValue);
    const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
    settings[settingKey] = newValue;
    localStorage.setItem('lokips_settings', JSON.stringify(settings));
  }

  return (
    <div className="flex justify-between items-center py-3.5 border-b border-border">
      <div className="flex-1">
        <div className="font-medium text-foreground text-[15px]">{label}</div>
        {description && <div className="text-[13px] text-muted-foreground mt-0.5">{description}</div>}
      </div>
      <Switch
        checked={value}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

/**
 * "Who can message you" — backend-backed (unlike SettingSelect, which is
 * localStorage-only), because the server enforces it when a chat is opened.
 * Hidden entirely for private accounts: those are followers-only by definition.
 */
function WhoCanMessageSelect() {
  const { user, updateProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const value = optimistic ?? ((user as any)?.whoCanMessage || 'everyone');

  // Private accounts are implicitly followers-only, so there's nothing to pick.
  if (user?.isPrivate) return null;

  async function handleChange(next: string) {
    setOptimistic(next);
    setBusy(true);
    try {
      await updateProfile({ whoCanMessage: next } as any);
    } catch {
      setOptimistic(value); // rollback
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-between items-center py-3.5 border-b border-border">
      <div className="flex-1">
        <div className="font-medium text-foreground text-[15px]">Who can message you</div>
      </div>
      <select
        value={value}
        disabled={busy || !user}
        onChange={(e) => handleChange(e.target.value)}
        className="bg-transparent border border-border rounded-lg px-3 py-1.5 text-[14px] text-foreground"
      >
        <option value="everyone">Everyone</option>
        <option value="following">People you follow</option>
        <option value="followers">Followers</option>
      </select>
    </div>
  );
}

// Reusable Select Component
function SettingSelect({ label, settingKey, options, defaultValue }: any) {
  const [value, setValue] = useState(() => {
    const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
    return settings[settingKey] ?? defaultValue;
  });

  function handleChange(newValue: string) {
    setValue(newValue);
    const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
    settings[settingKey] = newValue;
    localStorage.setItem('lokips_settings', JSON.stringify(settings));
    
    // Apply theme immediately if theme setting changed
    if (settingKey === 'theme') {
      if (newValue === 'dark') {
        document.documentElement.classList.add('dark');
      } else if (newValue === 'light') {
        document.documentElement.classList.remove('dark');
      } else if (newValue === 'auto') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (prefersDark) {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
    }
  }

  return (
    <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
      <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15, marginBottom: 8 }}>{label}</div>
      <select
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        style={{
          display: 'block',
          padding: '8px 12px',
          borderRadius: 8,
          border: '1px solid #CFD9DE',
          fontSize: 14,
          color: '#0F1419',
          width: '100%',
          maxWidth: 300,
          background: '#FFFFFF',
          cursor: 'pointer',
        }}
      >
        {options.map((opt: any) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const { user, logout, updateProfile } = useAuth();
  const { language, setLanguage, t, supportedLanguages } = useLanguage();
  const { toast } = useToast();
  
  // Deep-linkable: /settings?section=privacy jumps straight to Blocked accounts
  // (the profile's red "Unblock" banner button lands here).
  const [activeCategory, setActiveCategory] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      return q.get('section') || 'account';
    } catch { return 'account'; }
  });
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [editField, setEditField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  
  // Muted words
  const [mutedWords, setMutedWords] = useState<string[]>([]);
  const [newMutedWord, setNewMutedWord] = useState('');
  
  // Blocked users come from the shared BlocksContext so a block made anywhere
  // (profile, post menu) appears here INSTANTLY — no refresh, no refetch.
  const { blockedUsers, unblock: unblockViaContext, refresh: refreshBlocked } = useBlocks();
  const [mutedUsers, setMutedUsers] = useState<BlockedUser[]>([]);
  
  // Phone verification and password modals
  const [showPhoneVerify, setShowPhoneVerify] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [lifecycleModal, setLifecycleModal] = useState<'deactivate' | 'delete' | null>(null);

  // Load user data
  useEffect(() => {
    const loadUserData = () => {
      const userData = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
      setCurrentUser(userData);
      
      // Load muted words
      const words = JSON.parse(localStorage.getItem('lokips_muted_words') || '[]');
      setMutedWords(words);
      
      // Load blocked/muted users
      loadBlockedUsers();
      loadMutedUsers();
    };
    
    loadUserData();
    
    // Listen for user updates (e.g., after phone verification)
    const handleUserUpdate = () => {
      loadUserData();
    };
    
    window.addEventListener('lokips-user-updated', handleUserUpdate);
    
    return () => {
      window.removeEventListener('lokips-user-updated', handleUserUpdate);
    };
  }, []);

  // Apply theme on mount and when settings change
  useEffect(() => {
    const applyTheme = () => {
      const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
      const theme = settings.theme || 'light';
      
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else if (theme === 'light') {
        document.documentElement.classList.remove('dark');
      } else if (theme === 'auto') {
        // Auto mode: follow system preference
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (prefersDark) {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
    };

    applyTheme();

    // Listen for settings changes
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'lokips_settings') {
        applyTheme();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  async function loadBlockedUsers() {
    await refreshBlocked();
  }

  async function loadMutedUsers() {
    try {
      setMutedUsers(await fetchMutedUsers());
    } catch (e) {
      console.warn('[settings] failed to load muted accounts', e);
    }
  }

  function handleSaveField(field: string, value: string) {
    if (!currentUser) return;
    
    const updatedUser = { ...currentUser, [field]: value };
    localStorage.setItem('lokips_current_user', JSON.stringify(updatedUser));
    
    // Update in allUsers
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = allUsers.findIndex((u: any) => u.id === updatedUser.id);
    if (idx >= 0) {
      allUsers[idx] = updatedUser;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    setCurrentUser(updatedUser);
    setEditField(null);
    toast({ title: t('settings.updated', 'Updated successfully') });
  }

  function handleAccountLifecycleSuccess() {
    logout();
    localStorage.removeItem('lokips_current_user');
    sessionStorage.clear();
    navigate('/auth');
  }

  function handleLogout() {
    if (confirm('Log out of Lokips?')) {
      logout();
      navigate('/auth');
    }
  }

  function toggleInterest(topic: string) {
    if (!currentUser) return;
    
    const interests = currentUser.interests || [];
    const newInterests = interests.includes(topic)
      ? interests.filter((t: string) => t !== topic)
      : [...interests, topic];
    
    const updatedUser = { ...currentUser, interests: newInterests };
    localStorage.setItem('lokips_current_user', JSON.stringify(updatedUser));
    
    // Update in allUsers
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = allUsers.findIndex((u: any) => u.id === updatedUser.id);
    if (idx >= 0) {
      allUsers[idx] = updatedUser;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    setCurrentUser(updatedUser);
  }

  function addMutedWord() {
    if (!newMutedWord.trim()) return;
    
    const updated = [...mutedWords, newMutedWord.trim()];
    setMutedWords(updated);
    localStorage.setItem('lokips_muted_words', JSON.stringify(updated));
    setNewMutedWord('');
    toast({ title: t('settings.word_muted', 'Word muted') });
  }

  function removeMutedWord(word: string) {
    const updated = mutedWords.filter(w => w !== word);
    setMutedWords(updated);
    localStorage.setItem('lokips_muted_words', JSON.stringify(updated));
    toast({ title: t('settings.word_unmuted', 'Word unmuted') });
  }

  async function unblockUser(userId: string) {
    const ok = await unblockViaContext(userId);
    if (ok) toast({ title: t('settings.user_unblocked', 'User unblocked') });
    else toast({ title: t('settings.could_not_unblock', 'Could not unblock'), variant: 'destructive' });
  }

  async function unmuteUser(userId: string) {
    try {
      await unmuteUserApi(userId);
      setMutedUsers((prev) => prev.filter((u) => u.id !== userId));
      toast({ title: t('settings.user_unmuted', 'User unmuted') });
    } catch (e) {
      toast({
        title: t('settings.could_not_unmute', 'Could not unmute'),
        description: apiErrorMessage(e),
        variant: 'destructive',
      });
    }
  }

  if (!currentUser) {
    return <div style={{ padding: 20, textAlign: 'center' }}>Loading...</div>;
  }

  const categories = [
    { id: 'account', label: t('settings.account', 'Account'), icon: SettingsIcon },
    { id: 'language', label: t('settings.language', 'Language'), icon: Globe },
    { id: 'privacy', label: t('settings.privacy_safety', 'Privacy & Safety'), icon: Shield },
    { id: 'notifications', label: t('settings.notification_prefs', 'Notification Preferences'), icon: Bell },
    { id: 'content', label: t('settings.content_prefs', 'Content Preferences'), icon: Eye },
    { id: 'blocked', label: t('settings.blocked_muted', 'Blocked & Muted'), icon: Users },
    { id: 'about', label: t('settings.about', 'About'), icon: Shield },
  ];

  const editBtnStyle = {
    padding: '6px 14px',
    borderRadius: 9999,
    border: '1px solid #1D9BF0',
    color: '#1D9BF0',
    background: '#FFFFFF',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  };

  const renderLanguageSection = () => (
    <div className="py-4 border-b border-border">
      <div className="font-semibold text-foreground text-lg mb-1">{t('settings.language', 'Language')}</div>
      <div className="text-sm text-muted-foreground mb-4">{t('settings.select_language', 'Select your preferred language')}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
        {supportedLanguages.map((langOpt) => {
          const isSelected = language === langOpt.code;
          return (
            <button
              key={langOpt.code}
              type="button"
              onClick={async () => {
                // Applied locally first so the interface switches instantly,
                // then saved to the account so it follows the user to their
                // phone (migration 054 + PATCH /users/me).
                setLanguage(langOpt.code);
                /**
                 * Bound to the language being CHOSEN, not to `t`.
                 *
                 * `t` comes from this render's closure, and `setLanguage` has
                 * not re-rendered yet, so `t(...)` here still resolves in the
                 * OLD language: picking Telugu while on Bengali confirmed it
                 * in Bengali. The confirmation has to speak the language the
                 * person just asked for.
                 */
                const inNewLanguage = (key: string, fallback: string) =>
                  translate(langOpt.code, key, fallback);
                if (!user) {
                  toast({ title: inNewLanguage('settings.language_saved', 'Language updated') });
                  return;
                }
                try {
                  await updateProfile({ language: langOpt.code });
                  toast({ title: inNewLanguage('settings.language_saved', 'Language updated') });
                } catch {
                  // Never claim it synced when it did not. The interface is
                  // already in the new language on this device; what failed is
                  // only the part that carries it to other devices, and saying
                  // so is the difference between a retry and a silent loss.
                  toast({
                    title: inNewLanguage(
                      'settings.language_local_only',
                      'Language changed on this device only',
                    ),
                    description: inNewLanguage(
                      'settings.language_sync_failed',
                      "We couldn't save it to your account. It may not carry over to your other devices.",
                    ),
                    variant: 'destructive',
                  });
                }
              }}
              className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-all ${
                isSelected
                  ? 'border-primary bg-primary/10 font-bold text-primary shadow-sm ring-1 ring-primary'
                  : 'border-border hover:bg-muted/50 text-foreground'
              }`}
            >
              <div>
                <div className="text-base leading-normal">{langOpt.nativeLabel}</div>
                <div className="text-xs text-muted-foreground">{langOpt.englishLabel}</div>
              </div>
              {isSelected && <span className="text-primary font-bold text-lg">✓</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
    <div className="min-h-screen bg-background">
      <SEO 
        title="Settings & Privacy"
        description="Manage your account settings, privacy preferences, and customize your Lokips experience."
        keywords="settings, privacy, account management, notifications, security, preferences"
      />

      {/* Header */}
      <div className="sticky top-0 lg:top-0 z-20 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="p-4 flex items-center gap-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-muted rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold">{t('settings.title', 'Settings & Privacy')}</h1>
          </div>
        </div>
      </div>

      {/* Layout */}
      <div className="settings-layout flex flex-col lg:flex-row max-w-6xl mx-auto">
        
        {/* Categories - Left Panel (Desktop) / Top Tabs (Mobile) */}
        <div className="settings-categories lg:w-64 lg:border-r border-border lg:min-h-screen lg:sticky lg:top-16">
          <div className="lg:p-4 flex lg:flex-col overflow-x-auto lg:overflow-x-visible">
            {categories.map(cat => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`flex items-center gap-3 px-4 py-3 lg:w-full rounded-lg transition-colors flex-shrink-0 ${
                    activeCategory === cat.id
                      ? 'bg-primary/10 font-semibold text-primary'
                      : 'hover:bg-muted text-foreground'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-sm lg:text-base leading-normal">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content - Right Panel */}
        <div className="settings-content flex-1 p-4 lg:p-8">
          
          {/* CATEGORY: LANGUAGE */}
          {activeCategory === 'language' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>{t('settings.language', 'Language')}</h2>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
                {t('settings.select_language', 'Select your preferred language')}
              </p>
              {renderLanguageSection()}
            </div>
          )}

          {/* CATEGORY 1: ACCOUNT */}
          {activeCategory === 'account' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>{t('settings.account', 'Account')}</h2>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
                {t('settings.account_desc', 'Manage your account information and login details.')}
              </p>

              {/* Language inside Account as well */}
              {renderLanguageSection()}

              {/* Username - Cannot be edited */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>{t('settings.username', 'Username')}</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      @{currentUser.username}
                    </div>
                    <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                      {t('settings.username_fixed', 'Username cannot be changed')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Display Name */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>{t('settings.display_name', 'Display Name')}</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      {editField === 'name' ? (
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSaveField('name', editValue)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: '1px solid #1D9BF0',
                            fontSize: 14,
                            width: 200,
                          }}
                          autoFocus
                        />
                      ) : (
                        currentUser.name
                      )}
                    </div>
                  </div>
                  {editField === 'name' ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => setEditField(null)} style={{ ...editBtnStyle, color: '#536471', borderColor: '#CFD9DE' }}>
                        Cancel
                      </button>
                      <button onClick={() => handleSaveField('name', editValue)} style={editBtnStyle}>
                        Save
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => { setEditField('name'); setEditValue(currentUser.name); }} style={editBtnStyle}>
                      Edit
                    </button>
                  )}
                </div>
              </div>

              {/* Email - Cannot be edited */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>{t('settings.email', 'Email')}</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      {currentUser.email || 'Not set'}
                    </div>
                    <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                      {t('settings.email_fixed', 'Email cannot be changed once linked')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Phone with Verification */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>{t('settings.phone', 'Phone')}</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      {currentUser.phone || 'Not set'}
                      {currentUser.phoneVerified && (
                        <span style={{ color: '#1D9BF0', marginLeft: 6, display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                            <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                            <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          {t('settings.verified', 'Verified')}
                        </span>
                      )}
                    </div>
                    {!currentUser.phoneVerified && (
                      <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                        {t('settings.verify_phone', 'Verify your phone to secure your account')}
                      </div>
                    )}
                  </div>
                  {!currentUser.phoneVerified && (
                    <button onClick={() => setShowPhoneVerify(true)} style={{
                      padding: '6px 16px', borderRadius: 9999,
                      background: '#1D9BF0', color: '#FFFFFF',
                      fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer',
                    }}>
                      {t('settings.verify', 'Verify')}
                    </button>
                  )}
                </div>
              </div>

              {/* Password */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>{t('settings.password', 'Password')}</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      ••••••••
                    </div>
                  </div>
                  <button onClick={() => setShowChangePassword(true)} style={editBtnStyle}>
                    {t('settings.change', 'Change')}
                  </button>
                </div>
              </div>

              {/* Deactivate / Delete */}
              <div style={{ marginTop: 32, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                  onClick={() => setLifecycleModal('deactivate')}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 9999,
                    border: '1px solid #CFD9DE',
                    color: '#0F1419',
                    background: '#FFFFFF',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('settings.deactivate_account', 'Deactivate account')}
                </button>
                <button
                  onClick={() => setLifecycleModal('delete')}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 9999,
                    border: '1px solid #F4212E',
                    color: '#F4212E',
                    background: '#FFFFFF',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('settings.delete_account', 'Delete account')}
                </button>
              </div>
            </div>
          )}

          {/* CATEGORY 2: PRIVACY */}
          {activeCategory === 'privacy' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>{t('settings.privacy_safety', 'Privacy & Safety')}</h2>
              
              <PrivateAccountToggle />
              <SearchVisibilityToggle />

              <WhoCanMessageSelect />

              <SettingToggle
                label="Discoverability"
                description="Let others find you by email or phone"
                settingKey="discoverability"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Show location in posts"
                description="Add location information to your posts"
                settingKey="showLocation"
                defaultValue={false}
              />
            </div>
          )}

          {/* CATEGORY 3: NOTIFICATIONS */}
          {activeCategory === 'notifications' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>{t('settings.notification_prefs', 'Notification Preferences')}</h2>
              
              <SettingToggle
                label="Push notifications"
                description="Receive push notifications on this device"
                settingKey="pushNotifications"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Email notifications"
                description="Receive email updates about your activity"
                settingKey="emailNotifications"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Likes"
                description="Notify when someone likes your post"
                settingKey="notifyLikes"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Replies"
                description="Notify when someone replies to your post"
                settingKey="notifyComments"
                defaultValue={true}
              />
              
              <SettingToggle
                label="New followers"
                description="Notify when someone follows you"
                settingKey="notifyFollowers"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Mentions"
                description="Notify when someone mentions you"
                settingKey="notifyMentions"
                defaultValue={true}
              />
              
              <SettingToggle
                label="Direct messages"
                description="Notify when you receive a message"
                settingKey="notifyMessages"
                defaultValue={true}
              />
            </div>
          )}

          {/* CATEGORY 4: CONTENT */}
          {activeCategory === 'content' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>{t('settings.content_prefs', 'Content Preferences')}</h2>
              
              {/* Interests */}
              <div style={{ marginBottom: 32 }}>
                <div style={{ fontWeight: 600, fontSize: 16, color: '#0F1419', marginBottom: 8 }}>{t('settings.your_interests', 'Your Interests')}</div>
                <div style={{ fontSize: 13, color: '#536471', marginBottom: 12 }}>
                  {t('settings.interests_desc', 'These are used to personalize your feed. Tap to add/remove.')}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {ALL_TOPICS.map(topic => {
                    const isSelected = currentUser.interests?.includes(topic);
                    return (
                      <button
                        key={topic}
                        onClick={() => toggleInterest(topic)}
                        style={{
                          padding: '6px 14px',
                          borderRadius: 9999,
                          fontSize: 13,
                          fontWeight: 500,
                          background: isSelected ? '#1D9BF0' : '#FFFFFF',
                          color: isSelected ? '#FFFFFF' : '#0F1419',
                          border: `1px solid ${isSelected ? '#1D9BF0' : '#CFD9DE'}`,
                          cursor: 'pointer',
                        }}
                      >
                        {topic}
                      </button>
                    );
                  })}
                </div>
              </div>
              
              <SettingToggle
                label="Sensitive content"
                description="Show posts that may contain sensitive content"
                settingKey="showSensitive"
                defaultValue={false}
              />
              
              {/* Muted Words */}
              <div style={{ marginTop: 32 }}>
                <div style={{ fontWeight: 600, fontSize: 16, color: '#0F1419', marginBottom: 8 }}>{t('settings.muted_words', 'Muted Words')}</div>
                <div style={{ fontSize: 13, color: '#536471', marginBottom: 12 }}>
                  {t('settings.muted_words_desc', "Posts containing these words won't appear in your feed.")}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {mutedWords.map(word => (
                    <div
                      key={word}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 9999,
                        background: '#EFF3F4',
                        color: '#0F1419',
                        fontSize: 13,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {word}
                      <button
                        onClick={() => removeMutedWord(word)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#536471',
                          cursor: 'pointer',
                          fontSize: 14,
                          padding: 0,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    value={newMutedWord}
                    onChange={(e) => setNewMutedWord(e.target.value)}
                    placeholder={t('settings.add_word', 'Add a word...')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid #CFD9DE',
                      fontSize: 14,
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && addMutedWord()}
                  />
                  <button
                    onClick={addMutedWord}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      background: '#1D9BF0',
                      color: '#FFFFFF',
                      border: 'none',
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {t('common.add', 'Add')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* CATEGORY 5: BLOCKED */}
          {activeCategory === 'blocked' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>{t('settings.blocked_muted', 'Blocked & Muted')}</h2>
              
              {/* Blocked Users */}
              <div style={{ marginBottom: 32 }}>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 16 }}>{t('settings.blocked_accounts', 'Blocked Accounts')}</h3>
                {blockedUsers.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {blockedUsers.map(user => (
                      <div
                        key={user.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 12,
                          border: '1px solid #EFF3F4',
                          borderRadius: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: '50%',
                              background: '#1D9BF0',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 600,
                            }}
                          >
                            {(user.name || '?')[0]}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: '#0F1419', fontSize: 15 }}>{user.name}</div>
                            <div style={{ fontSize: 13, color: '#536471' }}>@{user.username}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => unblockUser(user.id)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 9999,
                            border: '1px solid #F4212E',
                            color: '#F4212E',
                            background: '#FFFFFF',
                            fontSize: 13,
                            cursor: 'pointer',
                          }}
                        >
                          {t('settings.unblock', 'Unblock')}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: '#536471' }}>
                    {t('settings.no_blocked', 'No blocked accounts.')}
                  </div>
                )}
              </div>
              
              {/* Muted Users */}
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 16 }}>{t('settings.muted_accounts', 'Muted Accounts')}</h3>
                {mutedUsers.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {mutedUsers.map(user => (
                      <div
                        key={user.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: 12,
                          border: '1px solid #EFF3F4',
                          borderRadius: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: '50%',
                              background: '#1D9BF0',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 600,
                            }}
                          >
                            {(user.name || '?')[0]}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: '#0F1419', fontSize: 15 }}>{user.name}</div>
                            <div style={{ fontSize: 13, color: '#536471' }}>@{user.username}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => unmuteUser(user.id)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 9999,
                            border: '1px solid #CFD9DE',
                            color: '#0F1419',
                            background: '#FFFFFF',
                            fontSize: 13,
                            cursor: 'pointer',
                          }}
                        >
                          {t('settings.unmute', 'Unmute')}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: '#536471' }}>
                    {t('settings.no_muted', 'No muted accounts.')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CATEGORY 6: ABOUT */}
          {activeCategory === 'about' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>{t('settings.about', 'About')}</h2>
              
              <div style={{ textAlign: 'center', padding: '32px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{width:64,height:64,borderRadius:'50%',overflow:'hidden',margin:'0 auto 8px'}}>
                  <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#0F1419', marginBottom: 4 }}>Lokips</div>
                <div style={{ fontSize: 14, color: '#536471' }}>{t('settings.version', 'Version 1.0.0 (Beta)')}</div>
              </div>
              
              {[
                { label: 'Terms of Service', action: () => window.open('https://about.lokips.com', '_blank') },
                { label: 'Privacy Policy', action: () => window.open('https://about.lokips.com', '_blank') },
                { label: 'Community Guidelines', action: () => window.open('https://about.lokips.com', '_blank') },
                { label: t('nav.help_centre', 'Help Centre'), path: '/help' },
                { label: t('help.contact_support', 'Contact Support'), path: '/contact-support' },
              ].map(item => (
                <button
                  key={item.label}
                  onClick={() => item.path ? navigate(item.path) : item.action?.()}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    padding: '14px 0',
                    border: 'none',
                    borderBottom: '1px solid #EFF3F4',
                    background: 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 15,
                    color: '#0F1419',
                  }}
                >
                  {item.label}
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </button>
              ))}
              
              {/* Logout */}
              <div style={{ marginTop: 32 }}>
                <button
                  onClick={handleLogout}
                  style={{
                    width: '100%',
                    padding: '12px 20px',
                    borderRadius: 9999,
                    border: '1px solid #F4212E',
                    color: '#F4212E',
                    background: '#FFFFFF',
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('settings.log_out', 'Log out')} @{currentUser.username}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    
    {/* Phone Verification Modal */}
    {showPhoneVerify && <PhoneVerifyModal onClose={() => setShowPhoneVerify(false)} />}
    
    {/* Change Password Modal */}
    {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}

    {/* Deactivate / Delete Account Modal */}
    {lifecycleModal && (
      <AccountLifecycleModal
        mode={lifecycleModal}
        onClose={() => setLifecycleModal(null)}
        onSuccess={handleAccountLifecycleSuccess}
      />
    )}
  </>
  );
}
