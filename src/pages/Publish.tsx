import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ToolPublishSuccessModal } from '@/components/ToolPublishSuccessModal';
import {
  Rocket,
  ShieldCheck,
  Sparkles,
  Zap,
  Info,
  CheckCircle2,
  ArrowLeft,
  ExternalLink
} from 'lucide-react';
import { ROUTE_PATHS, FileFingerprint } from '@/lib/index';
import { safeSetItem, runStorageCleanup } from '@/lib/storageUtils';
import { createTool, createToolVersion } from '@/lib/api/tools';
import { uploadFile as uploadFileToServer } from '@/lib/api/users';
import { PublishToolForm } from '@/components/Forms';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/**
 * Lokips - AI Tool/Model Publishing Page
 * A high-trust interface for researchers and companies to list their innovations.
 */
export default function Publish() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading } = useAuth();
  const [isSuccess, setIsSuccess] = useState(false);
  const [submittedData, setSubmittedData] = useState<any>(null);
  const [formKey, setFormKey] = useState(Date.now()); // Force form reset
  const [dupError, setDupError] = useState<{ headline: string; details: string[] } | null>(null);

  // Proactive cleanup + migrate old weak fingerprints on mount
  useEffect(() => {
    runStorageCleanup();
    FileFingerprint.migrateExistingFingerprints();
  }, []);

  const handlePublishSubmit = async (data: any) => {
    setDupError(null);
    try {
      // ===== STEP 0: CHECK FILES FOR DUPLICATE / PLAGIARISM =====
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
      const rawFiles: File[] = data.rawFiles || [];

      if (rawFiles.length > 0) {
        const violations = await FileFingerprint.checkFiles(rawFiles, currentUser.id);

        if (violations.length > 0) {
          const isPlagiarism = violations.some((v: any) => v.type === 'plagiarism');
          const isDuplicate  = violations.some((v: any) => v.type === 'duplicate');

          const headline = isPlagiarism
            ? '⚠️ Publishing blocked — Copyrighted content detected'
            : '⚠️ Publishing blocked — Duplicate project detected';

          const details = violations.map((v: any) => {
            if (v.type === 'plagiarism') {
              return `"${v.fileName}" matches "${v.originalToolName}" published by ${v.originalPublisherName}`;
            } else {
              return `"${v.fileName}" is identical to files already published in your project "${v.originalToolName}"`;
            }
          });

          setDupError({ headline, details });

          // Notify original publishers (plagiarism only)
          if (isPlagiarism) {
            const notifiedPublishers = new Set<string>();
            violations.filter((v: any) => v.type === 'plagiarism').forEach((v: any) => {
              if (!notifiedPublishers.has(v.originalPublisherId)) {
                notifiedPublishers.add(v.originalPublisherId);
                const notif = {
                  id: 'notif-copyright-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
                  type: 'copyright_attempt',
                  userId: currentUser.id,
                  userName: currentUser.name || 'Someone',
                  userAvatar: currentUser.avatar || null,
                  targetUserId: v.originalPublisherId,
                  toolId: v.originalToolId,
                  toolName: v.originalToolName,
                  fileName: v.fileName,
                  isRead: false,
                  createdAt: Date.now(),
                };
                const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${v.originalPublisherId}`) || '[]');
                ownerNotifs.unshift(notif);
                localStorage.setItem(`lokips_notifications_${v.originalPublisherId}`, JSON.stringify(ownerNotifs));
              }
            });
          }

          // Log the attempt
          const attempts = JSON.parse(localStorage.getItem('lokips_copyright_attempts') || '[]');
          attempts.push({ id: 'ca-' + Date.now(), attempterId: currentUser.id, attempterName: currentUser.name, violations, timestamp: Date.now() });
          localStorage.setItem('lokips_copyright_attempts', JSON.stringify(attempts));
          console.log('🚫 Publishing BLOCKED — duplicate/plagiarism detected:', violations);
          return; // STOP
        }
      }

      // Get current user from localStorage for accurate publisher info
      console.log('👤 Current user:', currentUser);
      console.log('👤 Current user name:', currentUser.name);
      console.log('👤 Current user username:', currentUser.username);
      console.log('📝 Form data received:', data);
      console.log('🔧 Tool name in newTool:', data.name);
      console.log('🔧 Publisher name in newTool:', currentUser.name);
      console.log('🔧 Verification - data.name should be tool name, NOT publisher name');
      console.log('🔧 Tool name from form:', data.name);
      
      // Create the tool object with all required fields (no circular references)
      const newTool = {
        id: `tool-${Date.now()}`,
        name: data.name || 'Untitled Tool',
        description: data.description || '',
        tagline: data.tagline || data.description?.substring(0, 100) || '',
        // Use customCategory if category is "Other", otherwise use category
        category: data.category === 'Other' && data.customCategory ? data.customCategory : data.category || 'Other',
        type: data.type || 'tool',
        listingType: data.listingType || 'live',
        price: data.isFree ? 'Free' : (data.price || 'Free'),
        publisherId: currentUser.id || user?.id || 'current_user',
        sellerId: currentUser.id || user?.id || 'current_user',
        userId: currentUser.id || user?.id || 'current_user',
        publisherName: currentUser.name || currentUser.username || user?.name || 'Anonymous',
        publisherHandle: currentUser.username || currentUser.handle || user?.username || 'anonymous',
        publisherAvatar: currentUser.avatar || user?.avatar || null,
        banner: data.banner || data.bannerUrl || '',
        bannerUrl: data.banner || data.bannerUrl || '',
        imageUrl: data.banner || data.bannerUrl || '', // ✅ Add imageUrl for display
        websiteUrl: data.websiteUrl || '',
        repositoryUrl: data.repositoryUrl || '',
        technicalSpecs: data.technicalSpecs || '',
        libraries: data.libraries || [],
        createdAt: new Date().toISOString(),
        publishedAt: new Date().toISOString(),
        version: '1.0.0', // ✅ Add version
        rating: 0,
        reviews: 0,
        downloads: 0,
        commentsCount: 0,
        sharesCount: 0,
        likesCount: 0,
        useCases: Array.isArray(data.useCases) ? data.useCases : [],
        features: Array.isArray(data.features) ? data.features : [],
        pricingModel: data.isFree ? 'free' : 'paid',
        tags: Array.isArray(data.tags) ? data.tags : [], // ✅ Ensure tags is always an array
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : [], // ✅ Ensure hashtags is always an array
        allowMessages: true, // ✅ Add allowMessages
      };

      console.log('🔧 Created newTool object:', newTool);
      console.log('🔧 Tool name in newTool:', newTool.name);
      console.log('🔧 Publisher name in newTool:', newTool.publisherName);
      console.log('🔧 Verification - tool.name should be tool name, NOT publisher name');

      // Validate tool object can be stringified (no circular references)
      JSON.stringify(newTool);

      // Persist to the backend. listingType 'live' → published (visible to
      // everyone in the Marketplace); 'offline' → unpublished draft.
      const asUrl = (s: unknown): string | null =>
        typeof s === 'string' && /^(https?:\/\/|data:)/.test(s) ? s : null;
      const created = await createTool({
        name: newTool.name,
        tagline: newTool.tagline,
        description: newTool.description,
        category: newTool.category || undefined,
        image: asUrl(data.banner || data.bannerUrl),
        websiteUrl: asUrl(data.websiteUrl),
        priceInr: data.isFree ? 0 : parseInt(String(data.price ?? '').replace(/[^0-9]/g, ''), 10) || 0,
        isPublished: data.listingType !== 'offline',
        tags: Array.isArray(data.tags) ? data.tags : [],
      });
      // Use the server-assigned id for everything downstream.
      newTool.id = created.id;
      console.log('✅ Tool created on backend:', created.id);

      // ===== UPLOAD THE PROJECT LIBRARIES =====
      // Until now the attached archives never left the browser — the tool was
      // created with no file anywhere, which is why "upload successful" showed
      // nothing afterwards. Each archive goes to /uploads and becomes an
      // (owner-)approved version, so it appears in the tool's Libraries tab
      // immediately.
      const libraryFiles: File[] = Array.isArray(data.libraryFiles) ? data.libraryFiles : [];
      const failedLibraries: string[] = [];
      for (let i = 0; i < libraryFiles.length; i++) {
        const f = libraryFiles[i];
        try {
          const fileUrl = await uploadFileToServer(f);
          await createToolVersion(created.id, {
            version: libraryFiles.length > 1 ? `1.0.${i}` : '1.0.0',
            notes: `Project library: ${f.name}`,
            fileUrl,
          });
        } catch (err) {
          console.error('Library upload failed:', f.name, err);
          failedLibraries.push(f.name);
        }
      }
      if (failedLibraries.length > 0) {
        alert(
          `Your tool was published, but ${failedLibraries.length} librar${failedLibraries.length === 1 ? 'y' : 'ies'} failed to upload (${failedLibraries.join(', ')}). ` +
          'You can re-upload from the tool page.',
        );
      }

      // ===== REGISTER FINGERPRINTS — must be awaited so next publish sees them =====
      if (rawFiles.length > 0) {
        await FileFingerprint.registerProject(newTool.id, newTool.publisherId, newTool.name, rawFiles);
      }

      // Dispatch custom event to notify other components
      window.dispatchEvent(new CustomEvent('tool-published', { detail: newTool }));
      setSubmittedData(newTool);
      setIsSuccess(true);
      // ToolPublishSuccessModal handles the auto-redirect based on listingType.
      
      
    } catch (error) {
      console.error('Publish error:', error);
      alert('Error publishing tool: ' + (error as Error).message);
    }
  };

  // Show loading state to prevent authentication flash
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center">
        <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-6 animate-pulse">
          <Sparkles className="w-8 h-8 text-primary" />
        </div>
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center">
        <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-6">
          <ShieldCheck className="w-8 h-8 text-muted-foreground" />
        </div>
        <h1 className="text-2xl font-bold mb-2">Authentication Required</h1>
        <p className="text-muted-foreground max-w-md mb-8">
          Please sign in to your Lokips account to publish AI tools, models, or datasets to the Web Network.
        </p>
        <Button onClick={() => navigate(ROUTE_PATHS.HOME)} variant="default">
          Return Home
        </Button>
      </div>
    );
  }

  return (
    <>
      {/* Success Modal */}
      <ToolPublishSuccessModal
        show={isSuccess}
        toolName={submittedData?.name}
        listingType={submittedData?.listingType === 'offline' ? 'offline' : 'live'}
        onClose={() => setIsSuccess(false)}
      />

      {/* Duplicate / Plagiarism Error Banner */}
      {dupError && (
        <div style={{
          position: 'fixed', top: 80, left: '50%', transform: 'translateX(-50%)',
          background: '#FFF0F0', border: '2px solid #FF4444', borderRadius: 12,
          padding: '16px 24px', zIndex: 99999, maxWidth: 520, width: '92vw',
          boxShadow: '0 8px 32px rgba(255,68,68,0.18)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 700, fontSize: 15, color: '#CC0000', margin: '0 0 8px' }}>
                {dupError.headline}
              </p>
              {dupError.details.map((d, i) => (
                <p key={i} style={{ fontSize: 13, color: '#333', margin: '0 0 4px', paddingLeft: 10, borderLeft: '3px solid #FF4444' }}>
                  {d}
                </p>
              ))}
              <p style={{ fontSize: 12, color: '#666', marginTop: 10 }}>
                You cannot publish files that are identical to an existing project on Lokips.
                Each project must have unique source content.
              </p>
            </div>
            <button onClick={() => setDupError(null)} style={{
              background: 'none', border: 'none', fontSize: 20, cursor: 'pointer',
              color: '#999', marginLeft: 12, flexShrink: 0, lineHeight: 1
            }}>×</button>
          </div>
        </div>
      )}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        <AnimatePresence mode="wait">
          {!isSuccess && (
            <motion.div
              key="publish-form"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.4 }}
              className="space-y-8"
            >
            {/* Header Section */}
            <div className="text-center mb-8">
              <button
                onClick={() => navigate(-1)}
                className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors mb-8 group"
              >
                <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
                Back to Web Network
              </button>
              
              <div className="max-w-2xl mx-auto">
                <h1 className="linkedin-heading-xl text-foreground flex items-center justify-center gap-3 mb-4">
                  Publish Your AI Innovation
                  <Sparkles className="w-8 h-8 text-primary" />
                </h1>
                <p className="linkedin-body-lg text-muted-foreground mb-6">
                  Share your tools and models with the global Lokips community.
                  Reach thousands of developers, researchers, and enterprise buyers.
                </p>
              </div>
            </div>

            {/* Main Form Area */}
            <div className="max-w-3xl mx-auto">
              <Card className="p-8 md:p-10 border-border/60 shadow-xl shadow-primary/5 bg-card/50 backdrop-blur-sm">
                <PublishToolForm key={formKey} onSubmit={handlePublishSubmit} />
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </>
  );
}