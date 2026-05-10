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
    // Company-specific fields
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
    // Professional Details fields
    currentRole: '',
    professionalCompany: '',
    experience: '',
    education: '',
    portfolio: '',
    certifications: [] as Array<{name: string, file: string}>,
    achievements: '',
    openToWork: false,
    isHiring: false,
  });

  const [profileImage, setProfileImage] = useState('');
  const [bannerImage, setBannerImage] = useState('');
  // Track the actual File objects so we can upload them on save.
  const pendingAvatarFile = useRef<File | null>(null);
  const pendingBannerFile = useRef<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [filteredCompanies, setFilteredCompanies] = useState<string[]>([]);

  // Initialize form data when component mounts or user changes
  useEffect(() => {
    if (user) {
      const isCompany = (user as any).type === 'company' || (user as any).accountType === 'company';
      
      if (isCompany) {
        // Company account fields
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
          // Professional Details
          currentRole: '',
          professionalCompany: '',
          experience: '',
          education: '',
          portfolio: '',
          certifications: [],
          achievements: '',
          openToWork: false,
          isHiring: (user as any).isHiring || false,
        });
      } else {
        // Individual user fields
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
          // Professional Details
          currentRole: (user as any).currentRole || '',
          professionalCompany: (user as any).professionalCompany || '',
          experience: (user as any).experience || '',
          education: (user as any).education || '',
          portfolio: (user as any).portfolio || '',
          certifications: (user as any).certifications || [],
          achievements: (user as any).achievements || '',
          openToWork: (user as any).openToWork || false,
          isHiring: (user as any).isHiring || false,
        });
      }
      setProfileImage(user.avatar || '');
      setBannerImage(user.banner || '');
    }
  }, [user]);

  // Block users from pasting verification-tick / crown emoji into the display
  // name, which would let them fake the verified or subscription badge.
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
    // Show instant preview; the file is uploaded when the user clicks Save.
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

      // Upload any newly-picked files and get their hosted URLs.
      let avatarUrl: string | undefined = profileImage.startsWith('blob:')
        ? undefined
        : profileImage || undefined;
      let bannerUrl: string | undefined = bannerImage.startsWith('blob:')
        ? undefined
        : bannerImage || undefined;

      if (pendingAvatarFile.current) {
        avatarUrl = await uploadFile(pendingAvatarFile.current);
        pendingAvatarFile.current = null;
        setProfileImage(avatarUrl);
      }
      if (pendingBannerFile.current) {
        bannerUrl = await uploadFile(pendingBannerFile.current);
        pendingBannerFile.current = null;
        setBannerImage(bannerUrl);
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
            isHiring: formData.isHiring,
          } as any),
        });
      } else {
        await updateProfile({
          // Strip badge/crown chars at submit time too — handleInputChange
          // covers the typed path but DOM-level value setters (test harnesses,
          // some paste events) can bypass React's onChange entirely.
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
          openToWork: formData.openToWork,
          isHiring: formData.isHiring,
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
      {/* Header */}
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

      {/* Content */}
      <div className="overflow-y-auto max-w-2xl mx-auto">
          {/* Banner Section */}
          <div className="relative">
            <div className="h-48 bg-gradient-to-r from-primary/20 to-primary/10 relative overflow-hidden">
              {bannerImage && (
                <img 
                  src={bannerImage} 
                  alt="Banner" 
                  className="w-full h-full object-cover"
                />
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

            {/* Profile Picture */}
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

          {/* Form Fields */}
          <div className="p-6 pt-24 space-y-6">
            

            {/* Name */}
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

            {/* Bio */}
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

            {/* Location */}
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

            {/* Website */}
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

            {/* Birthday - Only for individual users */}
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

            {/* Company-Specific Fields */}
            {isCompany && (
              <>
                {/* Company Name */}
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

                {/* Tagline */}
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

                {/* Description */}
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

                {/* Industry */}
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

                {/* Company Size */}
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

                {/* Email */}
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

                {/* Phone */}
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

                {/* Country */}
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

                {/* City */}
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

                {/* Address */}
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

                {/* Hiring Toggle */}
                <div className="bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">Hiring?</div>
                      <div className="text-xs text-muted-foreground">Shows a purple badge on your profile</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ 
                        ...prev, 
                        isHiring: !prev.isHiring,
                        openToWork: false // Disable openToWork when hiring is enabled
                      }))}
                      className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                      style={{ backgroundColor: formData.isHiring ? '#7C3AED' : '#CFD9DE' }}
                    >
                      <span
                        className="inline-block h-5 w-5 transform rounded-full bg-white shadow-lg transition-transform"
                        style={{ transform: formData.isHiring ? 'translateX(22px)' : 'translateX(2px)' }}
                      />
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Skills Section - Only for individual users */}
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

            {/* Professional Details Section - Only for individual users */}
            {!isCompany && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xl">💼</span>
                <h3 className="font-semibold">Professional Details</h3>
                <span className="text-xs text-muted-foreground">(Optional)</span>
              </div>

              {/* Current Role */}
              <div className="space-y-2">
                <Label htmlFor="currentRole">Current Role / Title</Label>
                <Input
                  id="currentRole"
                  value={formData.currentRole}
                  onChange={(e) => handleInputChange('currentRole', e.target.value)}
                  placeholder="e.g. Senior AI Engineer"
                  maxLength={100}
                />
              </div>

              {/* Company Name with Search */}
              <div className="space-y-2 relative">
                <Label htmlFor="professionalCompany">Company Name</Label>
                <div className="relative">
                  <Input
                    id="professionalCompany"
                    value={companySearch || formData.professionalCompany}
                    onChange={(e) => {
                      setCompanySearch(e.target.value);
                      setShowCompanyDropdown(true);
                      const filtered = COMPANIES.filter(c => 
                        c.toLowerCase().includes(e.target.value.toLowerCase())
                      ).slice(0, 10);
                      setFilteredCompanies(filtered);
                    }}
                    onFocus={() => {
                      setShowCompanyDropdown(true);
                      if (!companySearch) {
                        setFilteredCompanies(COMPANIES.slice(0, 10));
                      }
                    }}
                    placeholder="Search or type company name"
                    maxLength={100}
                  />
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                </div>
                {showCompanyDropdown && filteredCompanies.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto">
                    {filteredCompanies.map((company, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setFormData(prev => ({ ...prev, professionalCompany: company }));
                          setCompanySearch('');
                          setShowCompanyDropdown(false);
                        }}
                        className="w-full px-4 py-2 text-left hover:bg-muted transition-colors text-sm"
                      >
                        {company}
                      </button>
                    ))}
                    {companySearch && !filteredCompanies.some(c => c.toLowerCase() === companySearch.toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormData(prev => ({ ...prev, professionalCompany: companySearch }));
                          setCompanySearch('');
                          setShowCompanyDropdown(false);
                        }}
                        className="w-full px-4 py-2 text-left hover:bg-muted transition-colors text-sm border-t border-border font-medium text-primary"
                      >
                        + Add "{companySearch}"
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Industry Dropdown */}
              <div className="space-y-2">
                <Label htmlFor="industry">Industry</Label>
                <select
                  id="industry"
                  value={formData.industry}
                  onChange={(e) => handleInputChange('industry', e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Select Industry</option>
                  {INDUSTRIES.map((industry, idx) => (
                    <option key={idx} value={industry}>{industry}</option>
                  ))}
                </select>
              </div>

              {/* Experience Dropdown */}
              <div className="space-y-2">
                <Label htmlFor="experience">Years of Experience</Label>
                <select
                  id="experience"
                  value={formData.experience}
                  onChange={(e) => handleInputChange('experience', e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Select Experience</option>
                  {EXPERIENCE_RANGES.map((range, idx) => (
                    <option key={idx} value={range}>{range}</option>
                  ))}
                </select>
              </div>

              {/* Education */}
              <div className="space-y-2">
                <Label htmlFor="education">Education</Label>
                <Input
                  id="education"
                  value={formData.education}
                  onChange={(e) => handleInputChange('education', e.target.value)}
                  placeholder="e.g. B.Tech in Computer Science, IIT Delhi"
                  maxLength={100}
                />
              </div>

              {/* Portfolio */}
              <div className="space-y-2">
                <Label htmlFor="portfolio">Portfolio / Personal Website</Label>
                <Input
                  id="portfolio"
                  type="url"
                  value={formData.portfolio}
                  onChange={(e) => handleInputChange('portfolio', e.target.value)}
                  placeholder="https://yourname.dev"
                  maxLength={100}
                />
              </div>

              {/* Certifications with Upload */}
              <div className="space-y-2">
                <Label>Certifications</Label>
                <div className="space-y-3">
                  {formData.certifications.map((cert, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-3 border border-border rounded-lg bg-muted/30">
                      <FileText className="w-5 h-5 text-primary flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm truncate">{cert.name}</div>
                        <div className="text-xs text-muted-foreground truncate">{cert.file ? 'PDF uploaded' : 'No file'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const newCerts = formData.certifications.filter((_, i) => i !== idx);
                          setFormData(prev => ({ ...prev, certifications: newCerts }));
                        }}
                        className="p-1.5 hover:bg-destructive/10 rounded-md transition-colors"
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <Input
                      placeholder="Certificate name"
                      id="cert-name-input"
                      className="flex-1"
                    />
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      className="gap-2"
                      onClick={() => {
                        const fileInput = document.createElement('input');
                        fileInput.type = 'file';
                        fileInput.accept = '.pdf';
                        fileInput.onchange = (e: any) => {
                          const file = e.target?.files?.[0];
                          const nameInput = document.getElementById('cert-name-input') as HTMLInputElement;
                          const certName = nameInput?.value || file?.name?.replace('.pdf', '') || 'Certificate';
                          if (file && file.type === 'application/pdf') {
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              const base64 = event.target?.result as string;
                              setFormData(prev => ({
                                ...prev,
                                certifications: [...prev.certifications, { name: certName, file: base64 }]
                              }));
                              if (nameInput) nameInput.value = '';
                            };
                            reader.readAsDataURL(file);
                          } else {
                            toast({
                              title: "Invalid file",
                              description: "Please upload a PDF file only.",
                              variant: "destructive",
                            });
                          }
                        };
                        fileInput.click();
                      }}
                    >
                      <Upload className="w-4 h-4" /> Upload PDF
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Add certificate name and upload PDF (max 5MB)</p>
                </div>
              </div>

              {/* Achievements */}
              <div className="space-y-2">
                <Label htmlFor="achievements">Achievements / Awards</Label>
                <Textarea
                  id="achievements"
                  value={formData.achievements}
                  onChange={(e) => handleInputChange('achievements', e.target.value)}
                  placeholder="e.g. Forbes 30 Under 30\nWinner - TechCrunch Hackathon 2025\nPublished 3 research papers in NeurIPS"
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">One per line</p>
              </div>

              {/* Open to Work Toggle */}
              <div className="flex items-center justify-between py-3 border-t border-border">
                <div>
                  <div className="font-medium">Open to Work</div>
                  <div className="text-xs text-muted-foreground">Shows a green badge on your profile</div>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, openToWork: !prev.openToWork }))}
                  className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                  style={{ backgroundColor: formData.openToWork ? '#00BA7C' : '#CFD9DE' }}
                >
                  <span
                    className="inline-block h-5 w-5 transform rounded-full bg-white shadow-lg transition-transform"
                    style={{ transform: formData.openToWork ? 'translateX(22px)' : 'translateX(2px)' }}
                  />
                </button>
              </div>

              {/* Hiring Toggle */}
              <div className="flex items-center justify-between py-3 border-t border-border">
                <div>
                  <div className="font-medium">Hiring</div>
                  <div className="text-xs text-muted-foreground">Shows a purple badge on your profile</div>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ 
                    ...prev, 
                    isHiring: !prev.isHiring,
                    openToWork: false // Disable openToWork when hiring is enabled
                  }))}
                  className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                  style={{ backgroundColor: formData.isHiring ? '#7C3AED' : '#CFD9DE' }}
                >
                  <span
                    className="inline-block h-5 w-5 transform rounded-full bg-white shadow-lg transition-transform"
                    style={{ transform: formData.isHiring ? 'translateX(22px)' : 'translateX(2px)' }}
                  />
                </button>
              </div>
            </div>
            )}

            {/* Bottom Padding */}
            <div className="h-6"></div>
          </div>
        </div>
    </div>
  );
}