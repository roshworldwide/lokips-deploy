import React, { useState, useEffect, useRef } from 'react';
import { openLegal } from '@/lib/legalLinks';
import { useNavigate } from 'react-router-dom';
import { apiDelete, apiErrorMessage } from '@/lib/apiClient';
import {
  BlockedUser,
  fetchBlockedUsers,
  fetchMutedUsers,
  unblockUserApi,
  unmuteUserApi,
} from '@/lib/api/blocks';
import { useAuth } from '@/hooks/useAuth';
import { useBlocks } from '@/contexts/BlocksContext';
import { useToast } from '@/hooks/use-toast';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import {
  DeactivateAccountModal,
  DeleteAccountModal,
  formatLifecycleDate,
} from '@/components/AccountLifecycleModals';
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
  const { user, logout } = useAuth();
  const { toast } = useToast();
  
  // Deep-linkable: /settings?section=privacy jumps straight to Blocked accounts
  // (the profile's red "Unblock" banner button lands here).
  const [activeCategory, setActiveCategory] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.hash.split('?')[1] || window.location.search);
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
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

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
    toast({ title: 'Updated successfully' });
  }

  /** Shared exit after either danger-zone action: the server has already
   *  revoked every session, so the client just clears local state. */
  function finishAccountAction(message: string) {
    toast({ title: message });
    logout();
    localStorage.removeItem('lokips_current_user');
    sessionStorage.clear();
    navigate('/');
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
    toast({ title: 'Word muted' });
  }

  function removeMutedWord(word: string) {
    const updated = mutedWords.filter(w => w !== word);
    setMutedWords(updated);
    localStorage.setItem('lokips_muted_words', JSON.stringify(updated));
    toast({ title: 'Word unmuted' });
  }

  async function unblockUser(userId: string) {
    const ok = await unblockViaContext(userId);
    if (ok) toast({ title: 'User unblocked' });
    else toast({ title: 'Could not unblock', variant: 'destructive' });
  }

  async function unmuteUser(userId: string) {
    try {
      await unmuteUserApi(userId);
      setMutedUsers((prev) => prev.filter((u) => u.id !== userId));
      toast({ title: 'User unmuted' });
    } catch (e) {
      toast({ title: 'Could not unmute', description: apiErrorMessage(e), variant: 'destructive' });
    }
  }

  if (!currentUser) {
    return <div style={{ padding: 20, textAlign: 'center' }}>Loading...</div>;
  }

  const categories = [
    { id: 'account', label: 'Account', icon: SettingsIcon },
    { id: 'privacy', label: 'Privacy', icon: Shield },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'content', label: 'Content', icon: Eye },
    { id: 'blocked', label: 'Blocked', icon: Users },
    { id: 'about', label: 'About', icon: Globe },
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

  return (
    <>
    <div className="min-h-screen bg-background">
      <SEO 
        title="Settings & Privacy"
        description="Manage your account settings, privacy preferences, and customize your Lokips experience."
        keywords="settings, privacy, account management, notifications, security, preferences"
        canonical={`${window.location.origin}/settings`}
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
            <h1 className="text-xl font-bold">Settings & Privacy</h1>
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
                  <span className="text-sm lg:text-base">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content - Right Panel */}
        <div className="settings-content flex-1 p-4 lg:p-8">
          
          {/* CATEGORY 1: ACCOUNT */}
          {activeCategory === 'account' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>Account</h2>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
                Manage your account information and login details.
              </p>

              {/* Username - Cannot be edited */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>Username</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      @{currentUser.username}
                    </div>
                    <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                      Username cannot be changed
                    </div>
                  </div>
                </div>
              </div>

              {/* Display Name */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>Display Name</div>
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
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>Email</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      {currentUser.email || 'Not set'}
                    </div>
                    <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                      Email cannot be changed once linked
                    </div>
                  </div>
                </div>
              </div>

              {/* Phone with Verification */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>Phone</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      {currentUser.phone || 'Not set'}
                      {currentUser.phoneVerified && (
                        <span style={{ color: '#1D9BF0', marginLeft: 6, display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                            <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                            <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          Verified
                        </span>
                      )}
                    </div>
                    {!currentUser.phoneVerified && (
                      <div style={{ fontSize: 12, color: '#8899A6', marginTop: 4 }}>
                        Verify your phone to secure your account
                      </div>
                    )}
                  </div>
                  {!currentUser.phoneVerified && (
                    <button onClick={() => setShowPhoneVerify(true)} style={{
                      padding: '6px 16px', borderRadius: 9999,
                      background: '#1D9BF0', color: '#FFFFFF',
                      fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer',
                    }}>
                      Verify
                    </button>
                  )}
                </div>
              </div>

              {/* Password */}
              <div style={{ padding: '14px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#0F1419', fontSize: 15 }}>Password</div>
                    <div style={{ fontSize: 14, color: '#536471', marginTop: 4 }}>
                      ••••••••
                    </div>
                  </div>
                  <button onClick={() => setShowChangePassword(true)} style={editBtnStyle}>
                    Change
                  </button>
                </div>
              </div>

              {/* Danger Zone (client spec 2026-08-24). This was ONE button
                  labelled "Deactivate your account" that actually called
                  DELETE /users/me behind a browser confirm() — irreversible,
                  with no reason and no password. Same position, real actions. */}
              <div style={{
                marginTop: 40, padding: 20, borderRadius: 12,
                border: '1px solid rgba(239, 68, 68, 0.2)',
                background: 'rgba(239, 68, 68, 0.02)',
              }}>
                <p style={{
                  fontSize: 12, fontWeight: 700, textTransform: 'uppercase',
                  letterSpacing: 1.5, color: '#EF4444', marginBottom: 12,
                }}>Danger Zone</p>

                <button
                  onClick={() => setShowDeactivateModal(true)}
                  style={{
                    width: '100%', padding: '12px 16px', minHeight: 44, borderRadius: 10,
                    background: 'transparent', border: '1px solid rgba(255, 165, 0, 0.4)',
                    color: '#FFA500', fontSize: 14, fontWeight: 600,
                    cursor: 'pointer', marginBottom: 10, textAlign: 'left',
                  }}
                >
                  Deactivate Account
                  <p style={{ fontSize: 11, opacity: 0.7, margin: '4px 0 0', fontWeight: 400 }}>
                    Temporarily hide your account. Reactivate anytime.
                  </p>
                </button>

                <button
                  onClick={() => setShowDeleteModal(true)}
                  style={{
                    width: '100%', padding: '12px 16px', minHeight: 44, borderRadius: 10,
                    background: 'transparent', border: '1px solid rgba(239, 68, 68, 0.4)',
                    color: '#EF4444', fontSize: 14, fontWeight: 600,
                    cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  Delete Account
                  <p style={{ fontSize: 11, opacity: 0.7, margin: '4px 0 0', fontWeight: 400 }}>
                    Permanently delete after 31-day grace period.
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* CATEGORY 2: PRIVACY */}
          {activeCategory === 'privacy' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>Privacy & Safety</h2>
              
              <PrivateAccountToggle />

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
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>Notification Preferences</h2>
              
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
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>Content Preferences</h2>
              
              {/* Interests */}
              <div style={{ marginBottom: 32 }}>
                <div style={{ fontWeight: 600, fontSize: 16, color: '#0F1419', marginBottom: 8 }}>Your Interests</div>
                <div style={{ fontSize: 13, color: '#536471', marginBottom: 12 }}>
                  These are used to personalize your feed. Tap to add/remove.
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
                <div style={{ fontWeight: 600, fontSize: 16, color: '#0F1419', marginBottom: 8 }}>Muted Words</div>
                <div style={{ fontSize: 13, color: '#536471', marginBottom: 12 }}>
                  Posts containing these words won't appear in your feed.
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
                    placeholder="Add a word..."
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
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* CATEGORY 5: BLOCKED */}
          {activeCategory === 'blocked' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>Blocked & Muted</h2>
              
              {/* Blocked Users */}
              <div style={{ marginBottom: 32 }}>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 16 }}>Blocked Accounts</h3>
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
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: '#536471' }}>
                    No blocked accounts.
                  </div>
                )}
              </div>
              
              {/* Muted Users */}
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 16 }}>Muted Accounts</h3>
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
                          Unmute
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: '#536471' }}>
                    No muted accounts.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CATEGORY 6: ABOUT */}
          {activeCategory === 'about' && (
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 24 }}>About</h2>
              
              <div style={{ textAlign: 'center', padding: '32px 0', borderBottom: '1px solid #EFF3F4' }}>
                <div style={{width:64,height:64,borderRadius:'50%',overflow:'hidden',margin:'0 auto 8px'}}>
                  <img src="/lokips-logo.jpg" alt="Lokips" style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale(1.2)',transformOrigin:'center',display:'block'}} />
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#0F1419', marginBottom: 4 }}>Lokips</div>
                <div style={{ fontSize: 14, color: '#536471' }}>Version 1.0.0 (Beta)</div>
              </div>
              
              {[
                { label: 'Terms of Service', action: () => openLegal('terms') },
                { label: 'Privacy Policy', action: () => openLegal('privacy') },
                { label: 'Community Guidelines', action: () => openLegal('guidelines') },
                { label: 'Help Centre', path: '/help' },
                { label: 'Contact Support', path: '/contact-support' },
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
                  Log out @{currentUser.username}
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
    {showDeactivateModal && (
      <DeactivateAccountModal
        onClose={() => setShowDeactivateModal(false)}
        onDone={() => {
          setShowDeactivateModal(false);
          finishAccountAction('Account deactivated. Log in anytime to restore.');
        }}
      />
    )}
    {showDeleteModal && (
      <DeleteAccountModal
        onClose={() => setShowDeleteModal(false)}
        onDone={(scheduledAt) => {
          setShowDeleteModal(false);
          finishAccountAction(
            scheduledAt
              ? `Account scheduled for deletion on ${formatLifecycleDate(scheduledAt)}. Log in before then to cancel.`
              : 'Account scheduled for deletion. Log in before then to cancel.',
          );
        }}
      />
    )}
  </>
  );
}
