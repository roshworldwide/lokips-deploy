import React, { useState } from 'react';
import { X, Upload, Globe, Lock, Users, Shield, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

interface CreateClubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateClub: (clubData: any) => void;
}

const categories = [
  'Technology', 'Business', 'Art', 'Gaming', 'Sports', 'Finance', 
  'Entertainment', 'Education', 'Science', 'Health', 'Travel', 'Food'
];

const joinPolicies = [
  { value: 'everyone', label: 'Anyone can join', description: 'Public club - anyone can join immediately' },
  { value: 'approval', label: 'Join with approval', description: 'Members need approval from admins' },
  { value: 'invite-only', label: 'Invite only', description: 'Only invited users can join' }
];

export function CreateClubModal({ isOpen, onClose, onCreateClub }: CreateClubModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    category: '',
    isPrivate: false,
    joinPolicy: 'everyone',
    location: '',
    website: '',
    rules: [''],
    coverImage: null as File | null,
    avatar: null as File | null
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const handleRuleChange = (index: number, value: string) => {
    const newRules = [...formData.rules];
    newRules[index] = value;
    setFormData(prev => ({ ...prev, rules: newRules }));
  };

  const addRule = () => {
    if (formData.rules.length < 10) {
      setFormData(prev => ({ ...prev, rules: [...prev.rules, ''] }));
    }
  };

  const removeRule = (index: number) => {
    if (formData.rules.length > 1) {
      const newRules = formData.rules.filter((_, i) => i !== index);
      setFormData(prev => ({ ...prev, rules: newRules }));
    }
  };

  const handleImageUpload = (field: 'coverImage' | 'avatar', file: File) => {
    setFormData(prev => ({ ...prev, [field]: file }));
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) {
      newErrors.name = 'Club name is required';
    } else if (formData.name.length < 3) {
      newErrors.name = 'Club name must be at least 3 characters';
    } else if (formData.name.length > 50) {
      newErrors.name = 'Club name must be less than 50 characters';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'Club description is required';
    } else if (formData.description.length < 10) {
      newErrors.description = 'Description must be at least 10 characters';
    } else if (formData.description.length > 500) {
      newErrors.description = 'Description must be less than 500 characters';
    }

    if (!formData.category) {
      newErrors.category = 'Please select a category';
    }

    const validRules = formData.rules.filter(rule => rule.trim());
    if (validRules.length === 0) {
      newErrors.rules = 'At least one rule is required';
    }

    if (formData.website && !formData.website.match(/^https?:\/\/.+/)) {
      newErrors.website = 'Website must be a valid URL (starting with http:// or https://)';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (validateForm()) {
      const clubData = {
        ...formData,
        rules: formData.rules.filter(rule => rule.trim()),
        id: `club-${Date.now()}`,
        memberCount: 1,
        createdDate: new Date().toISOString(),
        isVerified: false
      };
      
      console.log('Creating club:', clubData);
      onCreateClub(clubData);
      
      // Reset form
      setFormData({
        name: '',
        description: '',
        category: '',
        isPrivate: false,
        joinPolicy: 'everyone',
        location: '',
        website: '',
        rules: [''],
        coverImage: null,
        avatar: null
      });
      setErrors({});
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm pt-4 overflow-y-auto">
      <div className="bg-background border border-border rounded-2xl w-full max-w-2xl mx-4 shadow-2xl my-4">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <h2 className="text-xl font-bold">Create Club</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-8 w-8 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Basic Information</h3>
            
            {/* Club Name */}
            <div>
              <Label htmlFor="clubName" className="text-sm font-medium">
                Club Name *
              </Label>
              <Input
                id="clubName"
                value={formData.name}
                onChange={(e) => handleInputChange('name', e.target.value)}
                placeholder="Enter club name"
                className={`mt-1 ${errors.name ? 'border-red-500' : ''}`}
                maxLength={50}
              />
              {errors.name && (
                <p className="text-red-500 text-xs mt-1">{errors.name}</p>
              )}
              <p className="text-xs text-muted-foreground mt-1">
                {formData.name.length}/50 characters
              </p>
            </div>

            {/* Description */}
            <div>
              <Label htmlFor="description" className="text-sm font-medium">
                Description *
              </Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                placeholder="Describe your club's purpose and what members can expect"
                className={`mt-1 min-h-[100px] ${errors.description ? 'border-red-500' : ''}`}
                maxLength={500}
              />
              {errors.description && (
                <p className="text-red-500 text-xs mt-1">{errors.description}</p>
              )}
              <p className="text-xs text-muted-foreground mt-1">
                {formData.description.length}/500 characters
              </p>
            </div>

            {/* Category */}
            <div>
              <Label className="text-sm font-medium">Category *</Label>
              <Select value={formData.category} onValueChange={(value) => handleInputChange('category', value)}>
                <SelectTrigger className={`mt-1 ${errors.category ? 'border-red-500' : ''}`}>
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.category && (
                <p className="text-red-500 text-xs mt-1">{errors.category}</p>
              )}
            </div>
          </div>

          {/* Privacy & Access */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Privacy & Access</h3>
            
            {/* Private Club Toggle */}
            <div className="flex items-center justify-between p-4 border border-border rounded-lg">
              <div className="flex items-center gap-3">
                {formData.isPrivate ? (
                  <Lock className="w-5 h-5 text-muted-foreground" />
                ) : (
                  <Globe className="w-5 h-5 text-muted-foreground" />
                )}
                <div>
                  <Label className="text-sm font-medium">
                    {formData.isPrivate ? 'Private Club' : 'Public Club'}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {formData.isPrivate 
                      ? 'Only members can see posts and member list'
                      : 'Anyone can see posts and member list'
                    }
                  </p>
                </div>
              </div>
              <Switch
                checked={formData.isPrivate}
                onCheckedChange={(checked) => handleInputChange('isPrivate', checked)}
              />
            </div>

            {/* Join Policy */}
            <div>
              <Label className="text-sm font-medium">Who can join?</Label>
              <div className="mt-2 space-y-2">
                {joinPolicies.map((policy) => (
                  <div
                    key={policy.value}
                    className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                      formData.joinPolicy === policy.value 
                        ? 'border-primary bg-primary/5' 
                        : 'border-border hover:bg-muted/50'
                    }`}
                    onClick={() => handleInputChange('joinPolicy', policy.value)}
                  >
                    <div className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full border-2 ${
                        formData.joinPolicy === policy.value 
                          ? 'border-primary bg-primary' 
                          : 'border-muted-foreground'
                      }`}>
                        {formData.joinPolicy === policy.value && (
                          <div className="w-2 h-2 bg-white rounded-full m-0.5" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{policy.label}</p>
                        <p className="text-xs text-muted-foreground">{policy.description}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Optional Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Optional Information</h3>
            
            {/* Location */}
            <div>
              <Label htmlFor="location" className="text-sm font-medium">
                Location
              </Label>
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => handleInputChange('location', e.target.value)}
                placeholder="e.g., Global, San Francisco, Online"
                className="mt-1"
              />
            </div>

            {/* Website */}
            <div>
              <Label htmlFor="website" className="text-sm font-medium">
                Website
              </Label>
              <Input
                id="website"
                value={formData.website}
                onChange={(e) => handleInputChange('website', e.target.value)}
                placeholder="https://your-club-website.com"
                className={`mt-1 ${errors.website ? 'border-red-500' : ''}`}
              />
              {errors.website && (
                <p className="text-red-500 text-xs mt-1">{errors.website}</p>
              )}
            </div>
          </div>

          {/* Club Rules */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Club Rules *</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={addRule}
                disabled={formData.rules.length >= 10}
                className="text-xs"
              >
                Add Rule
              </Button>
            </div>
            
            <div className="space-y-3">
              {formData.rules.map((rule, index) => (
                <div key={index} className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={rule}
                      onChange={(e) => handleRuleChange(index, e.target.value)}
                      placeholder={`Rule ${index + 1}: e.g., Be respectful to all members`}
                      className="text-sm"
                    />
                  </div>
                  {formData.rules.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeRule(index)}
                      className="h-10 w-10 p-0 text-red-500 hover:text-red-600 hover:bg-red-500/10"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {errors.rules && (
              <p className="text-red-500 text-xs">{errors.rules}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Add rules to help maintain a positive community environment
            </p>
          </div>

          {/* Images */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Club Images</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cover Image */}
              <div>
                <Label className="text-sm font-medium">Cover Image</Label>
                <div className="mt-2 border-2 border-dashed border-border rounded-lg p-4 text-center hover:border-primary/50 transition-colors">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload('coverImage', file);
                    }}
                    className="hidden"
                    id="coverImageInput"
                  />
                  <label htmlFor="coverImageInput" className="cursor-pointer">
                    <ImageIcon className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      {formData.coverImage ? formData.coverImage.name : 'Upload cover image'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Recommended: 1200x400px
                    </p>
                  </label>
                </div>
              </div>

              {/* Avatar */}
              <div>
                <Label className="text-sm font-medium">Club Avatar</Label>
                <div className="mt-2 border-2 border-dashed border-border rounded-lg p-4 text-center hover:border-primary/50 transition-colors">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload('avatar', file);
                    }}
                    className="hidden"
                    id="avatarInput"
                  />
                  <label htmlFor="avatarInput" className="cursor-pointer">
                    <Users className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      {formData.avatar ? formData.avatar.name : 'Upload club avatar'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Recommended: 400x400px
                    </p>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-border bg-muted/20">
          <div className="text-sm text-muted-foreground">
            <p>By creating a club, you agree to our Community Guidelines</p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} className="min-w-[100px]">
              Create Club
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}