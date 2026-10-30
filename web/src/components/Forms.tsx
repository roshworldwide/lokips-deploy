import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { LibraryUploadSection } from '@/components/LibraryUploadSection';
import { compressBannerImage } from '@/lib/storageUtils';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Image as ImageIcon,
  Video,
  Send,
  Plus,
  Cpu,
  DollarSign,
  Tag,
  Info,
  Globe,
  Sparkles,
  Hash,
  X,
  Upload,
  FileCode,
  Folder
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { 
  AITool, 
  User, 
  ROUTE_PATHS 
} from '@/lib/index';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_TOOL_CATEGORY,
  TOOL_CATEGORIES_FLAT,
  TOOL_CATEGORY_GROUPS,
  isKnownToolCategory,
} from '@/lib/toolCategories';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';

/**
 * PUBLISH AI TOOL FORM
 */
const publishSchema = z.object({
  name: z.string().min(3, 'Tool name must be at least 3 characters'),
  tagline: z.string().min(10, 'Tagline should be descriptive'),
  description: z.string().min(50, 'Please provide a detailed description (min 50 chars)'),
  technicalSpecs: z.string().optional(),
  websiteUrl: z.string().optional(),
  repositoryUrl: z.string().optional(),
  hasCodeLibrary: z.boolean().default(false),
  // Category is one of the TAAFT leaf tasks, plus 'Other' to allow a free-text
  // entry below. Kept as `z.string()` (not enum) so the taxonomy can grow
  // without breaking validation.
  category: z
    .string()
    .min(1, 'Pick a category')
    .max(60)
    .refine((v) => v === 'Other' || isKnownToolCategory(v), {
      message: 'Pick a valid category',
    }),
  customCategory: z.string().optional(),
  type: z.enum(['tool', 'model', 'api']),
  listingType: z.enum(['live', 'offline']).default('live'),
  isFree: z.boolean().default(false),
  price: z.string().optional(),
  parameters: z.string().optional(),
  keywords: z.string().optional(), // Optional for offline projects
  modelSize: z.string().optional(),
  accuracy: z.string().optional(),
  performance: z.string().optional(),
  supportedLanguages: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  contactPhone: z.string().optional(),
  allowMessages: z.boolean().default(true),
  banner: z.string().min(1, 'Banner image is required'), // ✅ Mandatory for both types
}).refine((data) => {
  // For live listings, websiteUrl is mandatory
  if (data.listingType === 'live' && !data.websiteUrl) {
    return false;
  }
  return true;
}, {
  message: 'Website URL is required for Web Network (Live) listings',
  path: ['websiteUrl'],
});

// PublishToolForm is the Web Network tool-upload form. Web Network stays in
// English in every language -- see Lokips_language_instructions. Do not wire
// t() into this component; only PostForm and MessageForm below are translated.
export function PublishToolForm({ onSubmit }: { onSubmit: (data: any) => void }) {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>(DEFAULT_TOOL_CATEGORY);
  const [codeLibraryFiles, setCodeLibraryFiles] = useState<FileList | null>(null);
  const [libraries, setLibraries] = useState<any[]>([]);
  const [toolBanner, setToolBanner] = useState<string>('');
  const [autoDetectedTech, setAutoDetectedTech] = useState<string[]>([]); // ✅ NEW: Track auto-detected tech
  
  
  const form = useForm<z.infer<typeof publishSchema>>({
    resolver: zodResolver(publishSchema),
    defaultValues: {
      name: '',
      tagline: '',
      description: '',
      technicalSpecs: '',
      websiteUrl: '',
      repositoryUrl: '',
      hasCodeLibrary: false,
      category: DEFAULT_TOOL_CATEGORY,
      customCategory: '',
      type: 'tool',
      listingType: 'live', // ✅ Default to Web Network (Live)
      isFree: false,
      price: '0',
      parameters: '',
      keywords: '',
      modelSize: '',
      accuracy: '',
      performance: '',
      supportedLanguages: '',
      contactEmail: '',
      contactPhone: '',
      allowMessages: true,
      banner: '',
    },
  });

  const isFree = form.watch('isFree');
  const toolType = form.watch('type');
  const listingType = form.watch('listingType'); // ✅ Watch listing type

  // Handle banner upload — compress before storing to prevent quota issues
  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const raw = reader.result as string;
      // Compress to max 400×200, 70% JPEG — reduces ~1MB → ~15KB
      const compressed = await compressBannerImage(raw);
      setToolBanner(compressed);
      form.setValue('banner', compressed);
    };
    reader.readAsDataURL(file);
  };

  // ⭐ NEW: Handle tech detection from library upload
  const handleTechDetected = (technologies: string[]) => {
    setAutoDetectedTech(technologies);
    // Auto-fill the technicalSpecs field
    const currentValue = form.getValues('technicalSpecs');
    if (!currentValue || currentValue.trim() === '') {
      form.setValue('technicalSpecs', technologies.join(', '));
    }
  };

  const handleFormSubmit = (values: z.infer<typeof publishSchema>) => {
    // 🔍 DEBUG: Log form values
    console.log('🔍 Form submitted with values:', values);
    console.log('🔍 Tool name from form:', values.name);
    console.log('🔍 User info:', { userId: user?.id, userName: user?.name, userUsername: user?.username });

    // Validate libraries: required for individual accounts
    if (user?.type !== 'company' && libraries.length === 0) {
      // Trigger form rerender to show error message
      form.trigger();
      return;
    }

    // Validate keywords limit (max 5) - only for live listings
    const keywordsArray = values.keywords ? values.keywords.split(',').map(k => k.trim()).filter(k => k) : [];
    if (values.listingType === 'live' && keywordsArray.length > 5) {
      form.setError('keywords', { message: 'Maximum 5 keywords allowed' });
      return;
    }

    const formattedData = {
      ...values,
      listingType: values.listingType || 'live',
      price: values.isFree ? 'free' : parseFloat(values.price || '0'),
      tags: keywordsArray,
      hashtags: keywordsArray.map(k => `#${k}`),
      sellerId: user?.id || 'anonymous',
      publishedAt: new Date().toISOString(),
      bannerUrl: values.banner || '',
      libraries: libraries, // ✅ Include uploaded libraries
      // ✅ Pass raw File objects for fingerprint checking
      rawFiles: codeLibraryFiles ? Array.from(codeLibraryFiles) : [],
    };
    
    console.log('🔍 Formatted data being sent to onSubmit:', formattedData);
    console.log('🔍 Formatted data.name:', formattedData.name);
    
    onSubmit(formattedData);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleFormSubmit)} className="space-y-8">
        {/* Listing Type Selector - Prominent at top */}
        <div className="p-6 border-2 border-primary/20 rounded-2xl bg-gradient-to-br from-primary/5 to-accent/10 shadow-sm">
          <FormField
            control={form.control}
            name="listingType"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <FormLabel className="text-lg font-bold text-foreground m-0">Listing on:</FormLabel>
                </div>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger className="bg-card h-12 text-base font-medium border-2 hover:border-primary/50 transition-colors">
                      <SelectValue placeholder="Select where to publish" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="live" className="text-base py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">🌐</span>
                        <div className="font-semibold">Web Network (Live)</div>
                      </div>
                    </SelectItem>
                    <SelectItem value="offline" className="text-base py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">🔒</span>
                        <div className="font-semibold">Profile (Offline)</div>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormDescription className="text-sm mt-3 leading-relaxed">
                  {field.value === 'live' 
                    ? '✨ Your tool will be visible to all users on the Web Network and searchable by everyone on platform'
                    : '🔐 Your project will only be visible to your followers on your profile - perfect for work-in-progress'}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => {
              // 🔍 DEBUG: Log field value
              console.log('🔍 Tool Name field rendering, current value:', field.value);
              return (
                <FormItem>
                  <FormLabel>Tool Name</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="e.g. GhostCoder Pro" 
                      {...field} 
                      className="bg-card"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck="false"
                      data-form-type="other"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      name="tool_name_field"
                      id="tool-name-input-unique"
                      onChange={(e) => {
                        console.log('🔍 Tool Name input changed to:', e.target.value);
                        field.onChange(e);
                      }}
                      onBlur={(e) => {
                        console.log('🔍 Tool Name input blur, final value:', e.target.value);
                        field.onBlur();
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              );
            }}
          />

          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <Select onValueChange={(value) => {
                  field.onChange(value);
                  setSelectedCategory(value);
                }} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger className="bg-card">
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent className="max-h-[60vh]">
                    {TOOL_CATEGORY_GROUPS.map((g) => (
                      <SelectGroup key={g.group}>
                        <SelectLabel>{g.group}</SelectLabel>
                        {g.tasks.map((task) => (
                          <SelectItem key={task} value={task}>
                            {task}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                    <SelectGroup>
                      <SelectLabel>Other</SelectLabel>
                      <SelectItem value="Other">Other (specify below)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {selectedCategory === 'Other' && (
          <FormField
            control={form.control}
            name="customCategory"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Custom Category Name</FormLabel>
                <FormControl>
                  <Input placeholder="Enter your custom category (e.g., Quantum Computing, Blockchain AI)" {...field} className="bg-card" />
                </FormControl>
                <FormDescription>Specify your unique category for this AI tool.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={form.control}
          name="tagline"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Tagline</FormLabel>
              <FormControl>
                <Input placeholder="Short, catchy description for search results" {...field} className="bg-card" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Detailed Description</FormLabel>
              <FormControl>
                <Textarea 
                  placeholder="Explain how your AI works, use cases, and technical requirements..." 
                  className="min-h-[150px] bg-card resize-none"
                  {...field} 
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Banner Upload Section */}
        <div className="space-y-6 p-6 border border-border rounded-xl bg-accent/20">
          <h3 className="text-lg font-semibold">Tool Banner</h3>
          
          <FormField
            control={form.control}
            name="banner"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="flex items-center gap-2">
                  Tool Banner <span className="text-destructive">*</span>
                </FormLabel>
                <FormControl>
                  <div className="space-y-4">
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={handleBannerUpload}
                      className="bg-card"
                      required
                    />
                    {toolBanner && (
                      <div className="relative w-full h-48 border border-border rounded-lg overflow-hidden">
                        <img src={toolBanner} alt="Tool banner preview" className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>
                </FormControl>
                <FormDescription>Upload a banner image for your tool page (required, recommended: 1200x400px)</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {/* Technical Information Section */}
        <div className="space-y-6 p-6 border border-border rounded-xl bg-accent/20">
          <h3 className="text-lg font-semibold">Technical Information</h3>
          

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              control={form.control}
              name="websiteUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    Website or Tool URL
                    {listingType === 'live' && <span className="text-destructive">*</span>}
                    {listingType === 'offline' && <span className="text-xs text-muted-foreground">(Optional)</span>}
                  </FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="https://yourtool.com" 
                      {...field} 
                      className="bg-card"
                    />
                  </FormControl>
                  <FormDescription>
                    {listingType === 'live' 
                      ? 'Required for live listings - users will access your tool via this URL'
                      : 'Optional for offline projects - add if you want followers to try your tool'}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Code Library Upload Section - Required for individual, Optional for company */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-foreground">
                Libraries Upload{' '}
                {user?.type === 'company'
                  ? <span className="text-muted-foreground font-normal">(Optional)</span>
                  : <span className="text-destructive font-normal">*</span>}
              </h4>
              <span className="text-xs text-muted-foreground">
                {user?.type === 'company'
                  ? 'Upload code libraries to enable collaboration requests'
                  : 'Required — upload your code libraries or project files'}
              </span>
            </div>
            <LibraryUploadSection
              onLibrariesChange={setLibraries}
              onTechDetected={handleTechDetected}
            />
            {/* Show required error for individual accounts */}
            {user?.type !== 'company' && libraries.length === 0 && form.formState.isSubmitted && (
              <p className="text-sm text-destructive">Please upload at least one code library or project file.</p>
            )}
          </div>

          {/* Tech Stacks Field - Moved below Code Libraries */}
          <FormField
            control={form.control}
            name="technicalSpecs"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between mb-2">
                  <FormLabel>Tech Stacks</FormLabel>
                  {autoDetectedTech.length > 0 && (
                    <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary flex items-center gap-1">
                      <span>✨</span>
                      <span>Auto-detected from your files</span>
                    </span>
                  )}
                </div>
                <FormControl>
                  <Textarea 
                    placeholder="JavaScript, Node.js, Python, React — what languages and resources were used to build this (optional)" 
                    className="min-h-[100px] bg-card resize-none"
                    {...field} 
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="hidden space-y-4 p-4 border border-border rounded-lg bg-accent/10">
            <FormField
              control={form.control}
              name="hasCodeLibrary"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between space-y-0">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base font-semibold flex items-center gap-2">
                      <FileCode className="w-5 h-5" />
                      Upload Code Library
                    </FormLabel>
                    <FormDescription>
                      Upload your code libraries for collaboration (Optional)
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {form.watch('hasCodeLibrary') && (
              <div className="space-y-3">
                <div className="border-2 border-dashed border-border rounded-lg p-6 bg-card hover:bg-accent/50 transition-colors">
                  <label htmlFor="codeLibrary" className="cursor-pointer flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <Upload className="w-6 h-6 text-primary" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-medium">
                        {codeLibraryFiles ? `${codeLibraryFiles.length} file(s) selected` : 'Click to upload code files'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Supports: .zip, .tar.gz, .js, .py, .java, .cpp, etc.
                      </p>
                    </div>
                    <input
                      id="codeLibrary"
                      type="file"
                      multiple
                      accept=".zip,.tar,.gz,.js,.jsx,.ts,.tsx,.py,.java,.cpp,.c,.h,.cs,.php,.rb,.go,.rs,.swift,.kt"
                      className="hidden"
                      onChange={(e) => setCodeLibraryFiles(e.target.files)}
                    />
                  </label>
                </div>
                {codeLibraryFiles && codeLibraryFiles.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Selected Files:</p>
                    <div className="space-y-1">
                      {Array.from(codeLibraryFiles).map((file, index) => (
                        <div key={index} className="flex items-center gap-2 text-sm p-2 bg-card rounded border border-border">
                          <Folder className="w-4 h-4 text-primary" />
                          <span className="flex-1 truncate">{file.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {(file.size / 1024).toFixed(1)} KB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  Files can be changed and updated later after publishing.
                </p>
              </div>
            )}

            {!form.watch('hasCodeLibrary') && (
              <p className="text-sm text-muted-foreground italic">
                No code library - can be changed and uploaded later
              </p>
            )}
          </div>
        </div>

        {/* Contact Information Section - Only for Web Network (Live) */}
        {listingType === 'live' && (
          <div className="space-y-6 p-6 border border-border rounded-xl bg-accent/20">
            <h3 className="text-lg font-semibold">Contact Information</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormField
                control={form.control}
                name="contactEmail"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact Email (Optional)</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="contact@yourcompany.com" {...field} className="bg-card" />
                    </FormControl>
                    <FormDescription>Buyers can contact you directly</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="contactPhone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact Phone (Optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="+1 (555) 123-4567" {...field} className="bg-card" />
                    </FormControl>
                    <FormDescription>For enterprise inquiries</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="allowMessages"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between space-y-0">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Allow Direct Messages</FormLabel>
                    <FormDescription>
                      Users can message you directly through Lokips platform
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">


          {toolType === 'model' && (
            <FormField
              control={form.control}
              name="parameters"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Model Size</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. 70B, 8x7B" {...field} className="bg-card" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
        </div>

        {/* Pricing - Only for Web Network (Live) */}
        {listingType === 'live' && (
          <div className="flex flex-col md:flex-row gap-8 p-6 border border-border rounded-xl bg-accent/30">
            <FormField
              control={form.control}
              name="isFree"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-4 space-y-0">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base font-semibold">Free of Charge</FormLabel>
                    <FormDescription>
                      Make this tool available for free to all users.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {!isFree && (
              <FormField
                control={form.control}
                name="price"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel>Price (USD)</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <DollarSign className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input type="number" placeholder="49.99" {...field} className="pl-9 bg-card" />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
          </div>
        )}

        {/* Keywords - Only for Web Network (Live) */}
        {listingType === 'live' && (
          <FormField
            control={form.control}
            name="keywords"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="flex items-center gap-2">
                  <Hash className="w-4 h-4" />
                  Keywords (Max 5)
                </FormLabel>
                <FormControl>
                  <Input 
                    placeholder="AI, MachineLearning, OpenSource, Python, API" 
                    {...field} 
                    className="bg-card" 
                  />
                </FormControl>
                <FormDescription>
                  Enter up to 5 keywords separated by commas. These will be used as hashtags for search.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <Button type="submit" className="w-full py-6 text-lg font-bold bg-primary hover:bg-primary/90 shadow-lg transition-all">
          Publish to Lokips
        </Button>
      </form>
    </Form>
  );
}

/**
 * SOCIAL POST FORM
 */
const postSchema = z.object({
  content: z.string().min(1, 'Content cannot be empty').max(280, 'Post too long'),
});

export function PostForm({ onSubmit }: { onSubmit: (data: any) => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [media, setMedia] = useState<string | null>(null);
  const form = useForm<z.infer<typeof postSchema>>({
    resolver: zodResolver(postSchema),
    defaultValues: { content: '' },
  });

  const handlePostSubmit = (values: z.infer<typeof postSchema>) => {
    const newPost = {
      id: Math.random().toString(36).substr(2, 9),
      userId: user?.id || 'u1',
      // Embed author information for proper display
      authorName: user?.name || user?.username || 'User',
      authorHandle: user?.username || 'user',
      authorAvatar: user?.avatar || null,
      content: values.content,
      media: media || undefined,
      likes: 0,
      comments: 0,
      shares: 0,
      reposts: 0,
      timestamp: new Date().toISOString(),
    };
    onSubmit(newPost);
    form.reset();
    setMedia(null);
  };

  return (
    <Card className="border-none shadow-md overflow-hidden bg-card/50 backdrop-blur-sm">
      <CardContent className="p-4">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handlePostSubmit)} className="space-y-4">
            <div className="flex gap-3">
              <Avatar className="h-10 w-10 border border-border">
                <AvatarImage src={user?.avatar} />
                <AvatarFallback>{user?.name?.[0]}</AvatarFallback>
              </Avatar>
              <div className="flex-1 space-y-2">
                <FormField
                  control={form.control}
                  name="content"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea
                          placeholder={t('compose.whats_latest_ai', "What's the latest in AI?")}
                          className="min-h-[100px] border-none bg-transparent focus-visible:ring-0 text-lg resize-none p-0 placeholder:text-muted-foreground/60"
                          {...field}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <AnimatePresence>
                  {media && (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="relative rounded-xl overflow-hidden border border-border"
                    >
                      <img src={media} alt="Preview" className="w-full h-48 object-cover" />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute top-2 right-2 h-8 w-8 rounded-full"
                        onClick={() => setMedia(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-center justify-between pt-2 border-t border-border/50">
                  <div className="flex items-center gap-1">
                    <Button 
                      type="button" 
                      variant="ghost" 
                      size="icon" 
                      className="text-primary hover:bg-primary/10"
                      onClick={() => setMedia('https://images.unsplash.com/photo-1749006590324-d6b2e90ab1c0?q=80&w=800')}
                    >
                      <ImageIcon className="h-5 w-5" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="text-primary hover:bg-primary/10">
                      <Video className="h-5 w-5" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="text-primary hover:bg-primary/10">
                      <Hash className="h-5 w-5" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="text-primary hover:bg-primary/10">
                      <Sparkles className="h-5 w-5" />
                    </Button>
                  </div>
                  
                  <Button 
                    type="submit" 
                    disabled={!form.watch('content').trim()}
                    className="rounded-full px-6 font-semibold bg-primary hover:bg-primary/90"
                  >
                    Post
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

/**
 * DIRECT MESSAGE FORM
 */
const messageSchema = z.object({
  content: z.string().min(1),
});

export function MessageForm({ recipientId, onSubmit }: { recipientId: string, onSubmit: (data: any) => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const form = useForm<z.infer<typeof messageSchema>>({
    resolver: zodResolver(messageSchema),
    defaultValues: { content: '' },
  });

  const handleMessageSubmit = (values: z.infer<typeof messageSchema>) => {
    const newMessage = {
      id: Math.random().toString(36).substr(2, 9),
      senderId: user?.id || 'u1',
      receiverId: recipientId,
      content: values.content,
      timestamp: new Date().toISOString(),
      status: 'sent' as const,
    };
    onSubmit(newMessage);
    form.reset();
  };

  return (
    <div className="p-4 bg-background/80 backdrop-blur-md border-t border-border">
      <Form {...form}>
        <form 
          onSubmit={form.handleSubmit(handleMessageSubmit)} 
          className="flex items-end gap-2 max-w-4xl mx-auto"
        >
          <div className="flex-1 bg-accent/50 rounded-2xl px-4 py-2 flex items-center gap-2 border border-transparent focus-within:border-primary/30 transition-all">
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground shrink-0">
              <Plus className="h-5 w-5" />
            </Button>
            <FormField
              control={form.control}
              name="content"
              render={({ field }) => (
                <FormItem className="flex-1">
                  <FormControl>
                    <Input
                      placeholder={t('messages.write_placeholder', 'Write a message...')}
                      className="border-none bg-transparent focus-visible:ring-0 shadow-none px-0"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
          <Button 
            type="submit" 
            size="icon" 
            className="h-10 w-10 rounded-full bg-primary hover:bg-primary/90 shrink-0"
            disabled={!form.watch('content').trim()}
          >
            <Send className="h-5 w-5" />
          </Button>
        </form>
      </Form>
    </div>
  );
}