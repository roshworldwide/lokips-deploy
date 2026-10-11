import React, { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { SEO } from '@/components/SEO';
import { motion } from 'framer-motion';
import { 
  ArrowLeft,
  Star, 
  MessageSquare, 
  Heart, 
  Share2, 
  Download,
  ExternalLink,
  Github,
  Mail,
  Phone,
  Globe,
  Calendar,
  Users,
  TrendingUp,
  Eye,
  Bookmark,
  Flag,
  Copy,
  CheckCircle2,
  Zap,
  Shield,
  Award,
  Clock,
  Cpu,
  Database,
  BarChart3,
  Code,
  Layers,
  UserPlus,
  ArrowRight,
  Upload,
  X,
  Loader2
} from 'lucide-react';
import { AITool, User, ROUTE_PATHS, FileFingerprint } from '@/lib/index';
import { demoAITools, demoUsers } from '@/data/index';
import { AIToolCard } from '@/components/Cards';
import { UniversalShareModal } from '@/components/UniversalShareModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { IMAGES } from '@/assets/images';
import { CollaborationRequestModal } from '@/components/CollaborationRequestModal';
import { CommentThread } from '@/components/CommentThread';
import { useAuth } from '@/hooks/useAuth';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { useRefresh } from '@/contexts/RefreshContext';
import { useToolInteractions } from '@/contexts/ToolInteractionsContext';
import { ToolComments } from '@/components/ToolComments';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { apiErrorMessage } from '@/lib/apiClient';
import {
  fetchTool,
  recordToolView,
  fetchToolVersions,
  fetchToolCollaborators,
  type ToolCollaborator,
  createToolVersion,
  fetchMyCollaborations,
  adaptApiTool,
  type ApiTool,
  type ApiToolVersion,
} from '@/lib/api/tools';
import { uploadFile as uploadFileToServer } from '@/lib/api/users';

// ─── Report Tool Modal ────────────────────────────────────────────────────────
function ReportToolModal({ tool, onClose }: { tool: any; onClose: () => void }) {
  const [selectedReason, setSelectedReason] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const reportReasons = [
    'Spam or misleading',
    'Inappropriate content',
    'Broken or not working',
    'Wrong category',
    'Fake or scam',
    'Copyrighted Content',
  ];
  function handleSubmit() {
    if (!selectedReason) { alert('Please select a reason.'); return; }
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const reports = JSON.parse(localStorage.getItem('lokips_tool_reports') || '[]');
    reports.push({
      id: 'report-' + Date.now(),
      toolId: tool.id,
      toolName: tool.name,
      reporterId: currentUser.id,
      reporterName: currentUser.name,
      reason: selectedReason,
      additionalInfo,
      timestamp: Date.now(),
    });
    localStorage.setItem('lokips_tool_reports', JSON.stringify(reports));
    if (selectedReason === 'Copyrighted Content') {
      const publisherId = tool.publisherId || tool.userId;
      if (publisherId) {
        const copyrightReportNotif = {
          id: 'notif-copyright-report-' + Date.now(),
          type: 'copyright_report',
          userId: currentUser.id,
          userName: currentUser.name || 'Someone',
          userAvatar: currentUser.avatar || null,
          targetUserId: publisherId,
          toolId: tool.id,
          toolName: tool.name,
          reporterName: currentUser.name || 'Someone',
          additionalInfo,
          isRead: false,
          createdAt: Date.now(),
        };
        const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${publisherId}`) || '[]');
        ownerNotifs.unshift(copyrightReportNotif);
        localStorage.setItem(`lokips_notifications_${publisherId}`, JSON.stringify(ownerNotifs));
        console.log('🚩 Copyright report filed for tool:', tool.id);
      }
    }
    alert('Report submitted. Thank you for helping keep Lokips safe.');
    onClose();
  }
  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#FFFFFF', borderRadius: 16, width: '90%', maxWidth: 400,
          maxHeight: '80vh', overflow: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Report Tool</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '12px 20px' }}>
          <p style={{ fontSize: 14, color: '#536471', margin: '0 0 12px' }}>Why are you reporting this tool?</p>
          {reportReasons.map(reason => {
            const isSelected = selectedReason === reason;
            const isCopyright = reason === 'Copyrighted Content';
            return (
              <div
                key={reason}
                onClick={() => setSelectedReason(reason)}
                style={{
                  padding: '12px 14px', borderRadius: 10, marginBottom: 6, cursor: 'pointer',
                  border: isSelected ? '2px solid #1D9BF0' : '1px solid #EFF3F4',
                  background: isSelected ? '#F0F8FF' : '#FFFFFF',
                  display: 'flex', alignItems: 'flex-start', gap: 10,
                }}
              >
                <div style={{
                  width: 18, height: 18, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                  border: isSelected ? '5px solid #1D9BF0' : '2px solid #CFD9DE',
                  background: '#FFFFFF',
                }} />
                <div>
                  <span style={{ fontSize: 14, fontWeight: isSelected ? 600 : 400, color: '#0F1419' }}>
                    {reason}
                  </span>
                  {isCopyright && (
                    <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>
                      This project contains files or content copied from another project without permission.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          {selectedReason && (
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
                {selectedReason === 'Copyrighted Content'
                  ? 'Which project was copied? Provide the original project name or link.'
                  : 'Additional details (optional)'}
              </label>
              <textarea
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                placeholder={selectedReason === 'Copyrighted Content'
                  ? 'e.g., Original project: "AI Dashboard Pro" by @username'
                  : 'Tell us more about the issue...'}
                rows={3}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1px solid #CFD9DE', fontSize: 14, resize: 'none', boxSizing: 'border-box' }}
              />
            </div>
          )}
        </div>
        <div style={{ padding: '12px 20px 20px' }}>
          <button
            onClick={handleSubmit}
            disabled={!selectedReason}
            style={{
              width: '100%', padding: 14, borderRadius: 9999, fontSize: 14, fontWeight: 700,
              background: selectedReason ? '#F4212E' : '#CFD9DE',
              color: '#FFFFFF', border: 'none',
              cursor: selectedReason ? 'pointer' : 'not-allowed',
            }}
          >Submit Report</button>
        </div>
      </div>
    </div>
  );
}

export default function ToolDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  // The tool page is public (2026-10-11); collaborating on one is not.
  const { requireAuth } = useAuthGate();
  const { tools: allTools } = useRefresh(); // Get all tools (demo + user-published + refresh)
  const { isToolLiked, isToolSaved, likeTool, unlikeTool, saveTool, unsaveTool } = useUserInteractions();

const [showShareModal, setShowShareModal] = useState(false);
  const [showCollaborationModal, setShowCollaborationModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDescription, setUploadDescription] = useState('');
const [expandedCollaboratorId, setExpandedCollaboratorId] = useState<string | null>(null);
  // ── tick to force-recompute collaborationStatus after sending a request ──
  const [collaborationTick, setCollaborationTick] = useState(0);
  // ── API-sourced collaboration + version state ──
  const [apiTool, setApiTool] = useState<ApiTool | null>(null);
  const [myVersions, setMyVersions] = useState<ApiToolVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [amAcceptedCollaborator, setAmAcceptedCollaborator] = useState(false);
  const [requestSentThisSession, setRequestSentThisSession] = useState(false);

  // Fallback fetch for a freshly-published tool not yet in the RefreshContext list.
  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetchTool(id).then((t) => { if (!cancelled) setApiTool(t); }).catch(() => { if (!cancelled) setApiTool(null); });
    // Opening the page is a view (server dedups per viewer per hour; owner
    // views are ignored server-side) — same as Android's ToolDetailScreen.
    void recordToolView(id).catch(() => {});
    return () => { cancelled = true; };
  }, [id]);

  // My version submissions (owner sees all; collaborators see only their own) +
  // whether I'm an accepted collaborator. Re-runs after a request/upload (tick).
  React.useEffect(() => {
    if (!id) { setMyVersions([]); setAmAcceptedCollaborator(false); return; }
    // Approved libraries are public now, so this runs signed-out too — the
    // Libraries tab used to be blank for everyone but the uploader.
    setVersionsLoading(true);
    fetchToolVersions(id).then(setMyVersions).catch(() => setMyVersions([])).finally(() => setVersionsLoading(false));
    if (!currentUser) { setAmAcceptedCollaborator(false); return; }
    fetchMyCollaborations().then((c) => setAmAcceptedCollaborator(c.collaborating.some((t) => t.id === id))).catch(() => {});
  }, [id, currentUser, collaborationTick]);

  // Accepted collaborators — public endpoint so the tab matches Manage
  // Projects. Previously there was no endpoint and the tab always read zero.
  const [collaborators, setCollaborators] = useState<ToolCollaborator[]>([]);
  const [collaboratorsLoading, setCollaboratorsLoading] = useState(false);
  React.useEffect(() => {
    if (!id) { setCollaborators([]); return; }
    let cancelled = false;
    setCollaboratorsLoading(true);
    fetchToolCollaborators(id)
      .then((list) => { if (!cancelled) setCollaborators(list); })
      .catch(() => { if (!cancelled) setCollaborators([]); })
      .finally(() => { if (!cancelled) setCollaboratorsLoading(false); });
    return () => { cancelled = true; };
  }, [id, collaborationTick]);

  // 'none' | 'pending' | 'accepted'
  const collaborationStatus = React.useMemo(() => {
    if (!currentUser || !id) return 'none';
    if (amAcceptedCollaborator) return 'accepted';
    if (requestSentThisSession) return 'pending';
    // Server-persisted state, so a reload still shows "Request Sent".
    if (apiTool?.myCollaborationStatus === 'pending') return 'pending';
    if (apiTool?.myCollaborationStatus === 'accepted') return 'accepted';
    return 'none';
  }, [currentUser, id, amAcceptedCollaborator, requestSentThisSession, apiTool]);

  const collaborationRequested = collaborationStatus !== 'none';

  // Whether I already have a PENDING upload for this tool.
  const hasAlreadyUploaded = React.useMemo(
    () => myVersions.some((v) => v.status === 'pending'),
    [myVersions],
  );

  // My versions grouped by uploader, in the upload shape the render expects.
  const versionsByUploader = React.useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const v of myVersions) {
      (map[v.uploaderId] ??= []).push({
        id: v.id,
        fileName: v.fileUrl ? decodeURIComponent(v.fileUrl.split('/').pop() || 'attachment') : `Version ${v.version}`,
        fileSize: '',
        description: v.notes || '',
        status: v.status,
        uploadedAt: v.createdAt,
      });
    }
    return map;
  }, [myVersions]);
  // CRITICAL: Scroll to top when tool detail opens
  // ── One-time fingerprint migration for legacy projects ──
  React.useEffect(() => {
    try { FileFingerprint.migrateExistingFingerprints(); } catch (e) { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    // Scroll the XLayout scroll container to top (it's the real scroll container, not window)
    const scrollContainer = document.getElementById('main-scroll-container');
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, [id]); // Re-run when tool ID changes
  const [showContactInfo, setShowContactInfo] = useState(false);

  // Find the tool by ID - search in all tools (demo + user-published + refresh)
  const tool = useMemo(() => {
    // Search in allTools from RefreshContext (includes demo + API tools).
    const foundTool = allTools.find(t => t.id === id);
    if (foundTool) return foundTool;
    // Fallback to the directly-fetched API tool (e.g. freshly published, not yet
    // in the RefreshContext list).
    if (apiTool && apiTool.id === id) return adaptApiTool(apiTool) as typeof foundTool;
    return null;
  }, [id, allTools, apiTool]);

  // Find the seller/publisher - check both demoUsers and localStorage users
  const seller = useMemo(() => {
    if (!tool) return null;
    
    // First try to find in demoUsers (for demo tools)
    const demoSeller = demoUsers.find(u => u.id === tool.sellerId || u.id === tool.publisherId || u.id === tool.userId);
    if (demoSeller) return demoSeller;
    
    // Then try to find in localStorage users (for user-published tools)
    const allUsersJson = localStorage.getItem('lokips_all_users');
    if (allUsersJson) {
      try {
        const allUsers = JSON.parse(allUsersJson);
        const localUser = allUsers.find((u: User) => 
          u.id === tool.sellerId || u.id === tool.publisherId || u.id === tool.userId
        );
        if (localUser) return localUser;
      } catch (error) {
        console.error('Error parsing lokips_all_users:', error);
      }
    }
    
    // Fallback: create a basic user object from tool data
    return {
      id: tool.sellerId || tool.publisherId || tool.userId || 'unknown',
      name: tool.publisherName || 'Unknown Publisher',
      username: tool.publisherHandle || 'unknown',
      avatar: tool.publisherAvatar || null,
      bio: '',
      followers: 0, // Real follower count, not random
      following: 0,
      isVerified: false,
    } as User;
  }, [tool]);

  // Check if this is an offline project (Profile only)
  const isOfflineProject = tool?.listingType === 'offline';

  // Find related tools based on tags, hashtags, and category
  const relatedTools = useMemo(() => {
    if (!tool) return [];
    
    return allTools
      .filter(t => t.id !== tool.id) // Exclude current tool
      .filter(t => {
        // Match by category
        if (t.category === tool.category) return true;
        
        // Match by tags - ✅ Check if tags exist first
        if (tool.tags && Array.isArray(tool.tags) && t.tags && Array.isArray(t.tags)) {
          const hasMatchingTags = tool.tags.some(tag => 
            t.tags.some(tTag => tTag.toLowerCase().includes(tag.toLowerCase()))
          );
          if (hasMatchingTags) return true;
        }
        
        // Match by hashtags
        if (tool.hashtags && Array.isArray(tool.hashtags) && t.hashtags && Array.isArray(t.hashtags)) {
          const hasMatchingHashtags = tool.hashtags.some(hashtag => 
            t.hashtags!.some(tHashtag => tHashtag.toLowerCase() === hashtag.toLowerCase())
          );
          if (hasMatchingHashtags) return true;
        }
        
        return false;
      })
      .slice(0, 6); // Limit to 6 related tools
  }, [tool, allTools]);
  
  // Like/save state comes from the SHARED server-truth store, so the number
  // here and the number on the Web Network card are the same value.
  const { get: getEngagement, toggleLike: toggleToolLike, toggleSave: toggleToolSave, seed: seedEngagement, recordView } = useToolInteractions();
  const engagement = getEngagement({
    id: tool?.id ?? '',
    likesCount: (tool as { likesCount?: number } | null)?.likesCount,
    commentsCount: (tool as { commentsCount?: number } | null)?.commentsCount,
    viewsCount: (tool as { viewsCount?: number } | null)?.viewsCount,
  });
  const isLiked = engagement.isLiked;
  const isBookmarked = engagement.isSaved;

  // Seed the store from the server payload, and count this visit once.
  React.useEffect(() => {
    if (apiTool) seedEngagement(apiTool, { force: true });
  }, [apiTool, seedEngagement]);
  React.useEffect(() => {
    if (id) recordView(id);
  }, [id, recordView]);

  // Handle like toggle
  const handleLikeToggle = () => {
    if (!tool) return;
    void toggleToolLike(tool.id);
  };
  
  // Handle bookmark toggle
  const handleBookmarkToggle = () => {
    if (!tool) return;
    void toggleToolSave(tool.id);
  };

  const handleFileUpload = async () => {
    if (!uploadFile) {
      alert('Please select a file');
      return;
    }
    // Prompt rather than alert() — the visitor can sign in without
    // losing the page.
    if (!requireAuth('submit a file to a tool')) return;

    try {
      // 1) upload the file to /uploads, 2) create a pending version submission.
      // The backend notifies the owner; approval/rejection happens in Manage Projects.
      const fileUrl = await uploadFileToServer(uploadFile);
      await createToolVersion(tool.id, {
        version: `rev-${Date.now().toString(36)}`,
        notes: uploadDescription || undefined,
        fileUrl,
      });

      // Local anti-plagiarism fingerprint (kept; not a source of truth).
      FileFingerprint.registerCollaborationFile(
        tool.id,
        tool.publisherId || tool.userId,
        uploadFile,
      ).catch(console.error);

      setUploadFile(null);
      setUploadDescription('');
      setShowUploadModal(false);
      setCollaborationTick((t) => t + 1); // refresh myVersions / hasAlreadyUploaded
      alert('File uploaded successfully! Waiting for owner approval.');
    } catch (e) {
      alert(apiErrorMessage(e));
    }
  };

  if (!tool) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Tool Not Found</h1>
          <p className="text-muted-foreground mb-6">The tool you're looking for doesn't exist.</p>
          <Button onClick={() => navigate(ROUTE_PATHS.AI_NETWORK)}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Web Network
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEO 
        title={tool?.name || 'AI Tool'}
        description={tool?.tagline || 'Discover innovative AI tools and services on Lokips.'}
        keywords={`${tool?.name}, AI tool, ${tool?.category}, artificial intelligence, ${tool?.type}`}
        canonical={`${window.location.origin}/tool/${id}`}
      />
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 tool-detail-layout">
          
          {/* Main Content Area */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Tool Header */}
            <div className="space-y-4">
              {/* Back Button and Actions */}
              <div className="flex items-center justify-between mb-4">
                <Button 
                  variant="ghost" 
                  onClick={() => navigate(ROUTE_PATHS.MARKETPLACE)}
                  className="flex items-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Web Network
                </Button>
                
                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleBookmarkToggle}
                    className={isBookmarked ? "bg-primary text-primary-foreground" : ""}
                  >
                    <Bookmark className="w-4 h-4 mr-2" />
                    {isBookmarked ? "Saved" : "Save"}
                  </Button>
                  
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => setShowShareModal(true)}
                  >
                    <Share2 className="w-4 h-4 mr-2" />
                    Share
                  </Button>
                  
                  <Button variant="outline" size="sm" onClick={() => setShowReportModal(true)}>
                    <Flag className="w-4 h-4 mr-2" />
                    Report
                  </Button>
                </div>
              </div>
              
              {/* Tool Image and Basic Info */}
              <div className="flex flex-col md:flex-row gap-6">
                <div className="flex-shrink-0">
                  <img 
                    src={tool.imageUrl} 
                    alt={tool.name}
                    className="w-40 h-40 rounded-2xl object-cover border border-border shadow-lg"
                  />
                </div>
                
                <div className="flex-1 space-y-4">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <h1 className="linkedin-heading-xl">{tool.name}</h1>
                      <Badge variant="secondary" className="text-xs">
                        {tool.type.toUpperCase()}
                      </Badge>
                      {tool.type === 'API Keys' && (
                        <Badge variant="outline" className="text-xs">
                          API
                        </Badge>
                      )}
                    </div>
                    <p className="linkedin-body-lg text-muted-foreground">{tool.tagline}</p>
                  </div>
                  
                  {/* Interactive Engagement Stats */}
                  <div className="flex items-center gap-8 flex-wrap">
                    {/* Comments - Hide for offline projects */}
                    {!isOfflineProject && (
                      <button 
                        className="flex items-center gap-1.5 text-muted-foreground hover:text-primary transition-colors group"
                        onClick={() => {
                          // Scroll to comments section
                          const commentsSection = document.getElementById('comments-section');
                          if (commentsSection) {
                            commentsSection.scrollIntoView({ behavior: 'smooth' });
                          }
                        }}
                      >
                        <MessageSquare className="w-5 h-5" />
                        <span className="text-sm font-medium">{tool.commentsCount}</span>
                      </button>
                    )}
                    
                    {/* Impressions */}
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <BarChart3 className="w-5 h-5" />
                      <span className="text-sm font-medium">{tool.impressions || 0}</span>
                    </div>
                    
                    {/* Likes - Hide for offline projects */}
                    {!isOfflineProject && (
                      <button 
                        className={`flex items-center gap-1.5 transition-colors group ${
                          isLiked ? 'text-red-500' : 'text-muted-foreground hover:text-red-500'
                        }`}
                        onClick={handleLikeToggle}
                      >
                        <Heart className={`w-5 h-5 ${
                          isLiked ? 'fill-current' : ''
                        }`} />
                        <span className="text-sm font-medium w-[48px] inline-block text-left">
                          {tool.likesCount + (isLiked ? 1 : 0)}
                        </span>
                      </button>
                    )}
                    
                    {/* Share - Icon only, no count */}
                    <button 
                      className="flex items-center gap-1.5 text-muted-foreground hover:text-green-600 transition-colors group"
                      onClick={() => setShowShareModal(true)}
                      title="Share"
                    >
                      <Share2 className="w-5 h-5" />
                    </button>
                  </div>
                  
                  {/* Tags and Category */}
                  <div className="flex flex-wrap gap-2.5">
                    <Badge variant="default" className="bg-primary/10 text-primary px-3 py-1">
                      {tool.category}
                    </Badge>
                    {tool.tags.map((tag, index) => (
                      <Badge key={index} variant="secondary" className="px-3 py-1">
                        {tag}
                      </Badge>
                    ))}
                    {tool.hashtags && tool.hashtags.map((hashtag, index) => (
                      <Badge key={`hashtag-${index}`} variant="outline" className="text-primary px-3 py-1">
                        {hashtag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
              
              
              {/* Action Buttons */}
              <div className="flex flex-wrap gap-4">
                {/* Try Now Button - Always show if websiteUrl exists, or show appropriate text */}
                <Button size="lg" className="px-8" asChild={!!tool.websiteUrl}>
                  {tool.websiteUrl ? (
                    <a 
                      href={tool.websiteUrl.startsWith('http') ? tool.websiteUrl : `https://${tool.websiteUrl}`} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        console.log('Try Now clicked - URL:', tool.websiteUrl);
                      }}
                    >
                      <ArrowRight className="w-5 h-5 mr-2" />
                      Try Now
                    </a>
                  ) : !isOfflineProject ? (
                    <span>
                      {tool.price === 'free' ? (
                        <>
                          <ArrowRight className="w-5 h-5 mr-2" />
                          Try Free
                        </>
                      ) : (
                        <>
                          <Zap className="w-5 h-5 mr-2" />
                          Get for ₹{tool.price} {tool.pricingType && `(${tool.pricingType})`}
                        </>
                      )}
                    </span>
                  ) : (
                    <span>
                      <ArrowRight className="w-5 h-5 mr-2" />
                      View Project
                    </span>
                  )}
                </Button>
                
                {tool.demoUrl && (
                  <Button variant="outline" size="lg" asChild>
                    <a href={tool.demoUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="w-5 h-5 mr-2" />
                      Try Demo
                    </a>
                  </Button>
                )}
                
                {/* Like Button - Hide for offline projects */}
                {!isOfflineProject && (
                  <Button 
                    variant="outline" 
                    size="lg"
                    onClick={handleLikeToggle}
                    className={isLiked ? "text-red-500 border-red-200" : ""}
                  >
                    <Heart className={`w-5 h-5 mr-2 ${isLiked ? 'fill-current' : ''}`} />
                    {isLiked ? 'Liked' : 'Like'}
                  </Button>
                )}
              </div>
            </div>

            {/* Detailed Information Tabs */}
            <div>
              <Tabs defaultValue="overview" className="w-full">
                <TabsList className="w-full overflow-x-auto flex justify-start gap-1 tool-tabs" style={{ flexWrap: 'nowrap' }}>
                  <TabsTrigger value="overview" className="flex-shrink-0 px-4 py-2 text-sm">Overview</TabsTrigger>
                  <TabsTrigger value="codes" className="flex-shrink-0 px-4 py-2 text-sm">Libraries</TabsTrigger>
                  {/* Comments Tab - Hide for offline projects */}
                  {!isOfflineProject && (
                    <TabsTrigger value="comments" className="flex-shrink-0 px-4 py-2 text-sm">Comments</TabsTrigger>
                  )}
                  <TabsTrigger value="collaborators" className="flex-shrink-0 px-4 py-2 text-sm">Collaborators</TabsTrigger>
                </TabsList>
                
                <TabsContent value="overview" className="space-y-4 mt-4">
                  {/* Description */}
                  <Card>
                    <CardHeader>
                      <h3 className="text-lg font-semibold">Description</h3>
                    </CardHeader>
                    <CardContent>
                      <p className="text-muted-foreground leading-relaxed">{tool.description}</p>
                    </CardContent>
                  </Card>
                  
                  {/* Use Cases */}
                  {tool.useCases && (
                    <Card>
                      <CardHeader>
                        <h3 className="text-lg font-semibold">Use Cases</h3>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {tool.useCases.map((useCase, index) => (
                            <div key={index} className="flex items-center gap-3 p-3 rounded-lg bg-accent/30">
                              <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                              <span>{useCase}</span>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                  
                  {/* Links */}
                  {(tool.documentation || tool.githubUrl || tool.demoUrl) && (
                    <Card>
                      <CardHeader>
                        <h3 className="text-lg font-semibold">Resources</h3>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-wrap gap-3">
                          {tool.documentation && (
                            <Button variant="outline" asChild>
                              <a href={tool.documentation} target="_blank" rel="noopener noreferrer">
                                <Globe className="w-4 h-4 mr-2" />
                                Documentation
                              </a>
                            </Button>
                          )}
                          {tool.githubUrl && (
                            <Button variant="outline" asChild>
                              <a href={tool.githubUrl} target="_blank" rel="noopener noreferrer">
                                <Github className="w-4 h-4 mr-2" />
                                GitHub
                              </a>
                            </Button>
                          )}
                          {tool.demoUrl && (
                            <Button variant="outline" asChild>
                              <a href={tool.demoUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="w-4 h-4 mr-2" />
                                Live Demo
                              </a>
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
                
                <TabsContent value="codes" className="space-y-4 mt-4">
                  {/* Uploaded libraries (tool_versions). This tab used to read a
                      client-only `tool.libraries` field that never existed on
                      API tools, so it rendered blank however many were up. */}
                  <Card>
                    <CardHeader>
                      <h3 className="text-lg font-semibold flex items-center gap-2">
                        <Database className="w-5 h-5" />
                        Uploaded Libraries ({myVersions.length})
                      </h3>
                    </CardHeader>
                    <CardContent>
                      {versionsLoading ? (
                        <div className="py-8 flex justify-center">
                          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                        </div>
                      ) : myVersions.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                          No libraries uploaded yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {myVersions.map((v) => {
                            const fileName = v.fileUrl
                              ? decodeURIComponent(v.fileUrl.split('/').pop() || `Version ${v.version}`)
                              : `Version ${v.version}`;
                            return (
                              <div key={v.id} className="flex items-center gap-3 p-3 border border-border rounded-lg">
                                <span className="text-lg flex-shrink-0">{getFileIcon(fileName)}</span>
                                <div className="flex-1 min-w-0">
                                  <div className="font-medium text-sm truncate font-mono">{fileName}</div>
                                  <div className="text-xs text-muted-foreground truncate">
                                    v{v.version}
                                    {v.notes ? ` · ${v.notes}` : ''}
                                    {' · '}
                                    {new Date(v.createdAt).toLocaleDateString()}
                                  </div>
                                </div>
                                <Badge
                                  variant={v.status === 'approved' ? 'default' : 'secondary'}
                                  className="text-[10px] capitalize flex-shrink-0"
                                >
                                  {v.status}
                                </Badge>
                                {v.fileUrl && (
                                  <a
                                    href={v.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-primary hover:underline flex-shrink-0"
                                  >
                                    Open
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Legacy client-side library payloads + GitHub links */}
                  {(tool.libraries && tool.libraries.length > 0) || tool.githubUrl || tool.repositoryUrl || tool.hasCodeLibrary ? (
                    <Card>
                      <CardHeader>
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                          <Code className="w-5 h-5" />
                          Code Libraries & Resources
                        </h3>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-4">
                          {/* Uploaded Libraries */}
                          {tool.libraries && tool.libraries.length > 0 && (
                            <div className="space-y-4">
                              <h4 className="font-medium flex items-center gap-2">
                                <Database className="w-4 h-4" />
                                Code Libraries ({tool.libraries.length})
                              </h4>
                              {tool.libraries.map((lib: any, libIndex: number) => (
                                <div key={libIndex} className="border border-border rounded-lg overflow-hidden">
                                  {/* Extracted Files List */}
                                  {lib.extractedFiles && lib.extractedFiles.length > 0 ? (
                                    <div className="max-h-[400px] overflow-y-auto">
                                      {lib.extractedFiles
                                        .filter((file: any) => !file.isDirectory)
                                        .map((file: any, fileIndex: number) => (
                                        <div
                                          key={fileIndex}
                                          className="px-4 py-2 hover:bg-muted/50 transition-colors flex items-center justify-between border-b border-border/50 last:border-0"
                                          style={{ paddingLeft: `${1 + (file.depth || 0) * 1.5}rem` }}
                                        >
                                          <div className="flex items-center gap-2 flex-1 min-w-0">
                                            <span className="text-base flex-shrink-0">
                                              {getFileIcon(file.displayName || file.name)}
                                            </span>
                                            <span className="text-sm truncate font-mono">
                                              {file.displayName || file.name}
                                            </span>
                                          </div>
                                          <span className="text-xs text-muted-foreground ml-4 flex-shrink-0">
                                            {formatFileSize(file.size || 0)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="p-4 text-center text-sm text-muted-foreground">
                                      No files to display
                                    </div>
                                  )}
                                  
                                  {/* Download Zip Button at Bottom */}
                                  <div className="p-3 bg-muted/20 border-t border-border flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <Code className="w-4 h-4 text-muted-foreground" />
                                      <span className="text-sm font-medium">{lib.zipFileName || 'library.zip'}</span>
                                      <span className="text-xs text-muted-foreground">
                                        ({lib.zipFileSize ? `${(lib.zipFileSize / 1024).toFixed(2)} KB` : 'Unknown size'})
                                      </span>
                                    </div>
                                    <Button 
                                      variant="outline" 
                                      size="sm"
                                      onClick={() => {
                                        // Check if user is publisher or collaborator
                                        const isPublisher = currentUser?.id === tool.publisherId || currentUser?.id === tool.userId;
                                        const isCollaborator = tool.collaborators?.includes(currentUser?.id || '');
                                        
                                        if (isPublisher || isCollaborator) {
                                          // Download the zip file
                                          if (lib.zipFileData) {
                                            const link = document.createElement('a');
                                            link.href = lib.zipFileData;
                                            link.download = lib.zipFileName || 'library.zip';
                                            document.body.appendChild(link);
                                            link.click();
                                            document.body.removeChild(link);
                                          } else {
                                            alert('File data not available');
                                          }
                                        } else {
                                          alert('Collaborate to download the files. Request collaboration from the publisher to access these resources.');
                                        }
                                      }}
                                    >
                                      <Download className="w-4 h-4 mr-2" />
                                      Download Zip
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          
                          {/* GitHub/Repository URL */}
                          {(tool.githubUrl || tool.repositoryUrl) && (
                            <div className="flex items-center gap-3 p-4 rounded-lg bg-accent/20">
                              <Github className="w-6 h-6 text-primary" />
                              <div className="flex-1">
                                <h4 className="font-medium">Repository</h4>
                                <p className="text-sm text-muted-foreground">Access source code and documentation</p>
                              </div>
                              <Button variant="outline" size="sm" asChild>
                                <a href={tool.githubUrl || tool.repositoryUrl} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink className="w-4 h-4 mr-2" />
                                  View Code
                                </a>
                              </Button>
                            </div>
                          )}
                          
                          {tool.technicalSpecs && (
                            <div>
                              <h4 className="font-medium mb-2">Technical Specifications</h4>
                              <p className="text-muted-foreground leading-relaxed">{tool.technicalSpecs}</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ) : null}
                  
                  
                  {/* Performance Metrics */}
                  {(tool.accuracy || tool.performance || tool.modelSize) && (
                    <Card>
                      <CardHeader>
                        <h3 className="text-lg font-semibold">Performance Metrics</h3>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {tool.accuracy && (
                            <div className="p-4 rounded-lg bg-accent/20 text-center">
                              <Award className="w-8 h-8 text-primary mx-auto mb-2" />
                              <h4 className="font-medium text-sm text-muted-foreground">Accuracy</h4>
                              <p className="text-lg font-semibold">{tool.accuracy}</p>
                            </div>
                          )}
                          {tool.performance && (
                            <div className="p-4 rounded-lg bg-accent/20 text-center">
                              <Zap className="w-8 h-8 text-primary mx-auto mb-2" />
                              <h4 className="font-medium text-sm text-muted-foreground">Performance</h4>
                              <p className="text-lg font-semibold">{tool.performance}</p>
                            </div>
                          )}
                          {tool.modelSize && (
                            <div className="p-4 rounded-lg bg-accent/20 text-center">
                              <Database className="w-8 h-8 text-primary mx-auto mb-2" />
                              <h4 className="font-medium text-sm text-muted-foreground">Model Size</h4>
                              <p className="text-lg font-semibold">{tool.modelSize}</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                  
                  {/* System Requirements */}
                  {tool.requirements && (
                    <Card>
                      <CardHeader>
                        <h3 className="text-lg font-semibold">System Requirements</h3>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-start gap-3">
                          <Cpu className="w-5 h-5 text-primary mt-0.5 flex-shrink-0" />
                          <p className="text-muted-foreground">{tool.requirements}</p>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
                
                {/* Comments Tab Content - Hide for offline projects */}
                {!isOfflineProject && (
                  <TabsContent value="comments" className="mt-4" id="comments-section">
                    {/* X.com-Style Threaded Comments - Exact Same as Social Posts */}
                    <div className="border border-border rounded-lg p-4 bg-card">
                      {/* Server-backed comments (GET/POST /tools/:id/comments).
                          The old CommentThread stored them in localStorage, so a
                          desktop comment never reached the backend and the count
                          stayed 0 for everyone else. */}
                      <ToolComments toolId={tool.id} />
                    </div>
                  </TabsContent>
                )}
                
                <TabsContent value="collaborators" className="space-y-4 mt-4">
                  {/* Accepted collaborators — same source of truth as Manage
                      Projects (GET /tools/:id/collaborators). */}
                  <Card>
                    <CardHeader>
                      <h3 className="text-lg font-semibold flex items-center gap-2">
                        <Users className="w-5 h-5" />
                        Collaborators ({collaborators.length})
                      </h3>
                    </CardHeader>
                    <CardContent>
                      {collaboratorsLoading ? (
                        <div className="py-8 flex justify-center">
                          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                        </div>
                      ) : collaborators.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                          No collaborators yet. Accepted collaboration requests appear here.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {collaborators.map((c) => (
                            <div
                              key={c.id}
                              className="flex items-center gap-3 p-3 border border-border rounded-lg cursor-pointer hover:bg-muted/40 transition-colors"
                              onClick={() => navigate(`/profile/${c.username}`)}
                            >
                              <Avatar className="w-10 h-10">
                                {c.avatar && <AvatarImage src={c.avatar} />}
                                <AvatarFallback>{(c.name || c.username || 'U').charAt(0).toUpperCase()}</AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="font-semibold text-sm truncate">{c.name}</div>
                                <div className="text-xs text-muted-foreground truncate">@{c.username}</div>
                              </div>
                              <Badge variant="secondary" className="text-[10px]">Collaborator</Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="hidden">
                    <CardHeader>
                      <h3 className="text-lg font-semibold">Comments ({tool.commentsCount})</h3>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Sample Comments */}
                      {[
                        {
                          id: '1',
                          user: { name: 'Sarah Chen', username: 'sarah_ai', avatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop' },
                          content: 'This tool has been incredibly helpful for my AI projects. The performance is outstanding!',
                          timestamp: '2 hours ago',
                          likes: 12
                        },
                        {
                          id: '2', 
                          user: { name: 'Marcus Thorne', username: 'marcus_dev', avatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop' },
                          content: 'Great documentation and easy to integrate. Highly recommend for anyone working with LLMs.',
                          timestamp: '5 hours ago',
                          likes: 8
                        },
                        {
                          id: '3',
                          user: { name: 'Alex Rivera', username: 'alex_ml', avatar: 'https://images.unsplash.com/photo-1764391801025-9cee2194f564?q=80&w=200&h=200&fit=crop' },
                          content: 'The API is well-designed and the response times are excellent. Worth every penny!',
                          timestamp: '1 day ago',
                          likes: 15
                        }
                      ].map((comment) => (
                        <div key={comment.id} className="flex gap-3 p-4 border border-border rounded-lg">
                          <Avatar className="w-10 h-10">
                            <AvatarImage src={comment.user.avatar} />
                            <AvatarFallback>{comment.user.name.charAt(0)}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold text-sm">{comment.user.name}</span>
                              <span className="text-xs text-muted-foreground">@{comment.user.username}</span>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-muted-foreground">{comment.timestamp}</span>
                            </div>
                            <p className="text-sm mb-2">{comment.content}</p>
                            <div className="flex items-center gap-4">
                              <button className="flex items-center gap-1 text-xs text-muted-foreground hover:text-red-500 transition-colors">
                                <Heart className="w-3 h-3" />
                                <span>{comment.likes}</span>
                              </button>
                              <button className="text-xs text-muted-foreground hover:text-primary transition-colors">
                                Reply
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </TabsContent>
                
                <TabsContent value="collaborators" className="space-y-4 mt-4">
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold flex items-center gap-2">
                          <Users className="w-5 h-5" />
                          Collaborators
                        </h3>
                        {/* Show different buttons based on ownership */}
                        {(() => {
                          const isOwner = currentUser?.id === tool.publisherId || currentUser?.id === tool.userId;
                          // Support both old format (string[]) and new format ({userId, userName, ...}[])
                          const isCollaborator = tool.collaborators?.some((c: any) =>
                            typeof c === 'string' ? c === currentUser?.id : c.userId === currentUser?.id
                          );
                          
                          if (isOwner) {
                            // Owner: Show "Invite Collaboration" button
                            return (
                              <Button 
                                variant="outline" 
                                size="sm"
                                onClick={() => {
                                  if (!requireAuth('collaborate on tools')) return;
                                  setShowCollaborationModal(true);
                                }}
                              >
                                <UserPlus className="w-4 h-4 mr-2" />
                                Invite Collaboration
                              </Button>
                            );
                          } else if (!isCollaborator) {
                            // Non-owner, non-collaborator: Check if company publisher has no libraries
                            const publisherJson = localStorage.getItem('lokips_all_users') || '[]';
                            let publisherUsers: any[] = [];
                            try { publisherUsers = JSON.parse(publisherJson); } catch {}
                            const publisher = publisherUsers.find((u: any) => u.id === tool.publisherId || u.id === tool.userId);
                            const isCompanyTool = publisher?.type === 'company';
                            const hasLibraries = tool.libraries && tool.libraries.length > 0;

                            if (isCompanyTool && !hasLibraries) {
                              return (
                                <span className="text-sm text-muted-foreground italic px-3 py-1">
                                  No libraries uploaded.
                                </span>
                              );
                            }
                            // Show button based on collaboration status
                            if (collaborationStatus === 'accepted') {
                              return null; // They are in collaborators list already (or will be shown there)
                            }
                            return (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  if (collaborationRequested) return;
                                  if (!requireAuth('collaborate on tools')) return;
                                  setShowCollaborationModal(true);
                                }}
                                disabled={collaborationRequested}
                              >
                                <UserPlus className="w-4 h-4 mr-2" />
                                {collaborationStatus === 'pending' ? 'Request Sent' : 'Request Collaboration'}
                              </Button>
                            );
                          } else {
                            // Collaborator: Show "Upload Update" button — but only if no pending upload
                            return (
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => {
                                  if (hasAlreadyUploaded) {
                                    alert('You already have a pending upload for this project. Please wait for the publisher to review it before uploading again.');
                                    return;
                                  }
                                  setShowUploadModal(true);
                                }}
                                disabled={hasAlreadyUploaded}
                                title={hasAlreadyUploaded ? 'Upload pending review' : ''}
                              >
                                <Upload className="w-4 h-4 mr-2" />
                                {hasAlreadyUploaded ? 'Upload Pending Review' : 'Upload Update'}
                              </Button>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        {/* Current Collaborators */}
                        {tool.collaborators && tool.collaborators.length > 0 ? (
                          <div className="space-y-3">
                            <h4 className="font-medium text-sm text-muted-foreground">Current Collaborators</h4>
                            {tool.collaborators.map((entry: any) => {
                              // Support both string IDs and {userId, userName, userAvatar} objects
                              const collabId = typeof entry === 'string' ? entry : entry.userId;
                              const collabName = typeof entry === 'string' ? null : entry.userName;
                              const collabAvatar = typeof entry === 'string' ? null : entry.userAvatar;

                              // Look up from demoUsers first, then from localStorage
                              let userData = demoUsers.find(u => u.id === collabId);
                              if (!userData) {
                                try {
                                  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
                                  userData = allUsers.find((u: any) => u.id === collabId);
                                } catch { /* ignore */ }
                              }

                              const displayName = userData?.name || collabName || 'Unknown User';
                              const displayAvatar = userData?.avatar || collabAvatar || undefined;
                              const displayUsername = (userData as any)?.username || collabId;

                              // This collaborator's uploads, from the versions API.
                              const collabUploads = versionsByUploader[collabId] || [];
                              const isExpanded = expandedCollaboratorId === collabId;

                              return (
                                <div key={collabId} className="rounded-lg bg-accent/20 overflow-hidden">
                                  <div className="flex items-center gap-3 p-3">
                                    <Avatar className="w-10 h-10">
                                      <AvatarImage src={displayAvatar} />
                                      <AvatarFallback>{displayName.charAt(0)}</AvatarFallback>
                                    </Avatar>
                                    <div className="flex-1">
                                      <h5 className="font-medium">{displayName}</h5>
                                      <p className="text-sm text-muted-foreground">@{displayUsername}</p>
                                    </div>
                                    {(userData as any)?.isVerified && (
                                      <CheckCircle2 className="w-4 h-4 text-primary" />
                                    )}
                                    {collabUploads.length > 0 && (
                                      <button
                                        onClick={() => setExpandedCollaboratorId(isExpanded ? null : collabId)}
                                        className="flex items-center gap-1 text-xs text-primary hover:underline ml-2 px-2 py-1 rounded border border-primary/30"
                                      >
                                        <Upload className="w-3 h-3" />
                                        {collabUploads.length} file{collabUploads.length > 1 ? 's' : ''}
                                        <ArrowRight className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`} />
                                      </button>
                                    )}
                                  </div>
                                  {isExpanded && collabUploads.length > 0 && (
                                    <div className="border-t border-border/50 px-3 pb-3 pt-2 space-y-2">
                                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Uploaded Versions</p>
                                      {collabUploads.map((upd: any) => (
                                        <div key={upd.id} className="flex items-center justify-between text-sm bg-background/60 rounded p-2 gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <Code className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                                            <span className="font-medium truncate">{upd.fileName}</span>
                                            <span className="text-muted-foreground text-xs flex-shrink-0">({upd.fileSize})</span>
                                          </div>
                                          <div className="flex items-center gap-2 flex-shrink-0">
                                            <Badge variant={upd.status === 'approved' ? 'default' : upd.status === 'rejected' ? 'secondary' : 'outline'} className="text-xs">
                                              {upd.status === 'approved' ? '✓ Approved' : upd.status === 'rejected' ? '✗ Rejected' : '⏳ Pending'}
                                            </Badge>
                                            <span className="text-xs text-muted-foreground">{new Date(upd.uploadedAt).toLocaleDateString()}</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (() => {
                          // Check if this is a company tool with no libraries
                          const pJson = localStorage.getItem('lokips_all_users') || '[]';
                          let pUsers: any[] = [];
                          try { pUsers = JSON.parse(pJson); } catch {}
                          const pub = pUsers.find((u: any) => u.id === tool.publisherId || u.id === tool.userId);
                          const isCompanyNoLib = pub?.type === 'company' && !(tool.libraries && tool.libraries.length > 0);
                          return (
                            <div className="text-center py-8">
                              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                              <p className="text-muted-foreground">No collaborators yet</p>
                              <p className="text-sm text-muted-foreground mt-1">
                                {isCompanyNoLib ? 'No libraries uploaded.' : 'Be the first to request collaboration!'}
                              </p>
                            </div>
                          );
                        })()}

                        {/* Collaboration Info - only show if collaboration is possible */}
                        {(() => {
                          const pJson = localStorage.getItem('lokips_all_users') || '[]';
                          let pUsers: any[] = [];
                          try { pUsers = JSON.parse(pJson); } catch {}
                          const pub = pUsers.find((u: any) => u.id === tool.publisherId || u.id === tool.userId);
                          const isCompanyNoLib = pub?.type === 'company' && !(tool.libraries && tool.libraries.length > 0);
                          if (isCompanyNoLib) return null;
                          return (
                            <div className="p-4 rounded-lg border border-border bg-muted/20">
                              <h4 className="font-medium mb-2">About Collaboration</h4>
                              <p className="text-sm text-muted-foreground mb-3">
                                Collaborate with the publisher to develop or redevelop this tool.
                                Once approved, you'll be able to contribute to the project.
                              </p>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <Shield className="w-3 h-3" />
                                <span>Publisher approval required</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>
          </div>
          
          {/* Right Sidebar */}
          <div className="lg:col-span-1 space-y-4 tool-pricing-section">
            
            {/* Pricing Card */}
            <div>
              <Card className="sticky top-20">
                <CardHeader>
                  <h3 className="text-lg font-semibold">Pricing</h3>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="text-center">
                    <div className="text-3xl font-bold text-primary">
                      {tool.price === 'free' ? 'Free' : `₹${tool.price}`}
                    </div>
                    {tool.pricingType && tool.price !== 'free' && (
                      <p className="text-sm text-muted-foreground mt-1">
                        {tool.pricingType === 'monthly' ? 'per month' : 
                         tool.pricingType === 'yearly' ? 'per year' : 
                         'one-time payment'}
                      </p>
                    )}
                    {tool.type === 'API Keys' && tool.price !== 'free' && (
                      <p className="text-sm text-muted-foreground mt-1">API access included</p>
                    )}
                    {tool.license && (
                      <p className="text-sm text-muted-foreground mt-2">{tool.license}</p>
                    )}
                  </div>
                  
                  
                  <Button 
                    className="w-full" 
                    size="lg"
                    onClick={() => {
                      // Use websiteUrl as the primary purchase/download link
                      const purchaseUrl = tool.websiteUrl || (tool as any).purchaseUrl || (tool as any).subscriptionUrl || (tool as any).externalUrl;
                      console.log('Purchase clicked - URL:', purchaseUrl, 'tool.websiteUrl:', tool.websiteUrl);
                      if (purchaseUrl) {
                        const finalUrl = purchaseUrl.startsWith('http') ? purchaseUrl : `https://${purchaseUrl}`;
                        window.open(finalUrl, '_blank');
                      } else {
                        alert('Purchase link not available. Contact the publisher.');
                      }
                    }}
                  >
                    {tool.price === 'free' ? 'Download Now' : 'Purchase'}
                  </Button>
                </CardContent>
              </Card>
            </div>
            
            {/* Publisher Info */}
            <div>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Publisher</h3>
                </CardHeader>
                <CardContent className="space-y-4">
                  <button
                    onClick={() => navigate(`/profile/${seller?.username || (seller as any)?.handle || seller?.id}`)}
                    className="flex items-center gap-4 w-full hover:bg-muted/50 p-2 rounded-lg transition-colors"
                  >
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={seller?.avatar} />
                      <AvatarFallback>{seller?.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 text-left">
                      <h4 className="font-semibold hover:text-primary transition-colors">{seller?.name}</h4>
                      <p className="text-sm text-muted-foreground">@{seller?.username}</p>
                      {seller?.isVerified && (
                        <div className="flex items-center gap-1 mt-1">
                          <CheckCircle2 className="w-4 h-4 text-primary" />
                          <span className="text-xs text-primary">Verified</span>
                        </div>
                      )}
                    </div>
                  </button>
                  
                  <p className="text-sm text-muted-foreground">{seller?.bio}</p>
                  
                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border">
                    <div className="text-center">
                      <p className="text-lg font-bold">{seller?.followers.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Followers</p>
                    </div>
                    <div className="text-center">
                      <p className="text-lg font-bold">
                        {(() => {
                          // Count this user's tools from the loaded tool list (API + demo).
                          const sellerId = tool.publisherId || tool.userId || (tool as any).sellerId;
                          return allTools.filter((t: any) =>
                            t.publisherId === sellerId || t.userId === sellerId || t.sellerId === sellerId,
                          ).length;
                        })()}
                      </p>
                      <p className="text-xs text-muted-foreground">Tools Published</p>
                    </div>
                  </div>
                  
                  {/* Contact Options */}
                  <div className="space-y-2 pt-4 border-t border-border">
                    {tool.contactEmail && (
                      <Button variant="outline" size="sm" className="w-full justify-start" asChild>
                        <a href={`mailto:${tool.contactEmail}`}>
                          <Mail className="w-4 h-4 mr-2" />
                          {tool.contactEmail}
                        </a>
                      </Button>
                    )}
                    {tool.contactPhone && (
                      <Button variant="outline" size="sm" className="w-full justify-start" asChild>
                        <a href={`tel:${tool.contactPhone}`}>
                          <Phone className="w-4 h-4 mr-2" />
                          {tool.contactPhone}
                        </a>
                      </Button>
                    )}
                    {tool.allowMessages && currentUser && currentUser.id !== tool.sellerId && currentUser.id !== tool.publisherId && currentUser.id !== tool.userId && (
                      <Button 
                        variant="default" 
                        size="sm" 
                        className="w-full"
                        onClick={() => {
                          if (!currentUser) {
                            alert('Please log in to send messages');
                            return;
                          }
                          
                          // Start conversation
                          const convos = JSON.parse(localStorage.getItem('lokips_conversations') || '[]');
                          
                          // Check if conversation already exists
                          let existing = convos.find((c: any) =>
                            c.participants.includes(currentUser.id) && c.participants.includes(tool.sellerId)
                          );
                          
                          if (!existing) {
                            existing = {
                              id: 'conv-' + Date.now(),
                              participants: [currentUser.id, tool.sellerId],
                              participantNames: { 
                                [currentUser.id]: currentUser.name, 
                                [tool.sellerId]: seller?.name || tool.publisherName || 'User' 
                              },
                              participantHandles: { 
                                [currentUser.id]: currentUser.username, 
                                [tool.sellerId]: seller?.username || tool.publisherHandle || 'user' 
                              },
                              participantAvatars: {
                                [currentUser.id]: currentUser.avatar,
                                [tool.sellerId]: seller?.avatar || tool.publisherAvatar || null
                              },
                              lastMessage: '',
                              lastMessageTime: Date.now(),
                              unreadCount: 0,
                            };
                            convos.push(existing);
                            localStorage.setItem('lokips_conversations', JSON.stringify(convos));
                          }
                          
                          // Store the conversation ID to open it automatically
                          localStorage.setItem('lokips_open_conversation', existing.id);
                          
                          // Navigate to messages
                          navigate('/messages');
                        }}
                      >
                        <MessageSquare className="w-4 h-4 mr-2" />
                        Send Message
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
            
            {/* Tool Stats */}
            <div>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Statistics</h3>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Published</span>
                      <span className="text-sm font-medium">
                        {new Date(tool.publishedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Version</span>
                      <span className="text-sm font-medium">v{tool.version}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Category</span>
                      <Badge variant="secondary" className="text-xs">{tool.category}</Badge>
                    </div>
                    {tool.supportedLanguages && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">Languages</span>
                        <span className="text-sm font-medium">{tool.supportedLanguages.length}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
        
        
        {/* Related Tools Section - Hide for offline projects */}
        {!isOfflineProject && relatedTools.length > 0 && (
          <div className="mt-8">
            <div className="flex items-center gap-3 mb-6">
              <TrendingUp className="w-6 h-6 text-primary" />
              <h2 className="text-xl font-bold">Related Tools & Models</h2>
              <Badge variant="secondary">{relatedTools.length}</Badge>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {relatedTools.map((relatedTool) => (
                <AIToolCard key={relatedTool.id} tool={relatedTool} />
              ))}
            </div>
            
            <div className="text-center mt-6">
              <Button variant="outline" asChild>
                <Link to={ROUTE_PATHS.AI_NETWORK}>
                  <Layers className="w-4 h-4 mr-2" />
                  Explore More Tools
                </Link>
              </Button>
            </div>
          </div>
        )}
      </div>
      
      {/* Share Modal */}
      <UniversalShareModal 
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        item={tool}
        itemType="tool"
        title={tool?.name || 'AI Tool'}
      />

      {/* Collaboration Modal - Invite or Request based on ownership */}
      <CollaborationRequestModal
        show={showCollaborationModal}
        onClose={() => setShowCollaborationModal(false)}
        projectName={tool?.name || 'this project'}
        projectId={tool?.id}
        ownerId={tool?.publisherId || tool?.userId}
        mode={currentUser?.id === tool?.publisherId || currentUser?.id === tool?.userId ? 'invite' : 'request'}
onSendRequest={() => {
          const isOwner = currentUser?.id === tool?.publisherId || currentUser?.id === tool?.userId;
          // A collaborator just sent a request → reflect "pending" immediately.
          if (!isOwner) setRequestSentThisSession(true);
          setCollaborationTick(t => t + 1);
          setShowCollaborationModal(false);
        }}
      />

      {/* File Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold flex items-center gap-2">
                  <Upload className="w-6 h-6" />
                  Upload Version Update
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setShowUploadModal(false);
                    setUploadFile(null);
                    setUploadDescription('');
                  }}
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>
              <p className="text-sm text-muted-foreground mt-2">
                Upload your updated files for "{tool?.name}". The owner will review and approve your changes.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* File Input */}
              <div>
                <label className="text-sm font-medium mb-2 block">Select File</label>
                <input
                  type="file"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full p-2 border border-border rounded-lg"
                  accept=".js,.ts,.jsx,.tsx,.py,.java,.cpp,.c,.html,.css,.json,.zip"
                />
                {uploadFile && (
                  <p className="text-sm text-muted-foreground mt-2">
                    Selected: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(2)} KB)
                  </p>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="text-sm font-medium mb-2 block">Description (Optional)</label>
                <textarea
                  value={uploadDescription}
                  onChange={(e) => setUploadDescription(e.target.value)}
                  placeholder="Describe what you changed or improved..."
                  className="w-full p-2 border border-border rounded-lg min-h-[100px]"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowUploadModal(false);
                    setUploadFile(null);
                    setUploadDescription('');
                  }}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleFileUpload}
                  disabled={!uploadFile}
                  className="flex-1"
                >
                  Upload
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Report Tool Modal */}
      {showReportModal && tool && (
        <ReportToolModal tool={tool} onClose={() => setShowReportModal(false)} />
      )}
    </div>
  );
}

// Helper: Get icon based on file extension
function getFileIcon(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const icons: Record<string, string> = {
    js: '📜', jsx: '📜', ts: '📜', tsx: '📜',
    py: '🐍',
    html: '🌐', css: '🎨',
    json: '📋', md: '📝', txt: '📝',
    png: '🖼️', jpg: '🖼️', jpeg: '🖼️', svg: '🖼️', gif: '🖼️',
    pdf: '📕',
    env: '🔒',
    yml: '⚙️', yaml: '⚙️', toml: '⚙️',
    sh: '⚡', bat: '⚡',
    zip: '📦', rar: '📦',
  };
  return icons[ext] || '📄';
}

// Helper: Format file size
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}