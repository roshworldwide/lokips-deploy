import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, X, Camera, Save, Upload, FileText, Trash2, Search, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { INDUSTRIES } from '@/data/industries';
import { COMPANIES, EXPERIENCE_RANGES } from '@/data/companies';
import { uploadFile } from '@/lib/api/users';
import { ProfessionalDetailsSection } from '@/components/ProfessionalDetailsSection';

interface EditProfileProps {
  onBack: () => void;
}

export function EditProfile({ onBack }: EditProfileProps) {
  const { user, updateProfile } = useAuth();
  const { toast } = useToast();
  const isCompany = (user as any)?.type === 'company' || (user as any)?.accountType === 'company';
  
  const [formData, setFormData] = useState({
    name: '',
    bio: '',
    location: '',
    website: '',
    birthday: '',
    company: '',
    companyLink: '',
    skills: '',
    companyName: '',
    tagline: '',
    description: '',
    industry: '',
    companySize: '',
    email: '',
    phone: '',
    country: '',
    city: '',
    address: '',
    currentRole: '',
    professionalCompany: '',
    experience: '',
    education: '',
    portfolio: '',
    certifications: [] as Array<{name: string, file: string}>,
    achievements: '',
  });

  const [profileImage, setProfileImage] = useState('');
  const [bannerImage, setBannerImage] = useState('');
  const pendingAvatarFile = useRef<File | null>(null);
  const pendingBannerFile = useRef<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [filteredCompanies, setFilteredCompanies] = useState<string[]>([]);

  const seededForUserId = useRef<string | null>(null);
  useEffect(() => {
    if (user && seededForUserId.current !== user.id) {
      seededForUserId.current = user.id;
      const isCompany = (user as any).type === 'company' || (user as any).accountType === 'company';
      
      if (isCompany) {
        setFormData({
          name: user.name || '',
          bio: '',
          location: '',
          website: (user as any).website || user.website || '',
          birthday: '',
          company: '',
          companyLink: '',
          skills: '',
          companyName: (user as any).companyName || user.name || '',
          tagline: (user as any).tagline || '',
          description: (user as any).description || (user as any).bio || '',
          industry: (user as any).industry || '',
          companySize: (user as any).companySize || '',
          email: (user as any).email || '',
          phone: (user as any).phone || '',
          country: (user as any).country || '',
          city: (user as any).city || '',
          address: (user as any).address || '',
          currentRole: '',
          professionalCompany: '',
          experience: '',
          education: '',
          portfolio: '',
          certifications: [],
          achievements: '',
        });
      } else {
        setFormData({
          name: user.name || '',
          bio: user.bio || '',
          location: user.location || '',
          website: user.website || '',
          birthday: user.birthday || '',
          company: user.company || '',
          companyLink: user.companyLink || '',
          skills: Array.isArray(user.skills) ? user.skills.join(', ') : (user.skills || ''),
          companyName: '',
          tagline: '',
          description: '',
          industry: (user as any).industry || '',
          companySize: '',
          email: '',
          phone: '',
          country: '',
          city: '',
          address: '',
          currentRole: (user as any).currentRole || '',
          professionalCompany: (user as any).professionalCompany || '',
          experience: (user as any).experience || '',
          education: (user as any).education || '',
          portfolio: (user as any).portfolio || '',
          certifications: (user as any).certifications || [],
          achievements: (user as any).achievements || '',
        });
      }
      setProfileImage(user.avatar || '');
      setBannerImage(user.banner || '');
    }
  }, [user]);

  const VERIFY_CHARS = /[✅✓✔☑\u{1F451}♔♕\u{1F7E1}\u{1F7E6}\u{1F7E8}\u{1F535}]/gu;
  const handleInputChange = (field: string, value: string) => {
    const sanitised = (field === 'name' || field === 'companyName')
      ? value.replace(VERIFY_CHARS, '')
      : value;
    setFormData(prev => ({
      ...prev,
      [field]: sanitised
    }));
  };

  const handleProfileImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    pendingAvatarFile.current = file;
    setProfileImage(URL.createObjectURL(file));
  };

  const handleBannerImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    pendingBannerFile.current = file;
    setBannerImage(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    setUploading(true);
    try {
      const isCompany = (user as any).type === 'company' || (user as any).accountType === 'company';

      let avatarUrl: string | undefined = profileImage.startsWith('blob:')
        ? undefined
        : profileImage || undefined;
      let bannerUrl: string | undefined = bannerImage.startsWith('blob:')
        ? undefined
        : bannerImage || undefined;

      if (pendingAvatarFile.current) {
        setAvatarUploading(true);
        try {
          avatarUrl = await uploadFile(pendingAvatarFile.current);
          pendingAvatarFile.current = null;
          setProfileImage(avatarUrl);
        } finally {
          setAvatarUploading(false);
        }
      }
      if (pendingBannerFile.current) {
        setBannerUploading(true);
        try {
          bannerUrl = await uploadFile(pendingBannerFile.current);
          pendingBannerFile.current = null;
          setBannerImage(bannerUrl);
        } finally {
          setBannerUploading(false);
        }
      }

      if (isCompany) {
        await updateProfile({
          name: formData.companyName.replace(VERIFY_CHARS, ''),
          website: formData.website,
          avatar: avatarUrl,
          banner: bannerUrl,
          ...({
            companyName: formData.companyName.replace(VERIFY_CHARS, ''),
            tagline: formData.tagline,
            description: formData.description,
            industry: formData.industry,
            companySize: formData.companySize,
            email: formData.email,
            phone: formData.phone,
            country: formData.country,
            city: formData.city,
            address: formData.address,
          } as any),
        });
      } else {
        await updateProfile({
          name: formData.name.replace(VERIFY_CHARS, ''),
          bio: formData.bio,
          location: formData.location,
          website: formData.website,
          company: formData.company,
          companyLink: formData.companyLink,
          avatar: avatarUrl,
          banner: bannerUrl,
          currentRole: formData.currentRole,
          professionalCompany: formData.professionalCompany,
          birthday: formData.birthday,
          industry: formData.industry,
          phone: formData.phone,
          country: formData.country,
          city: formData.city,
          address: formData.address,
          skills: formData.skills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        } as any);
      }

      toast({ title: 'Profile updated', description: 'Your profile has been updated successfully.' });
      onBack();
    } catch (error: any) {
      console.error('Profile update error:', error);
      toast({
        title: 'Error',
        description: error?.message || 'Failed to update profile. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-border bg-background/95 backdrop-blur-sm">
        <button
          onClick={onBack}
          className="p-2 hover:bg-accent rounded-full transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-bold">Edit profile</h2>
        <Button onClick={handleSave} className="px-6" disabled={uploading}>
          {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
          Save
        </Button>
      </div>

      <div className="overflow-y-auto max-w-2xl mx-auto">
          <div className="relative">
            <div className="h-48 bg-gradient-to-r from-primary/20 to-primary/10 relative overflow-hidden">
              {bannerImage && (
                <img 
                  src={bannerImage} 
                  alt="Banner" 
                  className="w-full h-full object-cover"
                />
              )}
              {bannerUploading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40">
                  <Loader2 className="w-6 h-6 text-white animate-spin" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                <div className="flex gap-4">
                  <label className="cursor-pointer p-2 bg-black/50 rounded-full hover:bg-black/70 transition-colors">
                    <Camera className="w-5 h-5 text-white" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBannerImageChange}
                      className="hidden"
                    />
                  </label>
                  {bannerImage && (
                    <button
                      onClick={() => setBannerImage('')}
                      className="p-2 bg-black/50 rounded-full hover:bg-black/70 transition-colors"
                    >
                      <X className="w-5 h-5 text-white" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="absolute -bottom-20 left-6">
              <div className="relative">
                <div className="w-32 h-32 rounded-full border-4 border-background overflow-hidden bg-muted relative flex items-center justify-center">
                  {profileImage ? (
                    <img 
                      src={profileImage} 
                      alt="" 
                      className="w-full h-full object-cover absolute inset-0"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center">
                      <Camera className="w-8 h-8 text-muted-foreground/50" />
                    </div>
                  )}
                  {avatarUploading && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50">
                      <Loader2 className="w-6 h-6 text-white animate-spin" />
                    </div>
                  )}
                </div>
                <label className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center cursor-pointer opacity-0 hover:opacity-100 transition-opacity">
                  <Camera className="w-6 h-6 text-white" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProfileImageChange}
                    className="sr-only"
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="p-6 pt-24 space-y-6">
            

            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => handleInputChange('name', e.target.value)}
                placeholder="Your name"
                maxLength={50}
              />
              <p className="text-xs text-muted-foreground text-right">
                {formData.name.length}/50
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <Textarea
                id="bio"
                value={formData.bio}
                onChange={(e) => handleInputChange('bio', e.target.value)}
                placeholder="Tell us about yourself"
                maxLength={160}
                rows={3}
              />
              <p className="text-xs text-muted-foreground text-right">
                {formData.bio.length}/160
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => handleInputChange('location', e.target.value)}
                placeholder="Where are you based?"
                maxLength={30}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="website">Website</Label>
              <Input
                id="website"
                value={formData.website}
                onChange={(e) => handleInputChange('website', e.target.value)}
                placeholder="https://yourwebsite.com"
                maxLength={100}
              />
            </div>

            {!isCompany && (
              <div className="space-y-2">
                <Label htmlFor="birthday">Birthday</Label>
                <Input
                  id="birthday"
                  type="date"
                  value={formData.birthday}
                  onChange={(e) => handleInputChange('birthday', e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  This won't be shown publicly. It helps us show you relevant content and ads.
                </p>
              </div>
            )}

            {isCompany && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="companyName">Company Name</Label>
                  <Input
                    id="companyName"
                    value={formData.companyName}
                    onChange={(e) => handleInputChange('companyName', e.target.value)}
                    placeholder="Your Company Name"
                    maxLength={100}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tagline">Tagline</Label>
                  <Input
                    id="tagline"
                    value={formData.tagline}
                    onChange={(e) => handleInputChange('tagline', e.target.value)}
                    placeholder="A short tagline for your company"
                    maxLength={100}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => handleInputChange('description', e.target.value)}
                    placeholder="Describe your company"
                    maxLength={500}
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground text-right">
                    {formData.description.length}/500
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="industry">Industry</Label>
                  <Input
                    id="industry"
                    value={formData.industry}
                    onChange={(e) => handleInputChange('industry', e.target.value)}
                    placeholder="Technology, Finance, etc."
                    maxLength={50}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="companySize">Company Size</Label>
                  <Input
                    id="companySize"
                    value={formData.companySize}
                    onChange={(e) => handleInputChange('companySize', e.target.value)}
                    placeholder="1-10 employees, 11-50 employees, etc."
                    maxLength={50}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Company Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    placeholder="contact@company.com"
                    maxLength={100}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    value={formData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value)}
                    placeholder="+91 1234567890"
                    maxLength={20}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="country">Country</Label>
                  <Input
                    id="country"
                    value={formData.country}
                    onChange={(e) => handleInputChange('country', e.target.value)}
                    placeholder="India"
                    maxLength={50}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={formData.city}
                    onChange={(e) => handleInputChange('city', e.target.value)}
                    placeholder="Mumbai"
                    maxLength={50}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address">Address</Label>
                  <Input
                    id="address"
                    value={formData.address}
                    onChange={(e) => handleInputChange('address', e.target.value)}
                    placeholder="123 Street, Wadala, 400031"
                    maxLength={200}
                  />
                </div>

              </>
            )}

            {!isCompany && (
              <div className="space-y-2">
                <Label htmlFor="skills">Skills</Label>
                <Input
                  id="skills"
                  value={formData.skills}
                  onChange={(e) => handleInputChange('skills', e.target.value)}
                  placeholder="AI, Machine Learning, Python (comma separated)"
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">
                  Add up to 5 skills that represent your expertise
                </p>
              </div>
            )}

            {!isCompany && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xl">💼</span>
                <h3 className="font-semibold">Professional Details</h3>
              </div>
              <ProfessionalDetailsSection />
            </div>
            )}

            <div className="h-6"></div>
          </div>
        </div>
    </div>
  );
}