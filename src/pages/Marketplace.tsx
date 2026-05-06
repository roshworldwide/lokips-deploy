import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Fuse from 'fuse.js';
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
  File,
  Video
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { AITool, ROUTE_PATHS } from '@/lib/index';
import { demoAITools } from '@/data/index';
import { IMAGES } from '@/assets/images';
import { useRefresh } from '@/contexts/RefreshContext';
import { AIToolCard } from '@/components/Cards';
import { SEO } from '@/components/SEO';
import { RefreshableContent } from '@/components/RefreshableContent';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { createSearchIndex, expandQuery } from '@/lib/searchUtils';
import { buildSuggestionsList, getAutocompleteSuggestions } from '@/lib/autocompleteUtils';
import { SearchLoadingAnimation } from '@/components/SearchLoadingAnimation';
import { AIInsightCard, AIInsight } from '@/components/AIInsightCard';
import { generateMockInsight } from '@/lib/aiInsights';

const AI_CATEGORIES = [
  'All',
  // Content Creation
  'Text to Speech',
  'Speech to Text',
  'Image Generator',
  'Image Editor',
  'Video Generator',
  'Video Editor',
  'Music Generator',
  'Audio Editor',
  'Voice Cloning',
  'Content Writing',
  'Copywriting',
  // Development
  'Web Development',
  'App Development',
  'Code Generator',
  'Code Assistant',
  'API',
  'DevOps & Automation',
  'Testing & QA',
  'Database',
  // AI & ML
  'Large Language Models',
  'Computer Vision',
  'Natural Language Processing',
  'Machine Learning',
  'Deep Learning',
  'Reinforcement Learning',
  'Data Science',
  'Data Analytics',
  // Business & Productivity
  'Chatbot',
  'Virtual Assistant',
  'Customer Support',
  'Marketing',
  'SEO',
  'Email Automation',
  'Sales',
  'CRM',
  'Project Management',
  'Presentation',
  'Document Processing',
  'Translation',
  'Summarization',
  // Creative & Design
  'Graphic Design',
  'UI/UX Design',
  'Logo Generator',
  'Avatar Generator',
  '3D Modeling',
  'Animation',
  'Photo Enhancement',
  'Background Remover',
  // Research & Education
  'Research Assistant',
  'Education',
  'Tutoring',
  'Study Tools',
  'Citation Generator',
  // Finance & Legal
  'Finance',
  'Trading Bot',
  'Accounting',
  'Legal Assistant',
  'Contract Analysis',
  // Healthcare & Science
  'Healthcare',
  'Drug Discovery',
  'Medical Imaging',
  'Bioinformatics',
  // Other
  'Robotics',
  'IoT',
  'Cybersecurity',
  'Blockchain',
  'Gaming',
  'Social Media',
  'Productivity',
  'Search Engine',
  'Recommendation System',
  'Other',
];

export default function Marketplace() {
  const navigate = useNavigate();
  const { tools, refreshAITools, isAIRefreshing } = useRefresh();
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
  const searchInputRef = useRef<HTMLInputElement>(null);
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
  const { isListening, transcript, startListening, stopListening, isSupported } = useVoiceSearch();
  
  // ✅ Upload dropdown state
  const [showUploadDropdown, setShowUploadDropdown] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [showComingSoon, setShowComingSoon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  
  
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
  
  
  // ✅ Smart search with debounce (300ms) - only when search is submitted
  useEffect(() => {
    if (!fuseIndex) return;
    
    // Clear results when search is empty
    if (searchQuery.trim().length === 0) {
      setSearchResults(null);
      setFeaturedResult(null);
      setIsSearching(false);
      setSearchSubmitted(false);
      setAiInsight(null);
      setInsightExpanded(false);
      return;
    }
    
    // Only execute search if user has submitted (not just typing for autocomplete)
    if (!searchSubmitted) {
      return;
    }
    
    // ✅ Check if query is NLP-based
    const isNLP = isNaturalLanguageQuery(searchQuery);
    setIsNLPQuery(isNLP);
    
    if (isNLP) {
      // For NLP queries, show "Coming soon" message
      setIsSearching(false);
      setSearchResults([]);
      setFeaturedResult(null);
      setAiInsight(null);
      return;
    }
    
    setIsSearching(true);
    
    const timer = setTimeout(() => {
      // Expand query with synonyms
      const expandedQuery = expandQuery(searchQuery);
      
      console.log('🔍 Search query:', searchQuery);
      console.log('🔍 Expanded query:', expandedQuery);
      
      // Run Fuse.js search
      const results = fuseIndex.search(expandedQuery);
      const originalResults = fuseIndex.search(searchQuery);
      
      // Merge and deduplicate
      const scoreMap = new Map<string, typeof results[0]>();
      [...results, ...originalResults].forEach(r => {
        const existing = scoreMap.get(r.item.id);
        if (!existing || (r.score !== undefined && existing.score !== undefined && r.score < existing.score)) {
          scoreMap.set(r.item.id, r);
        }
      });
      
      const sorted = Array.from(scoreMap.values())
        .sort((a, b) => (a.score || 0) - (b.score || 0));
      
      console.log('🔍 Results found:', sorted.length);
      
      // Featured result if top match is very strong (score < 0.2)
      if (sorted.length > 0 && sorted[0].score !== undefined && sorted[0].score < 0.2) {
        setFeaturedResult(sorted[0].item);
        setSearchResults(sorted.slice(1).map(r => r.item));
      } else {
        setFeaturedResult(null);
        setSearchResults(sorted.map(r => r.item));
      }
      
      // ✅ Generate AI insight for this query
      const insight = generateMockInsight(searchQuery);
      setAiInsight(insight);
      setInsightExpanded(false);
      
      // Hide loading after results are ready
      setIsSearching(false);
      
    }, 300); // 300ms debounce
    
    return () => clearTimeout(timer);
  }, [searchQuery, fuseIndex, searchSubmitted]);
  
  // ✅ Keyboard navigation for autocomplete
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showSuggestions && highlightedIndex >= 0) {
        // User selected a suggestion with Enter
        selectSuggestion(suggestions[highlightedIndex]);
      } else {
        // User pressed Enter to search - submit current query
        setShowSuggestions(false);
        if (searchQuery.trim().length > 0) {
          setSearchSubmitted(true); // Trigger search
        }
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
  
  // ✅ Select suggestion
  const selectSuggestion = (suggestion: string) => {
    setSearchQuery(suggestion);
    setShowSuggestions(false);
    setSearchSubmitted(true); // Trigger search with selected suggestion
    searchInputRef.current?.focus();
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

  // featuredTools removed — promoted tools via ads now use AIToolCard directly

  // Force complete meta tag refresh to override any caching
  useEffect(() => {
    // Clear and reset document title
    document.title = 'Web Network | Lokips';
    
    // Force refresh of all meta tags by removing and re-adding them
    const metaTags = document.querySelectorAll('meta[name="description"], meta[property="og:title"], meta[property="og:description"]');
    metaTags.forEach(tag => tag.remove());
    
    // Force a re-render of the SEO component
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 100);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <SEO 
        title="Web Network"
        description="Discover and explore cutting-edge AI tools, websites, projects, APIs, and services. Find the perfect solution for your projects with our curated Web Network of innovative technologies."
        keywords="AI tools, websites, projects, web development, artificial intelligence, machine learning, Web Network, AI APIs, AI services, neural networks, deep learning, AI solutions"
        canonical={`${window.location.origin}/ai-network`}
      />
      {/* Header with Tabs - X.com Style */}
      {/* On mobile: NOT sticky — scrolls with page.
         On desktop (lg): sticky top-0. */}
      <div className="lg:sticky lg:top-0 z-40 bg-background border-b border-border">
        <div className="relative flex items-center p-3">
          {/* Centred pill tabs */}
          <div className="flex items-center justify-center gap-2 flex-1">
            <button
              onClick={() => {
                setActiveTab('social');
                navigate(ROUTE_PATHS.HOME);
              }}
              className={`px-6 py-2 rounded-full font-medium transition-all ${
                activeTab === 'social'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
            >
              Social
            </button>
            <button
              onClick={() => setActiveTab('marketplace')}
              className={`px-6 py-2 rounded-full font-medium transition-all ${
                activeTab === 'marketplace'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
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
            {searchSubmitted && searchQuery.trim().length > 0 && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSearchSubmitted(false);
                  setSearchResults(null);
                  setFeaturedResult(null);
                  setIsNLPQuery(false);
                  setAiInsight(null);
                  setInsightExpanded(false);
                }}
                className="flex items-center gap-2 text-foreground hover:text-primary transition-colors mb-4 group"
              >
                <div className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-muted transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </div>
                <span className="font-medium">Back to Web Network</span>
              </button>
            )}
            
            <div className="relative group w-full flex items-center gap-1">
              <div className="relative flex-1 search-container">
                <button
                  onClick={() => {
                    if (searchQuery.trim().length > 0) {
                      setShowSuggestions(false);
                      setSearchSubmitted(true);
                    }
                  }}
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 p-1 hover:bg-muted/50 rounded-full transition-colors"
                  aria-label="Search"
                >
                  <Search className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                </button>
                <Input
                  ref={searchInputRef}
                  placeholder={searchQuery ? 'Search Web Network...' : (animPlaceholder || 'Search Web Network...')}
                  className="pl-10 sm:pl-14 pr-[100px] sm:pr-[120px] h-12 sm:h-14 rounded-full border-border/40 bg-muted/30 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary/20 transition-all shadow-sm text-sm sm:text-base"
                  style={{
                    borderRadius: showSuggestions ? '28px 28px 0 0' : '28px',
                  }}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    // Reset search submitted when user modifies query after searching
                    if (searchSubmitted && e.target.value !== searchQuery) {
                      setSearchSubmitted(false);
                    }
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
                
                
                {/* Hidden file inputs */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        setUploadedImage(event.target?.result as string);
                        setShowComingSoon(true);
                        setShowUploadDropdown(false);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
                
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        setUploadedImage(event.target?.result as string);
                        setShowComingSoon(true);
                        setShowUploadDropdown(false);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
                
                {/* ✅ Plus button - Shows dropdown */}
                <button
                  type="button"
                  onClick={() => setShowUploadDropdown(!showUploadDropdown)}
                  title="Upload media"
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
                      onClick={() => {
                        fileInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-center gap-3 text-sm"
                    >
                      <ImageIcon className="w-4 h-4 text-foreground" />
                      <span>Image</span>
                    </button>
                    <button
                      onClick={() => {
                        fileInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-center gap-3 text-sm border-t border-border"
                    >
                      <File className="w-4 h-4 text-foreground" />
                      <span>File</span>
                    </button>
                    <button
                      onClick={() => {
                        videoInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-center gap-3 text-sm border-t border-border"
                    >
                      <Video className="w-4 h-4 text-foreground" />
                      <span>Video</span>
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
                  title={isSupported ? (isListening ? 'Stop listening' : 'Search by voice') : 'Voice search not supported in this browser'}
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
              
              {/* ✅ Image preview below search bar */}
              {uploadedImage && (
                <div className="absolute top-full left-0 right-0 mt-2 p-4 bg-card border border-border rounded-xl shadow-lg z-40">
                  <div className="flex items-start gap-3">
                    <img src={uploadedImage} alt="Uploaded" className="w-20 h-20 object-cover rounded-lg" />
                    <div className="flex-1">
                      <p className="text-sm font-medium mb-1">🚀 AI-Powered Analysis — Coming Soon!</p>
                      <p className="text-xs text-muted-foreground">Powered by Claude AI</p>
                    </div>
                    <button
                      onClick={() => {
                        setUploadedImage(null);
                        setShowComingSoon(false);
                      }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}
              
              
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
                  title="Filter by category"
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
                      Categories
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
              
              {/* Manage Button - Desktop */}
              <button
                onClick={() => navigate(ROUTE_PATHS.MANAGE_PROJECTS)}
                className="bg-primary hover:bg-primary/90 text-white rounded-full px-3 py-2 sm:px-5 sm:py-3 flex items-center gap-1 sm:gap-2 transition-all shadow-sm hover:shadow-md"
                title="Manage your projects"
              >
                <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="text-xs sm:text-sm font-medium hidden sm:inline">Manage</span>
                <span className="text-xs font-medium sm:hidden">Manage</span>
              </button>
              {/* Mobile Manage Icon - Icon only */}

              </div>
            </div>
          </div>
        </div>
        
<RefreshableContent onRefresh={handleRefresh}>
          <div className="w-full px-0 sm:px-0 lg:px-8">


          {/* ✅ Search Results Section - only show when search is submitted */}
          {searchQuery.trim().length > 0 && searchSubmitted && (
            <div className="mb-12">
              {/* ✅ NLP Query - Coming Soon */}
              {isNLPQuery && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="bg-gradient-to-br from-primary/10 to-primary/5 rounded-full p-8 mb-6">
                    <Sparkles className="w-12 h-12 text-primary" />
                  </div>
                  <h3 className="text-2xl font-bold mb-3">AI-Powered Search Coming Soon!</h3>
                  <p className="text-muted-foreground max-w-md mb-2">
                    We're working on natural language understanding for queries like:
                  </p>
                  <p className="text-foreground font-medium mb-6">"{searchQuery}"</p>
                  <p className="text-sm text-muted-foreground">
                    For now, try searching with specific tool names or keywords.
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
              
              {/* ✅ AI INSIGHT SECTION — like Google AI Overview */}
              {!isNLPQuery && !isSearching && aiInsight && (
                <AIInsightCard 
                  insight={aiInsight} 
                  expanded={insightExpanded}
                  onToggle={() => setInsightExpanded(!insightExpanded)}
                />
              )}
              
              {/* ✅ Loading animation */}
              {!isNLPQuery && isSearching && (
                <SearchLoadingAnimation />
              )}
              
              {/* No results */}
              {!isNLPQuery && !isSearching && filteredTools.length === 0 && !featuredResult && (
                <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                  <div className="text-6xl mb-4">🔍</div>
                  <h3 className="text-xl font-semibold mb-2">No tools found</h3>
                  <p className="text-muted-foreground max-w-md mb-6">
                    Try different keywords or browse all tools
                  </p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSearchSubmitted(false);
                      setSearchResults(null);
                      setFeaturedResult(null);
                      setAiInsight(null);
                    }}
                    className="px-6 py-3 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                  >
                    Browse All Tools
                  </button>
                </div>
              )}
              
{/* SEARCH RESULTS — only matching tools (including featured result) */}
              {!isNLPQuery && !isSearching && (featuredResult || filteredTools.length > 0) && (
                <div className="px-0 sm:px-0">
                  <h3 className="text-base font-bold text-foreground mb-3 px-4 flex items-center gap-2">
                    🔧 Tools & Projects on Lokips
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid px-0 sm:px-0">
                    {/* Show featured result first if exists */}
                    {featuredResult && (
                      <AIToolCard key={featuredResult.id} tool={featuredResult} />
                    )}
                    {/* Then show rest of results */}
                    {filteredTools.map((tool) => (
                      <AIToolCard key={tool.id} tool={tool} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ✅ Normal Tools Grid (when not searching OR when typing but not submitted) */}
          {(searchQuery.trim().length === 0 || !searchSubmitted) && (
            <>
              {filteredTools.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xl font-bold">
                      {selectedCategory === 'All' ? 'All Tools' : `${selectedCategory} Tools`}
                      <span className="text-muted-foreground font-normal ml-2">
                        ({filteredTools.length} {filteredTools.length === 1 ? 'tool' : 'tools'})
                      </span>
                    </h3>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3 sm:gap-6 auto-rows-fr tools-grid px-0 sm:px-0">
                    {filteredTools.map((tool) => (
                      <AIToolCard key={tool.id} tool={tool} />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="bg-muted rounded-full p-6 mb-4">
                    <Search className="w-10 h-10 text-muted-foreground" />
                  </div>
                  <h3 className="text-xl font-semibold mb-2">No tools found</h3>
                  <p className="text-muted-foreground max-w-md">
                    Try adjusting your search terms or filters to find what you're looking for.
                  </p>
                </div>
              )}
            </>
          )}
          </div>
        </RefreshableContent>
      </main>
      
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
      
      {/* ✅ Voice Search Listening Overlay */}
      {isListening && (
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
                className="w-24 h-24 rounded-full bg-red-500 flex items-center justify-center pulse-animation"
              >
                <Mic className="w-12 h-12 text-white" />
              </div>
            </div>
            
            
            <h3 className="text-2xl font-bold text-center mb-2">
              Listening...
            </h3>
            
            {/* Show live transcript while speaking */}
            {transcript ? (
              <p className="text-center text-lg text-foreground mb-6 min-h-[60px]">
                "{transcript}"
              </p>
            ) : (
              <p className="text-center text-muted-foreground mb-6 min-h-[60px]">
                Try saying "image generation" or "text to speech"
              </p>
            )}
            
            <button
              onClick={stopListening}
              className="w-full py-3 bg-muted hover:bg-muted/80 rounded-full font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      
    </div>
  );
}