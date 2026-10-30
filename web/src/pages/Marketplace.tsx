import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Fuse from 'fuse.js';
import { fetchToolsPage, adaptApiTool } from '@/lib/api/tools';
import { useVoiceSearch } from '@/hooks/useVoiceSearch';
import { 
  Search, 
  Filter,
  Settings,
  ChevronDown, 
  TrendingUp, 
  Zap,
  Code,
  Headphones,
  Image as ImageIcon,
  Cpu,
  BookOpen,
  Sparkles,
  MessageSquare,
  Heart,
  Layers,
  Star,
  Eye,
  MoreHorizontal,
  Upload,
  Plus,
  X,
  Mic,
  Square,
  Video
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { AITool, ROUTE_PATHS } from '@/lib/index';
import { demoAITools } from '@/data/index';
import { IMAGES } from '@/assets/images';
import { useRefresh } from '@/contexts/RefreshContext';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { AIToolCard } from '@/components/Cards';
import { SEO } from '@/components/SEO';
import { RefreshableContent } from '@/components/RefreshableContent';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { createSearchIndex, expandQuery } from '@/lib/searchUtils';
import { buildSuggestionsList, getAutocompleteSuggestions } from '@/lib/autocompleteUtils';
import { SearchLoadingAnimation } from '@/components/SearchLoadingAnimation';
import { AIInsightCard, AIInsight } from '@/components/AIInsightCard';
import { SearchInsightPanel, SearchInsightLoading } from '@/components/SearchInsightPanel';
import {
  MediaAnalysisLoading,
  MediaChip,
  MediaConsentModal,
  MediaRealityCheck,
} from '@/components/MediaAnalysis';
import {
  adaptMediaTool,
  analyzeMedia,
  hasMediaConsent,
  isUsageLimitError,
  mediaErrorMessage,
  uploadMedia,
  validateMedia,
  MEDIA_LIMITS,
  type MediaAnalysis,
  type MediaKind,
} from '@/lib/api/mediaAnalysis';
import { toast } from 'sonner';
import type { AiInsightMeta } from '@/lib/api/tools';
import { buildSearchInsight } from '@/lib/aiInsights';
import { TOOL_CATEGORIES_FLAT } from '@/lib/toolCategories';
import { useLanguage } from '@/contexts/LanguageContext';

// Filter chips for the marketplace use the shared TAAFT taxonomy so uploaders
// and searchers see the exact same vocabulary. 'All' resets the filter,
// 'Other' catches custom uploader-supplied categories.
const AI_CATEGORIES: string[] = ['All', ...TOOL_CATEGORIES_FLAT, 'Other'];

/** How tall the search box may grow before it starts scrolling internally. */
const SEARCH_MAX_ROWS = 4;

/**
 * Grow the search textarea with its content. `scrollHeight` excludes borders
 * but the box is `border-box`, so the borders have to be added back or the last
 * line gets clipped.
 */
function autoGrowSearch(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  const cs = getComputedStyle(el);
  const borders = el.offsetHeight - el.clientHeight;
  const lineHeight = parseFloat(cs.lineHeight) || 20;
  const padding = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const max = lineHeight * SEARCH_MAX_ROWS + padding + borders;
  el.style.height = `${Math.min(el.scrollHeight + borders, max)}px`;
}

export default function Marketplace() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { requireAuthAfterTrial } = useAuthGate();
  const { tools, refreshAITools, isAIRefreshing, loadMoreAITools, hasMoreAITools, isLoadingMoreAITools } = useRefresh();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 });
  const [activeTab, setActiveTab] = useState<'social' | 'marketplace'>('marketplace');
  const [showPublishOptions, setShowPublishOptions] = useState(false);
  const [showCreatePost, setShowCreatePost] = useState(false);
  
  // ✅ Smart search state
  const [searchResults, setSearchResults] = useState<AITool[] | null>(null);
  const [featuredResult, setFeaturedResult] = useState<AITool | null>(null);
  // Structured category-aware insight (AI Insight → Guidance → Recommended).
  const [structuredInsight, setStructuredInsight] = useState<AiInsightMeta | null>(null);
  const [fuseIndex, setFuseIndex] = useState<Fuse<AITool & { searchTerms: string }> | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchSubmitted, setSearchSubmitted] = useState(false); // Track if user submitted search
  const [isNLPQuery, setIsNLPQuery] = useState(false); // Track if query is NLP-based
  
  // ✅ AI Insight state
  const [aiInsight, setAiInsight] = useState<AIInsight | null>(null);
  const [insightExpanded, setInsightExpanded] = useState(false);
  
  // ✅ Autocomplete state
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [allSuggestions, setAllSuggestions] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLTextAreaElement>(null);
  const searchInputFocused = useRef(false);

  // ✅ Typing animation placeholder (like Work section)
  const searchPlaceholderPhrases = [
    'i want to build mobile app without coding',
    'i have seen this vedio online, how can i make such?',
    'i want to convert my text to different audio types',
    'i want to create web site without coding',
    'i want to automate my social media account posting',
  ];
  const [animPlaceholder, setAnimPlaceholder] = useState('');
  const [animPhraseIdx, setAnimPhraseIdx] = useState(0);
  const [animCharIdx, setAnimCharIdx] = useState(0);
  const [animIsDeleting, setAnimIsDeleting] = useState(false);

  useEffect(() => {
    if (searchQuery || searchInputFocused.current) return;
    const currentPhrase = searchPlaceholderPhrases[animPhraseIdx];
    const timer = setTimeout(() => {
      if (!animIsDeleting) {
        if (animCharIdx < currentPhrase.length) {
          setAnimPlaceholder(currentPhrase.substring(0, animCharIdx + 1));
          setAnimCharIdx(animCharIdx + 1);
        } else {
          setTimeout(() => setAnimIsDeleting(true), 2000);
        }
      } else {
        if (animCharIdx > 0) {
          setAnimPlaceholder(currentPhrase.substring(0, animCharIdx - 1));
          setAnimCharIdx(animCharIdx - 1);
        } else {
          setAnimIsDeleting(false);
          setAnimPhraseIdx((animPhraseIdx + 1) % searchPlaceholderPhrases.length);
        }
      }
    }, animIsDeleting ? 30 : 60);
    return () => clearTimeout(timer);
  }, [animCharIdx, animIsDeleting, animPhraseIdx, searchQuery]);

  // ✅ Voice search
  const { isListening, transcript, error: voiceError, startListening, stopListening, isSupported } = useVoiceSearch();
  
  // ✅ Media analysis state — the "+" button now runs a real video/image
  // analysis (upload → Grok → OpenAI → Lokips tools), not the old mock.
  const [showUploadDropdown, setShowUploadDropdown] = useState(false);
  const [media, setMedia] = useState<{ file: File; kind: MediaKind } | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  /** 0-100 while the file uploads, null once analysis has started. */
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [mediaResult, setMediaResult] = useState<MediaAnalysis | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaLimitHit, setMediaLimitHit] = useState(false);
  /** Non-null while the first-upload consent modal is open for that kind. */
  const [pendingConsentKind, setPendingConsentKind] = useState<MediaKind | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  // Sentinel at the end of the tools grid — drives infinite scroll.
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  
  
  // Handle refresh for mobile pull-to-refresh
  const handleRefresh = refreshAITools;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (showCategoryDropdown && !(e.target as Element).closest('.category-filter-container')) {
        setShowCategoryDropdown(false);
      }
    }
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [showCategoryDropdown]);
  
  // ✅ Detect if query is NLP-based (natural language)
  const isNaturalLanguageQuery = (query: string): boolean => {
    const nlpPatterns = [
      /^(show|find|get|search|list|display|give|recommend|suggest)\s+(me\s+)?(some\s+|all\s+|the\s+)?/i,
      /^(what|which|where|how|can|do|does|is|are)\s+/i,
      /^(i\s+(want|need|am\s+looking\s+for|would\s+like))\s+/i,
      /\s+(for|to|that|which|with)\s+/i,
      /\?$/,  // Ends with question mark
    ];
    
    // Check if query matches any NLP pattern
    return nlpPatterns.some(pattern => pattern.test(query.trim()));
  };
  
  // ✅ Build search index and suggestions list when tools load
  useEffect(() => {
    const index = createSearchIndex(tools);
    setFuseIndex(index);
    
    // Build autocomplete suggestions list
    const suggestionsList = buildSuggestionsList(tools);
    setAllSuggestions(suggestionsList);
  }, [tools]);
  
  // ✅ Update suggestions on every keystroke
  useEffect(() => {
    const results = getAutocompleteSuggestions(searchQuery, allSuggestions);
    setSuggestions(results);
    setShowSuggestions(results.length > 0 && searchQuery.length > 0);
    setHighlightedIndex(-1);
  }, [searchQuery, allSuggestions]);
  
  // ✅ Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (!(e.target as Element).closest('.search-container')) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  // ✅ Update search query when voice transcript changes
  useEffect(() => {
    if (transcript) {
      setSearchQuery(transcript);
    }
  }, [transcript]);

  // Once the recognizer stops with a final transcript, run the search — same
  // as Android/iOS, where speaking a query submits it.
  useEffect(() => {
    if (!isListening && transcript.trim()) {
      setShowSuggestions(false);
      setSearchSubmitted(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isListening]);
  
  
  // ✅ Smart search with debounce (300ms) - only when search is submitted
  useEffect(() => {
    if (!fuseIndex) return;
    // A query with media attached is answered by runMediaAnalysis(), not by the
    // text search — and its query text is optional, so don't clear on empty.
    if (media) return;

    // Clear results when search is empty
    if (searchQuery.trim().length === 0) {
      setSearchResults(null);
      setFeaturedResult(null);
      setIsSearching(false);
      setSearchSubmitted(false);
      setAiInsight(null);
      setStructuredInsight(null);
      setInsightExpanded(false);
      return;
    }
    
    // Only execute search if user has submitted (not just typing for autocomplete)
    if (!searchSubmitted) {
      return;
    }
    
    // Natural-language queries now go to the server too — the backend's
    // websearch parser + OR-recall fallback handles them, so the old
    // "coming soon" dead-end is gone.
    setIsNLPQuery(false);

    setIsSearching(true);

    // SERVER-side relevance search. The old Fuse.js search only covered the
    // pages already loaded client-side — most of the 800+ tool catalogue was
    // invisible to it. The backend ranks by weighted full-text match, exact/
    // prefix name hits, trigram typo-similarity, tag matches and popularity.
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { tools: apiResults, correctedQuery, answer, aiInsight: structured } = await fetchToolsPage({ q: searchQuery, limit: 50 });
        if (cancelled) return;
        const adapted = apiResults.map(adaptApiTool);

        setStructuredInsight(structured ?? null);
        // Feature the top hit when it's an obvious name match for the query.
        const qLower = searchQuery.trim().toLowerCase();
        const top = adapted[0];
        const topIsNameHit =
          !!top && (top.name.toLowerCase() === qLower || top.name.toLowerCase().startsWith(qLower));
        if (topIsNameHit) {
          setFeaturedResult(top);
          setSearchResults(adapted.slice(1));
        } else {
          setFeaturedResult(null);
          setSearchResults(adapted);
        }

        // Prefer the server's LLM-written answer when the backend has the
        // LLM layer enabled; otherwise build the rich deterministic message
        // from the ACTUAL results (top pick + why, comparisons, pricing).
        setAiInsight(answer ?? buildSearchInsight(searchQuery, adapted, correctedQuery));
        setInsightExpanded(false);
      } catch {
        if (!cancelled) {
          setSearchResults([]);
          setFeaturedResult(null);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300); // debounce

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchSubmitted, media]);
  
  // ✅ Keyboard navigation for autocomplete
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Shift+Enter inserts a newline; plain Enter submits (the box is a textarea
    // so it can wrap, but it must still behave like a search field).
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (showSuggestions && highlightedIndex >= 0) {
        // User selected a suggestion with Enter
        selectSuggestion(suggestions[highlightedIndex]);
      } else {
        // User pressed Enter to search - submit current query (or the attached media)
        submitSearch();
      }
      return;
    }
    
    if (e.key === 'Escape') {
      setShowSuggestions(false);
      return;
    }
    
    // Arrow key navigation only works when suggestions are visible
    if (!showSuggestions) return;
    
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => Math.min(prev + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => Math.max(prev - 1, -1));
    }
  };
  
  // Once a search is submitted the box collapses back to a single row — the
  // results, not the query, are what the user is looking at now.
  useEffect(() => {
    const el = searchInputRef.current;
    if (!el) return;
    if (searchSubmitted) el.style.height = '';
    else autoGrowSearch(el);
  }, [searchSubmitted]);

  // ✅ Select suggestion — runs a search, so it spends the same allowance as
  // typing one (see submitSearch).
  const selectSuggestion = (suggestion: string) => {
    setShowSuggestions(false);
    if (!requireAuthAfterTrial('webNetworkSearch', 'keep searching Web Network')) return;
    setSearchQuery(suggestion);
    setSearchSubmitted(true); // Trigger search with selected suggestion
    searchInputRef.current?.focus();
  };

  // ─── Media analysis (dev guide: Web Network video/image analysis) ─────────

  /** True while the results area belongs to a media query, not a text one. */
  const mediaActive = mediaBusy || !!mediaResult || !!mediaError;

  const openPicker = (kind: MediaKind) => {
    (kind === 'video' ? videoInputRef : fileInputRef).current?.click();
  };

  /** "+ → Video/Photo": consent is asked once, before the first pick. */
  const pickMedia = (kind: MediaKind) => {
    setShowUploadDropdown(false);
    if (!hasMediaConsent()) {
      setPendingConsentKind(kind);
      return;
    }
    openPicker(kind);
  };

  const clearMedia = () => {
    setMedia(null);
    setMediaResult(null);
    setMediaError(null);
    setMediaLimitHit(false);
    setUploadPct(null);
  };

  /** Client-side validation first — an oversized file never leaves the browser. */
  const onMediaPicked = async (file: File | undefined, kind: MediaKind) => {
    if (!file) return;
    const problem = await validateMedia(file, kind);
    if (problem) {
      toast.error(problem);
      return;
    }
    setMedia({ file, kind });
    setMediaResult(null);
    setMediaError(null);
    setMediaLimitHit(false);
  };

  const runMediaAnalysis = async () => {
    if (!media || mediaBusy) return;
    setSearchSubmitted(true);
    setMediaResult(null);
    setMediaError(null);
    setMediaLimitHit(false);
    setMediaBusy(true);
    setUploadPct(0);
    try {
      const { mediaUrl } = await uploadMedia(media.file, setUploadPct);
      setUploadPct(null);
      setMediaResult(
        await analyzeMedia({
          mediaUrl,
          mediaType: media.kind,
          userQuery: searchQuery.trim() || undefined,
        }),
      );
    } catch (err) {
      setMediaError(mediaErrorMessage(err));
      setMediaLimitHit(isUsageLimitError(err));
    } finally {
      setMediaBusy(false);
      setUploadPct(null);
    }
  };

  /**
   * Enter / search-icon: media query when a file is attached, text otherwise.
   *
   * A signed-out visitor gets ONE search, then the prompt. The gate sits here
   * because this is the only way a query is ever run — both the text and the
   * media path go through it, and both cost a tools query plus an AI insight.
   * `requireAuthAfterTrial` spends the allowance, so it must be called once
   * per attempt and only at the attempt.
   */
  const submitSearch = () => {
    setShowSuggestions(false);
    const hasQuery = media !== null || searchQuery.trim().length > 0;
    if (hasQuery && !requireAuthAfterTrial('webNetworkSearch', 'keep searching Web Network')) {
      return;
    }
    if (media) {
      void runMediaAnalysis();
      return;
    }
    if (searchQuery.trim().length > 0) setSearchSubmitted(true);
  };

  // ✅ Fallback: Old filter logic for category filtering when not searching
  const filteredTools = useMemo(() => {
    // If searching, use search results
    if (searchQuery.trim().length > 0 && searchResults !== null) {
      // Apply category filter to search results
      if (!selectedCategory) return searchResults;
      return searchResults.filter(tool => tool.category === selectedCategory);
    }
    
    // Otherwise use category filter on all tools
    return tools.filter(tool => {
      const matchesCategory = !selectedCategory || tool.category === selectedCategory;
      return matchesCategory;
    }).sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }, [tools, searchQuery, selectedCategory, searchResults]);

  // Infinite scroll is only active in the normal (non-submitted-search) grid;
  // submitted search shows a client-side Fuse subset of already-loaded tools.
  const infiniteScrollActive = (searchQuery.trim().length === 0 || !searchSubmitted) && hasMoreAITools;

  // Observe a sentinel div at the end of the grid; when it scrolls into view,
  // fetch the next cursor page. `loadMoreAITools` guards against concurrent /
  // exhausted loads, so calling on every intersection is safe.
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || !infiniteScrollActive) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMoreAITools();
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [infiniteScrollActive, loadMoreAITools, filteredTools.length]);

  // featuredTools removed — promoted tools via ads now use AIToolCard directly

  // The "force a complete meta tag refresh" effect that used to sit here is
  // gone. It REMOVED meta[name=description], og:title and og:description on
  // mount and then dispatched a fake resize event to "force a re-render of the
  // SEO component". On a server-rendered page that deleted the renderer's
  // correct head for /ai-network, leaving the page with no description at all
  // for any crawler reading the DOM. <SEO> below already owns the title and
  // description, and does nothing on the first page load so the server's head
  // survives.

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Web Network"
        description="Web Network is the AI tools marketplace on Lokips. Discover cutting-edge AI tools, websites, projects, APIs and services, and find the right solution for your project."
        canonical="https://lokips.com/ai-network"
      />
      {/* Header with Tabs - X.com Style */}
      {/* On mobile: NOT sticky — scrolls with page.
         On desktop (lg): sticky top-0. */}
      <div className="lg:sticky lg:top-0 z-40 bg-background border-b border-border">
        <div className="relative flex items-center p-3">
          {/* Centred pill tabs. Active pill uses an explicit sRGB background
              (the resolved --primary) instead of the bg-primary oklch utility +
              a CSS transition — iOS WKWebView wouldn't repaint the transitioned
              oklch background on tab switch, making the active tab invisible
              (white text on a white pill). */}
          <div className="flex items-center justify-center gap-2 flex-1">
            <button
              onClick={() => {
                setActiveTab('social');
                navigate(ROUTE_PATHS.HOME);
              }}
              className={`px-6 py-2 rounded-full font-medium ${
                activeTab === 'social'
                  ? 'shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'social' ? { backgroundColor: '#296cd8', color: '#FFFFFF', transform: 'translateZ(0)', WebkitTransform: 'translateZ(0)' } : {}}
            >
              Social
            </button>
            <button
              onClick={() => setActiveTab('marketplace')}
              className={`px-6 py-2 rounded-full font-medium ${
                activeTab === 'marketplace'
                  ? 'shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'marketplace' ? { backgroundColor: '#296cd8', color: '#FFFFFF', transform: 'translateZ(0)', WebkitTransform: 'translateZ(0)' } : {}}
            >
              Web Network
            </button>
          </div>
          {/* Search icon pinned to right edge */}
          <button
            onClick={() => navigate('/search')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full hover:bg-muted/50 transition-colors"
          >
            <Search className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>
      
      {/* Main Web Network Area */}
      <main className="w-full pb-24 pt-0 sm:pt-0">
        <div className="w-full px-0 sm:px-0 lg:px-8">
          
          {/* Search Bar - Start from below header (X.com Following style) */}
          <div className="mb-6 mt-0">
            {/* ✅ Back button - show when search results are displayed */}
            {searchSubmitted && (searchQuery.trim().length > 0 || mediaActive) && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSearchSubmitted(false);
                  setSearchResults(null);
                  setFeaturedResult(null);
                  setIsNLPQuery(false);
                  setAiInsight(null);
                  setInsightExpanded(false);
                  clearMedia();
                }}
                className="flex items-center gap-2 text-foreground hover:text-primary transition-colors mb-4 group"
              >
                <div className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-muted transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </div>
                <span className="font-medium">{t('wn.back', 'Back to Web Network')}</span>
              </button>
            )}
            
            <div className="relative group w-full flex items-center gap-1">
              <div className="relative flex-1 search-container">
                <button
                  onClick={submitSearch}
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 p-1 hover:bg-muted/50 rounded-full transition-colors"
                  aria-label="Search"
                >
                  <Search className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                </button>
                {/* A textarea (not an input) so a long query wraps while it's
                    being typed instead of scrolling out of sight. */}
                <textarea
                  ref={searchInputRef}
                  rows={1}
                  placeholder={searchQuery ? 'Search Web Network...' : (animPlaceholder || 'Search Web Network...')}
                  className="flex w-full resize-none overflow-hidden pl-10 sm:pl-14 pr-[100px] sm:pr-[120px] py-[13px] sm:py-[15px] min-h-[48px] sm:min-h-[56px] rounded-full border border-border/40 bg-muted/30 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2 ring-offset-background transition-colors shadow-sm text-sm sm:text-base leading-5 sm:leading-6 placeholder:text-muted-foreground"
                  style={{
                    borderRadius: showSuggestions ? '28px 28px 0 0' : '28px',
                  }}
                  value={searchQuery}
                  onChange={(e) => {
                    const el = e.currentTarget;
                    setSearchQuery(el.value);
                    // Reset search submitted when user modifies query after searching
                    if (searchSubmitted && el.value !== searchQuery) {
                      setSearchSubmitted(false);
                    }
                    autoGrowSearch(el);
                  }}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    searchInputFocused.current = true;
                    if (suggestions.length > 0) setShowSuggestions(true);
                  }}
                  onBlur={() => {
                    searchInputFocused.current = false;
                    // Small delay so click on suggestion registers before hiding
                    setTimeout(() => setShowSuggestions(false), 200);
                  }}
                />
                
                
                {/* Hidden file inputs. The value is cleared after each pick so
                    choosing the same file twice still fires `change`. */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={MEDIA_LIMITS.image.accept}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void onMediaPicked(file, 'image');
                  }}
                />

                <input
                  ref={videoInputRef}
                  type="file"
                  accept={MEDIA_LIMITS.video.accept}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void onMediaPicked(file, 'video');
                  }}
                />

                {/* ✅ Plus button - Shows dropdown */}
                <button
                  type="button"
                  onClick={() => setShowUploadDropdown(!showUploadDropdown)}
                  title={t('wn.upload_media', 'Upload media')}
                  className="absolute right-[76px] sm:right-[90px] top-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all z-20 hover:bg-muted"
                >
                  <Plus className="w-5 h-5 text-foreground" />
                </button>
                
                {/* ✅ Upload dropdown */}
                {showUploadDropdown && (
                  <div
                    className="absolute right-0 top-full mt-2 w-44 bg-card border border-border rounded-lg shadow-lg overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-200"
                    onMouseLeave={() => setShowUploadDropdown(false)}
                  >
                    <button
                      onClick={() => pickMedia('video')}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-start gap-3 text-sm"
                    >
                      <Video className="w-4 h-4 text-foreground mt-0.5" />
                      <span>
                        {t('wn.upload_video', 'Upload Video')}
                        <span className="block text-xs text-muted-foreground">{MEDIA_LIMITS.video.hint}</span>
                      </span>
                    </button>
                    <button
                      onClick={() => pickMedia('image')}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-start gap-3 text-sm border-t border-border"
                    >
                      <ImageIcon className="w-4 h-4 text-foreground mt-0.5" />
                      <span>
                        {t('wn.upload_photo', 'Upload Photo')}
                        <span className="block text-xs text-muted-foreground">{MEDIA_LIMITS.image.hint}</span>
                      </span>
                    </button>
                  </div>
                )}
                
                {/* ✅ Mic button - Voice search (YouTube/Google style) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!isSupported) {
                      alert('Voice search is not supported in your browser. Please use Chrome, Edge, or Safari.');
                      return;
                    }
                    if (isListening) {
                      stopListening();
                    } else {
                      startListening();
                    }
                  }}
                  title={
                    isSupported
                      ? isListening
                        ? t('wn.stop_listening', 'Stop listening')
                        : t('wn.search_by_voice', 'Search by voice')
                      : t('wn.voice_unsupported', 'Voice search not supported in this browser')
                  }
                  className="absolute right-[44px] sm:right-[52px] top-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all z-20 hover:bg-muted"
                  style={{
                    opacity: isSupported ? 1 : 0.5,
                  }}
                >
                  {isListening ? (
                    <div className="w-3 h-3 bg-red-500 rounded-sm" />
                  ) : (
                    <Mic className="w-5 h-5 text-foreground" />
                  )}
                </button>
                
                
                
                
                {/* ✅ Autocomplete dropdown */}
                {showSuggestions && (
                  <div
                    className="absolute top-full left-0 right-0 bg-background border border-border border-t-0 rounded-b-2xl shadow-xl overflow-hidden z-50"
                    style={{
                      maxHeight: '400px',
                      overflowY: 'auto',
                    }}
                  >
                    {suggestions.map((suggestion, index) => {
                      // Bold the matching part
                      const matchStart = suggestion.toLowerCase().indexOf(searchQuery.toLowerCase());
                      const before = suggestion.substring(0, matchStart);
                      const match = suggestion.substring(matchStart, matchStart + searchQuery.length);
                      const after = suggestion.substring(matchStart + searchQuery.length);
                      
                      return (
                        <div
                          key={`${suggestion}-${index}`}
                          onClick={() => selectSuggestion(suggestion)}
                          onMouseEnter={() => setHighlightedIndex(index)}
                          className="px-5 py-3 cursor-pointer flex items-center gap-3 text-sm transition-colors"
                          style={{
                            backgroundColor: index === highlightedIndex ? 'hsl(var(--muted))' : 'transparent',
                            borderBottom: index < suggestions.length - 1 ? '1px solid hsl(var(--border))' : 'none',
                          }}
                        >
                          <Search className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          <span className="text-foreground">
                            {before}
                            <span className="font-semibold">{match}</span>
                            {after}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              
              {/* Filter & Manage buttons — on mobile: below search, on desktop: right side */}
              <div className="flex items-center gap-1 flex-shrink-0">
                {/* Filter icon */}
                <div className="relative category-filter-container">
                <button
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setDropdownPosition({
                      top: rect.bottom + 8,
                      right: window.innerWidth - rect.right,
                    });
                    setShowCategoryDropdown(!showCategoryDropdown);
                  }}
                  className="p-1.5 sm:p-2 hover:bg-muted/50 rounded-full transition-colors"
                  title={t('wn.filter_by_category', 'Filter by category')}
                >
                  <Filter className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />
                  {selectedCategory && (
                    <span className="absolute top-1 right-1 w-2 h-2 bg-primary rounded-full"></span>
                  )}
                </button>

                {showCategoryDropdown && (
                  <div 
                    className="fixed bg-background border border-border rounded-xl shadow-xl overflow-hidden z-[9999]"
                    style={{
                      top: `${dropdownPosition.top}px`,
                      right: `${dropdownPosition.right}px`,
                      width: '250px',
                      maxHeight: '500px',
                      boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6)'
                    }}
                  >
                    <div 
                      className="px-4 py-3 border-b border-border"
                      style={{
                        color: '#71767B',
                        fontSize: 12,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                      }}
                    >
                      {t('wn.categories', 'Categories')}
                    </div>
                    <div className="overflow-y-auto" style={{ maxHeight: 'calc(500px - 45px)' }}>
                      {AI_CATEGORIES.map(category => (
                        <div
                          key={category}
                          onClick={() => {
                            setSelectedCategory(category === 'All' ? null : category);
                            setShowCategoryDropdown(false);
                          }}
                          style={{
                            padding: '12px 16px',
                            cursor: 'pointer',
                            fontSize: 14,
                            color: (selectedCategory === category || (category === 'All' && !selectedCategory)) ? '#1D9BF0' : 'var(--foreground)',
                            fontWeight: (selectedCategory === category || (category === 'All' && !selectedCategory)) ? 600 : 400,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                          onMouseEnter={e => e.currentTarget.style.background = 'rgba(29, 155, 240, 0.1)'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >
                          <span>{category}</span>
                          {(selectedCategory === category || (category === 'All' && !selectedCategory)) && (
                            <span style={{ color: '#1D9BF0', fontSize: 16 }}>✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              {/* Manage Button — icon-only on phones so the search bar keeps
                  enough width for the typing-animation placeholder; full label
                  on sm+ . Explicit sRGB background (resolved --primary) so the
                  iOS WKWebView paints it reliably. */}
              <button
                onClick={() => navigate(ROUTE_PATHS.MANAGE_PROJECTS)}
                style={{ backgroundColor: '#296cd8' }}
                className="text-white rounded-full p-2.5 sm:px-5 sm:py-3 flex items-center gap-2 transition-all shadow-sm hover:shadow-md flex-shrink-0"
                title={t('wn.manage_projects', 'Manage your projects')}
                aria-label={t('wn.manage_projects', 'Manage your projects')}
              >
                <Settings className="w-4 h-4" />
                <span className="text-sm font-medium hidden sm:inline">{t('wn.manage', 'Manage')}</span>
              </button>
              {/* Mobile Manage Icon - Icon only */}

              </div>
            </div>

            {/* ✅ Attached media — stays visible after the answer so the file
                can be swapped or removed without leaving the results. */}
            {media && !mediaBusy && (
              <MediaChip
                kind={media.kind}
                name={media.file.name}
                sizeBytes={media.file.size}
                onRemove={clearMedia}
              />
            )}
          </div>
        </div>
        
<RefreshableContent onRefresh={handleRefresh}>
          <div className="w-full px-0 sm:px-0 lg:px-8">


          {/* ✅ MEDIA ANALYSIS RESULTS — an uploaded video/image answers in the
              same shape as a text query: Insight → Guidance → Tools. */}
          {mediaActive && (
            <div className="mb-12 px-4 pt-3">
              {mediaBusy && media && (
                <MediaAnalysisLoading kind={media.kind} uploadPct={uploadPct} />
              )}

              {mediaError && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 mb-4">
                  <p className="text-sm text-foreground/90">{mediaError}</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {mediaLimitHit ? (
                      <button
                        onClick={() => navigate(ROUTE_PATHS.PREMIUM)}
                        className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                      >
                        {t('common.upgrade', 'Upgrade')}
                      </button>
                    ) : (
                      <button
                        onClick={() => void runMediaAnalysis()}
                        className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                      >
                        Try again
                      </button>
                    )}
                    <button
                      onClick={clearMedia}
                      className="px-4 py-2 rounded-full border border-border text-sm font-semibold hover:bg-muted transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {mediaResult && (
                <>
                  <SearchInsightPanel
                    insight={{
                      insight: mediaResult.aiInsight,
                      guidance: mediaResult.guidance.map((g) => ({
                        title: g.phase ? `${g.phase} · ${g.title}` : g.title,
                        body: g.description,
                      })),
                      recommendedTools: [],
                      sections: [],
                    }}
                  />
                  <MediaRealityCheck result={mediaResult} />
                  {mediaResult.tools.length > 0 && (
                    <div>
                      <h3 className="text-base font-bold text-foreground mb-3">
                        🔧 Tools & Projects on Lokips
                      </h3>
                      <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid">
                        {mediaResult.tools.map((t) => (
                          <AIToolCard anonOpen="trial" key={t.id} tool={adaptMediaTool(t)} />
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ✅ Search Results Section - only show when search is submitted */}
          {searchQuery.trim().length > 0 && searchSubmitted && !mediaActive && (
            <div className="mb-12">
              {/* ✅ NLP Query - Coming Soon */}
              {isNLPQuery && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="bg-gradient-to-br from-primary/10 to-primary/5 rounded-full p-8 mb-6">
                    <Sparkles className="w-12 h-12 text-primary" />
                  </div>
                  <h3 className="text-2xl font-bold mb-3">{t('wn.ai_search_soon', 'AI-Powered Search Coming Soon!')}</h3>
                  <p className="text-muted-foreground max-w-md mb-2">
                    {t('wn.ai_search_working', "We're working on natural language understanding for queries like:")}
                  </p>
                  <p className="text-foreground font-medium mb-6">"{searchQuery}"</p>
                  <p className="text-sm text-muted-foreground">
                    {t('wn.ai_search_hint', 'For now, try searching with specific tool names or keywords.')}
                  </p>
                </div>
              )}
              
              {/* Search query display */}
              {!isNLPQuery && !isSearching && (
                <div className="px-4 py-3 border-b border-border/30">
                  <p className="text-sm text-muted-foreground">
                    {filteredTools.length > 0 
                      ? `${filteredTools.length + (featuredResult ? 1 : 0)} result${(filteredTools.length + (featuredResult ? 1 : 0)) !== 1 ? 's' : ''} for "${searchQuery}"`
                      : `No results for "${searchQuery}"`
                    }
                  </p>
                </div>
              )}
              
              {/* ✅ AI INSIGHT — structured (Insight → Guidance → Recommended)
                  when the backend classified the query; prose card otherwise. */}
              {!isNLPQuery && !isSearching && structuredInsight && (
                <div className="px-4 pt-3">
                  <SearchInsightPanel insight={structuredInsight} />
                </div>
              )}
              {!isNLPQuery && !isSearching && !structuredInsight && aiInsight && (
                <AIInsightCard 
                  insight={aiInsight} 
                  expanded={insightExpanded}
                  onToggle={() => setInsightExpanded(!insightExpanded)}
                />
              )}
              
              {/* ✅ Loading — held until the AI insight + guidance are ready,
                  so tools never pop in before the text (PDF requirement). */}
              {!isNLPQuery && isSearching && (
                <div className="px-4 pt-3">
                  <SearchInsightLoading />
                </div>
              )}
              
              {/* No results */}
              {!isNLPQuery && !isSearching && filteredTools.length === 0 && !featuredResult && (
                <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                  <div className="text-6xl mb-4">🔍</div>
                  <h3 className="text-xl font-semibold mb-2">No tools found</h3>
                  <p className="text-muted-foreground max-w-md mb-6">
                    {t('wn.try_keywords', 'Try different keywords or browse all tools')}
                  </p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSearchSubmitted(false);
                      setSearchResults(null);
                      setFeaturedResult(null);
                      setAiInsight(null);
                      setStructuredInsight(null);
                    }}
                    className="px-6 py-3 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                  >
                    {t('wn.browse_all', 'Browse All Tools')}
                  </button>
                </div>
              )}
              
{/* SEARCH RESULTS — grouped by required category when the AI
                  planned a workflow; a flat grid otherwise. */}
              {!isNLPQuery && !isSearching && structuredInsight && filteredTools.length > 0 && (() => {
                const byId = new Map(filteredTools.map((t) => [t.id, t]));
                const inSections = new Set(structuredInsight.sections.flatMap((s) => s.toolIds));
                const rest = filteredTools.filter((t) => !inSections.has(t.id));
                return (
                  <div className="px-0 sm:px-0 space-y-6">
                    {structuredInsight.sections.map((section) => {
                      const tools = section.toolIds.map((id) => byId.get(id)).filter(Boolean) as AITool[];
                      if (tools.length === 0) return null;
                      return (
                        <div key={section.category}>
                          <h3 className="text-base font-bold text-foreground mb-3 px-4">
                            {section.category}
                          </h3>
                          <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid">
                            {tools.map((tool) => <AIToolCard anonOpen="trial" key={tool.id} tool={tool} />)}
                          </div>
                        </div>
                      );
                    })}
                    {rest.length > 0 && (
                      <div>
                        <h3 className="text-base font-bold text-foreground mb-3 px-4">{t('wn.more_results', 'More results')}</h3>
                        <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid">
                          {rest.map((tool) => <AIToolCard anonOpen="trial" key={tool.id} tool={tool} />)}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              {!isNLPQuery && !isSearching && !structuredInsight && (featuredResult || filteredTools.length > 0) && (
                <div className="px-0 sm:px-0">
                  <h3 className="text-base font-bold text-foreground mb-3 px-4 flex items-center gap-2">
                    🔧 Tools & Projects on Lokips
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid px-0 sm:px-0">
                    {/* Show featured result first if exists */}
                    {featuredResult && (
                      <AIToolCard anonOpen="trial" key={featuredResult.id} tool={featuredResult} />
                    )}
                    {/* Then show rest of results */}
                    {filteredTools.map((tool) => (
                      <AIToolCard anonOpen="trial" key={tool.id} tool={tool} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ✅ Normal Tools Grid (when not searching OR when typing but not submitted) */}
          {(searchQuery.trim().length === 0 || !searchSubmitted) && !mediaActive && (
            <>
              {filteredTools.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xl font-bold">
                      {!selectedCategory || selectedCategory === 'All' ? 'All Tools' : `${selectedCategory} Tools`}
                      <span className="text-muted-foreground font-normal ml-2">
                        {/* While more pages exist server-side this is a running
                            count, not the catalogue total — say "100+", not
                            "(100 tools)" which reads as if only 100 exist. */}
                        ({filteredTools.length}
                        {!selectedCategory && infiniteScrollActive ? '+' : ''}{' '}
                        {filteredTools.length === 1 ? 'tool' : 'tools'})
                      </span>
                    </h3>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid px-0 sm:px-0">
                    {filteredTools.map((tool) => (
                      <AIToolCard key={tool.id} tool={tool} />
                    ))}
                  </div>

                  {/* Infinite-scroll sentinel + loading spinner. Rendered only
                      while the server has more pages; the observer above
                      triggers loadMoreAITools() when it scrolls into view. */}
                  {hasMoreAITools && (
                    <div ref={loadMoreSentinelRef} className="flex items-center justify-center py-8">
                      {isLoadingMoreAITools && (
                        <div
                          className="w-6 h-6 rounded-full border-2 border-muted-foreground/30 border-t-primary animate-spin"
                          role="status"
                          aria-label={t('wn.loading_more', 'Loading more tools')}
                        />
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="bg-muted rounded-full p-6 mb-4">
                    <Search className="w-10 h-10 text-muted-foreground" />
                  </div>
                  <h3 className="text-xl font-semibold mb-2">No tools found</h3>
                  <p className="text-muted-foreground max-w-md">
                    {t('wn.try_adjusting', "Try adjusting your search terms or filters to find what you're looking for.")}
                  </p>
                </div>
              )}
            </>
          )}
          </div>
        </RefreshableContent>
      </main>

      {/* ✅ First-upload consent (shown once, before any file is picked) */}
      <MediaConsentModal
        open={pendingConsentKind !== null}
        onAgree={() => {
          const kind = pendingConsentKind;
          setPendingConsentKind(null);
          if (kind) openPicker(kind);
        }}
        onCancel={() => setPendingConsentKind(null)}
      />
      
      {/* Publish Options Modal */}
      {showPublishOptions && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg mx-4 shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">What would you like to publish?</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowPublishOptions(false)}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            
            <div className="p-6 space-y-4">
              <button 
                onClick={() => {
                  navigate(ROUTE_PATHS.PUBLISH);
                  setShowPublishOptions(false);
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl hover:bg-accent/50 transition-colors text-left"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">Publish Your AI Tools/Projects</h3>
                  <p className="text-sm opacity-90">Publish Your AI Tools & Projects to Web Network or Profile</p>
                </div>
              </button>
              
              <button 
                onClick={() => {
                  setShowCreatePost(true);
                  setShowPublishOptions(false);
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl hover:bg-accent/50 transition-colors text-left"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Plus className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">Post</h3>
                  <p className="text-sm opacity-90">Share your thoughts, updates, insights with Everyone</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Post Creation Modal */}
      {showCreatePost && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
          <div className="bg-card border border-border rounded-2xl w-full max-w-2xl mx-4 shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">Create Post</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowCreatePost(false)}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            
            <div className="p-6">
              <div className="flex gap-4">
                <div className="w-12 h-12 bg-gradient-to-br from-primary/20 to-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-primary font-bold text-lg">M</span>
                </div>
                <div className="flex-1">
                  <textarea
                    placeholder="What's Going on?"
                    className="w-full min-h-[120px] p-4 border border-border rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                  <div className="flex items-center justify-between mt-4">
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" className="gap-2">
                        <ImageIcon className="w-4 h-4" />
                        Photo
                      </Button>
                      <Button variant="ghost" size="sm" className="gap-2">
                        <Code className="w-4 h-4" />
                        Code
                      </Button>
                    </div>
                    <Button 
                      onClick={() => {
                        // Handle post creation
                        setShowCreatePost(false);
                      }}
                      className="px-6"
                    >
                      Post
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* ✅ Voice Search Listening Overlay — stays up on a recognizer error so
          the user sees WHY it stopped (mic blocked, no mic, offline) instead
          of the popup flashing and vanishing. */}
      {(isListening || voiceError) && (
        <div
          className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center"
          onClick={stopListening}
        >
          <div
            className="bg-card rounded-3xl p-8 max-w-md w-full mx-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Pulsing mic animation */}
            <div className="flex justify-center mb-6">
              <div
                className={`w-24 h-24 rounded-full flex items-center justify-center ${voiceError ? 'bg-muted' : 'bg-red-500 pulse-animation'}`}
              >
                <Mic className={`w-12 h-12 ${voiceError ? 'text-muted-foreground' : 'text-white'}`} />
              </div>
            </div>


            <h3 className="text-2xl font-bold text-center mb-2">
              {voiceError ? "Voice search couldn't start" : 'Listening...'}
            </h3>

            {/* Error reason, else live transcript while speaking */}
            {voiceError ? (
              <p className="text-center text-foreground mb-6 min-h-[60px]">
                {voiceError}
              </p>
            ) : transcript ? (
              <p className="text-center text-lg text-foreground mb-6 min-h-[60px]">
                "{transcript}"
              </p>
            ) : (
              <p className="text-center text-muted-foreground mb-6 min-h-[60px]">
                {t('wn.voice_hint', 'Try saying "image generation" or "text to speech"')}
              </p>
            )}

            {voiceError ? (
              <div className="flex gap-3">
                <button
                  onClick={stopListening}
                  className="flex-1 py-3 bg-muted hover:bg-muted/80 rounded-full font-medium transition-colors"
                >
                  Close
                </button>
                <button
                  onClick={startListening}
                  className="flex-1 py-3 bg-primary text-primary-foreground hover:bg-primary/90 rounded-full font-medium transition-colors"
                >
                  Try again
                </button>
              </div>
            ) : (
              <button
                onClick={stopListening}
                className="w-full py-3 bg-muted hover:bg-muted/80 rounded-full font-medium transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}