import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Upload, Globe, Lock, X, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEO } from '@/components/SEO';
import { ROUTE_PATHS } from '@/lib/index';
import { createClub } from '@/lib/api/clubs';
import { apiErrorMessage } from '@/lib/apiClient';

const categories = [
  'Technology',
  'Business',
  'Art',
  'Finance',
  'Gaming',
  'Sports',
  'Entertainment',
  'Science',
  'Education',
  'Health',
  'Travel',
  'Food',
  'Music',
  'Other'
];

const locations = [
  'Global',
  'Asia',
  'Europe',
  'North America',
  'South America',
  'Africa',
  'Oceania'
];

// Validation functions
const validateClubName = (name: string) => {
  const trimmed = name.trim();
  
  if (trimmed.length < 3 || trimmed.length > 50) {
    return { valid: false, message: 'Club name must be 3-50 characters.' };
  }
  
  // Block disallowed special characters
  const disallowed = /[@#$%^*!?\/\\|{}\[\]()=+~`<>:;"]/;
  if (disallowed.test(trimmed)) {
    return { valid: false, message: 'Club name contains invalid characters. Special characters like @, #, $, etc. are not allowed.' };
  }
  
  // Cannot be only numbers
  if (/^\d+$/.test(trimmed)) {
    return { valid: false, message: 'Club name cannot be only numbers.' };
  }
  
  return { valid: true, message: '' };
};

const validateClubId = (clubId: string) => {
  const regex = /^[a-z][a-z0-9_-]{2,29}$/;
  
  if (!regex.test(clubId)) {
    return { 
      valid: false, 
      message: 'Club ID must be 3-30 characters. Only lowercase letters, numbers, underscores, and hyphens allowed. Must start with a letter.' 
    };
  }
  
  return { valid: true, message: '' };
};

const generateClubId = (clubName: string) => {
  return clubName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 30);
};

const validateRules = (rules: string) => {
  const trimmed = rules.trim();
  if (trimmed.length < 20) {
    return { valid: false, message: 'Club rules must be at least 20 characters. Set clear guidelines for your community.' };
  }
  if (trimmed.length > 1000) {
    return { valid: false, message: 'Club rules cannot exceed 1000 characters.' };
  }
  return { valid: true, message: '' };
};

export default function CreateClub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  
  // Form state
  const [clubName, setClubName] = useState('');
  const [clubId, setClubId] = useState('');
  const [clubIdTouched, setClubIdTouched] = useState(false);
  const [clubIdChecking, setClubIdChecking] = useState(false);
  const [clubIdAvailable, setClubIdAvailable] = useState<boolean | null>(null);
  const [clubIdSuggestions, setClubIdSuggestions] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [rules, setRules] = useState('');
  const [location, setLocation] = useState('Global');
  const [website, setWebsite] = useState('');
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);
  const [showToast, setShowToast] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [createdClubId, setCreatedClubId] = useState<string>('');

  // Auto-generate club ID from club name
  useEffect(() => {
    if (clubName && !clubIdTouched) {
      const generated = generateClubId(clubName);
      if (generated) {
        setClubId(generated);
      }
    }
  }, [clubName, clubIdTouched]);

  // Check club ID availability (debounced)
  useEffect(() => {
    if (!clubId || !validateClubId(clubId).valid) {
      setClubIdAvailable(null);
      return;
    }

    setClubIdChecking(true);
    const timer = setTimeout(() => {
      checkClubIdAvailability(clubId);
    }, 500);

    return () => clearTimeout(timer);
  }, [clubId]);

  // Auto-redirect after success modal is shown
  useEffect(() => {
    if (showSuccessModal && createdClubId) {
      const redirectTimer = setTimeout(() => {
        navigate(`/club/${createdClubId}`);
      }, 3000);

      return () => clearTimeout(redirectTimer);
    }
  }, [showSuccessModal, createdClubId, navigate]);


  const checkClubIdAvailability = async (id: string) => {
    // Simulate API call - check localStorage for existing clubs
    const existingClubs = JSON.parse(localStorage.getItem('lokips_clubs') || '[]');
    const exists = existingClubs.some((club: any) => club.id === id);
    
    setClubIdChecking(false);
    
    if (exists) {
      setClubIdAvailable(false);
      setClubIdSuggestions([
        `${id}-${Math.floor(Math.random() * 99)}`,
        `${id}-hub`,
        `${id}-official`
      ]);
    } else {
      setClubIdAvailable(true);
      setClubIdSuggestions([]);
    }
  };

  // Check if form has data
  const hasFormData = clubName || description || category || tags.length > 0 || avatar || banner || rules || website;

  // Validate form
  const clubNameValid = validateClubName(clubName).valid;
  const clubIdValid = validateClubId(clubId).valid;
  const descriptionValid = description.trim().length >= 1 && description.trim().length <= 500;
  const categoryValid = category !== '';
  const rulesValid = validateRules(rules).valid;
  
  const isFormValid = 
    clubNameValid &&
    clubIdValid &&
    clubIdAvailable === true &&
    descriptionValid &&
    categoryValid &&
    rulesValid;

  const handleClubNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value.length <= 50) {
      setClubName(value);
    }
  };

  const handleClubIdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setClubIdTouched(true);
    const value = e.target.value.toLowerCase();
    setClubId(value);
  };

  const handleDescriptionChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    
    if (text.length > 500) {
      if (!showToast) {
        setShowToast('Character limit reached. Maximum 500 characters allowed.');
        setTimeout(() => setShowToast(null), 3000);
      }
      return;
    }
    
    setDescription(text);
  };

  const handleTagInput = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      let tag = tagInput.trim().replace(',', '');
      
      if (!tag) return;
      
      // Auto-add # if missing
      if (!tag.startsWith('#')) tag = '#' + tag;
      
      // Remove special chars from tag (only alphanumeric + underscore allowed after #)
      tag = '#' + tag.substring(1).replace(/[^a-zA-Z0-9_]/g, '');
      
      if (tag.length < 3) {
        setShowToast('Tag must be at least 2 characters (excluding #).');
        setTimeout(() => setShowToast(null), 3000);
        return;
      }
      
      if (tags.length >= 5) {
        setShowToast('Maximum 5 tags allowed.');
        setTimeout(() => setShowToast(null), 3000);
        return;
      }
      
      if (tags.includes(tag)) {
        setShowToast('Tag already added.');
        setTimeout(() => setShowToast(null), 3000);
        return;
      }
      
      setTags([...tags, tag]);
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter(tag => tag !== tagToRemove));
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAvatar(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setBanner(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCancel = () => {
    if (hasFormData) {
      setShowDiscardDialog(true);
    } else {
      navigate(ROUTE_PATHS.CLUBS);
    }
  };

  const handleDiscard = () => {
    navigate(ROUTE_PATHS.CLUBS);
  };

  const handleKeepEditing = () => {
    setShowDiscardDialog(false);
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleCreateClub = async () => {
    if (!isFormValid || isSubmitting) return;
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const newClub = await createClub({
        name: clubName,
        description: description || '',
        category: category || undefined,
        isPrivate: visibility === 'private',
        requiresApproval: visibility === 'private',
        avatar: avatar || undefined,
        banner: banner || undefined,
        tags: tags.map((t) => t.replace(/^#/, '')),
      });

      setCreatedClubId(newClub.id);
      setShowSuccessModal(true);
    } catch (err) {
      setSubmitError(apiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const getCharCountClass = (current: number, max: number) => {
    const percentage = (current / max) * 100;
    if (percentage >= 100) return 'text-red-500 font-bold';
    if (percentage >= 90) return 'text-red-500';
    if (percentage >= 80) return 'text-yellow-500';
    return 'text-muted-foreground';
  };

  return (
    <>
      <SEO 
        title="Create Club - Lokips"
        description="Create your own club and build a community"
      />

      <div className="min-h-screen bg-background">
        <div className="create-club-page">
          {/* Back button */}
          <button
            onClick={() => navigate(ROUTE_PATHS.CLUBS)}
            className="create-club-back"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Clubs</span>
          </button>

          {/* Header */}
          <div className="mb-8">
            <h1 className="create-club-title">Create Your Club</h1>
            <p className="create-club-subtitle">Build a community around your passion</p>
          </div>

          {/* STEP 1: Basic Information */}
          <div className="create-club-section">
            <h2 className="section-title">STEP 1: Basic Information</h2>

            <div className="mb-5">
              <label className="form-label">
                Club Name <span className="required">*</span>
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Enter club name"
                value={clubName}
                onChange={handleClubNameChange}
                maxLength={50}
              />
              <div className={`char-count ${getCharCountClass(clubName.length, 50)}`}>
                {clubName.length}/50 characters
              </div>
              {clubName && !validateClubName(clubName).valid && (
                <div className="text-red-500 text-xs mt-1">
                  {validateClubName(clubName).message}
                </div>
              )}
            </div>

            <div className="mb-5">
              <label className="form-label">
                Club ID <span className="required">*</span> <span className="text-xs text-muted-foreground">(unique, cannot be changed later)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-lg">@</span>
                <div className="flex-1">
                  <input
                    type="text"
                    className="form-input"
                    placeholder="club-id"
                    value={clubId}
                    onChange={handleClubIdChange}
                    maxLength={30}
                  />
                </div>
              </div>
              {clubId && (
                <div className="mt-2">
                  {clubIdChecking && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Checking availability...</span>
                    </div>
                  )}
                  {!clubIdChecking && !validateClubId(clubId).valid && (
                    <div className="text-red-500 text-xs">
                      {validateClubId(clubId).message}
                    </div>
                  )}
                  {!clubIdChecking && validateClubId(clubId).valid && clubIdAvailable === true && (
                    <div className="flex items-center gap-2 text-sm text-primary">
                      <Check className="w-4 h-4" />
                      <span>Available</span>
                    </div>
                  )}
                  {!clubIdChecking && validateClubId(clubId).valid && clubIdAvailable === false && (
                    <div>
                      <div className="flex items-center gap-2 text-sm text-red-500 mb-1">
                        <X className="w-4 h-4" />
                        <span>Already taken. Try:</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {clubIdSuggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            onClick={() => {
                              setClubId(suggestion);
                              setClubIdTouched(true);
                            }}
                            className="text-xs text-primary hover:underline"
                          >
                            @{suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mb-5">
              <label className="form-label">
                Description <span className="required">*</span>
              </label>
              <textarea
                className="form-textarea"
                placeholder="Describe your club's purpose and what members can expect..."
                value={description}
                onChange={handleDescriptionChange}
                maxLength={500}
              />
              <div className={`char-count ${getCharCountClass(description.length, 500)}`}>
                {description.length}/500 characters
              </div>
            </div>

            <div className="mb-5">
              <label className="form-label">
                Category <span className="required">*</span>
              </label>
              <select
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Select a category</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label">
                Tags (optional) <span className="text-xs text-muted-foreground">— max 5 tags</span>
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Type a tag and press Enter..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagInput}
              />
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-3 py-1 bg-primary/10 text-primary rounded-full text-sm"
                    >
                      {tag}
                      <button
                        onClick={() => removeTag(tag)}
                        className="hover:bg-primary/20 rounded-full p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* STEP 2: Club Appearance */}
          <div className="create-club-section">
            <h2 className="section-title">STEP 2: Club Appearance</h2>

            <div className="mb-6">
              <label className="form-label">Club Avatar</label>
              <div className="flex items-center gap-4">
                <input
                  type="file"
                  id="avatar-upload"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <label htmlFor="avatar-upload" className="avatar-upload">
                  {avatar ? (
                    <img src={avatar} alt="Avatar" className="w-full h-full object-cover rounded-full" />
                  ) : (
                    <Upload className="w-6 h-6" />
                  )}
                </label>
                <div>
                  <p className="text-sm text-foreground mb-1">Click to upload club icon</p>
                  <p className="text-xs text-muted-foreground">Recommended: 200x200px, JPG/PNG</p>
                </div>
              </div>
            </div>

            <div>
              <label className="form-label">Banner Image</label>
              <input
                type="file"
                id="banner-upload"
                accept="image/*"
                onChange={handleBannerUpload}
                className="hidden"
              />
              <label htmlFor="banner-upload" className="banner-upload">
                {banner ? (
                  <img src={banner} alt="Banner" className="w-full h-full object-cover rounded-xl" />
                ) : (
                  <>
                    <Upload className="w-6 h-6" />
                    <span>Click to upload banner</span>
                    <span className="text-xs">Recommended: 1500x500px</span>
                  </>
                )}
              </label>
            </div>
          </div>

          {/* STEP 3: Privacy & Access */}
          <div className="create-club-section">
            <h2 className="section-title">STEP 3: Privacy & Access</h2>

            <div className="mb-6">
              <label className="form-label">Club Visibility</label>
              
              <div
                className={`radio-option ${visibility === 'public' ? 'selected' : ''}`}
                onClick={() => setVisibility('public')}
              >
                <div className="radio-circle" />
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <Globe className="w-4 h-4" />
                    <span className="radio-label">Public Club</span>
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1 ml-6">
                    <li>• Anyone can see the club page and read all posts</li>
                    <li>• Member list is only visible to Owner and Admins</li>
                    <li>• Anyone can join instantly by clicking "Join" (no approval)</li>
                    <li>• Only joined members can create posts in the club</li>
                    <li>• Non-members can see posts but CANNOT post, like, comment, or repost</li>
                  </ul>
                </div>
              </div>

              <div
                className={`radio-option ${visibility === 'private' ? 'selected' : ''}`}
                onClick={() => setVisibility('private')}
              >
                <div className="radio-circle" />
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <Lock className="w-4 h-4" />
                    <span className="radio-label">Private Club</span>
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1 ml-6">
                    <li>• Only approved members can see posts</li>
                    <li>• Member list is only visible to Owner and Admins</li>
                    <li>• Users must request to join — Owner/Admin approves or denies</li>
                    <li>• Non-members see ONLY: club name, avatar, description, member count, and a message: "This club is private. Request to join to see posts."</li>
                    <li>• Once approved, members can see posts and create posts</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* STEP 4: Rules & Guidelines */}
          <div className="create-club-section">
            <h2 className="section-title">STEP 4: Rules & Guidelines (Required)</h2>

            <div className="mb-5">
              <label className="form-label">
                Club Rules <span className="required">*</span>
              </label>
              <textarea
                className="form-textarea"
                placeholder="Set rules for your community. Example:&#10;1. Be respectful to all members&#10;2. No spam or self-promotion&#10;3. Stay on topic&#10;4. No hate speech or harassment"
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                maxLength={1000}
              />
              <div className={`char-count ${getCharCountClass(rules.length, 1000)}`}>
                {rules.length}/1000 characters
              </div>
              {rules && !validateRules(rules).valid && (
                <div className="text-red-500 text-xs mt-1">
                  {validateRules(rules).message}
                </div>
              )}
              <p className="text-xs text-muted-foreground mt-2">
                Good rules help maintain a healthy community. Include guidelines on behavior, content, and what's not allowed.
              </p>
            </div>

            <div className="mb-5">
              <label className="form-label">Location (Optional)</label>
              <select
                className="form-select"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-2">
                Options: Global, Asia, Europe, North America, etc.
              </p>
            </div>

            <div>
              <label className="form-label">Website URL (Optional)</label>
              <input
                type="url"
                className="form-input"
                placeholder="https://"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-border pt-6">
            <div className="create-club-footer">
              <p className="guidelines-text">
                By creating a club, you agree to our Community Guidelines
              </p>
              <div className="actions">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="btn-cancel"
                >
                  Cancel
                </button>
                {submitError && (
                  <p className="text-sm text-destructive text-center mb-2">{submitError}</p>
                )}
                <button
                  type="button"
                  onClick={handleCreateClub}
                  disabled={!isFormValid || isSubmitting}
                  className="btn-create"
                >
                  {isSubmitting ? 'Creating...' : 'Create Club'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Discard Dialog */}
      {showDiscardDialog && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60">
          <div className="bg-background border border-border rounded-2xl p-6 max-w-sm mx-4">
            <h3 className="text-lg font-bold mb-2">Discard changes?</h3>
            <p className="text-sm text-muted-foreground mb-6">
              Your club won't be created.
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={handleKeepEditing}
                className="flex-1"
              >
                Keep editing
              </Button>
              <Button
                variant="destructive"
                onClick={handleDiscard}
                className="flex-1"
              >
                Discard
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {showToast && (
        <div className="fixed bottom-20 left-1/2 transform -translate-x-1/2 z-[4000] animate-in fade-in slide-in-from-bottom-4">
          <div className="bg-background border border-border px-6 py-3 rounded-lg shadow-lg">
            <span className="text-sm">{showToast}</span>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {showSuccessModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 animate-in fade-in">
          <div className="bg-background border border-border rounded-2xl p-8 max-w-md mx-4 animate-in zoom-in-95 slide-in-from-bottom-4">
            <div className="text-center">
              {/* Success Icon */}
              <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mb-4">
                <Check className="w-8 h-8 text-primary" />
              </div>
              
              {/* Success Message */}
              <h3 className="text-2xl font-bold mb-2">Club Created Successfully! 🎉</h3>
              <p className="text-muted-foreground mb-6">
                Your club <span className="font-semibold text-foreground">{clubName}</span> has been created and is now live.
              </p>
              
              {/* Action Button */}
              <Button
                onClick={() => {
                  setShowSuccessModal(false);
                  navigate(`/club/${createdClubId}`);
                }}
                className="w-full"
              >
                View Club
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}