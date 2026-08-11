import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AITool } from '@/lib/index';
import { fetchToolsPage, adaptApiTool } from '@/lib/api/tools';
import { usePostDistribution } from './PostDistributionContext';

/** Page size for the cursor-paginated Web-Network tools list. */
const TOOLS_PAGE_SIZE = 50;

interface RefreshContextType {
  // AI tools state
  tools: AITool[];
  setTools: React.Dispatch<React.SetStateAction<AITool[]>>;
  refreshAITools: () => Promise<void>;
  /** Fetch + append the next page of tools. No-op while loading or exhausted. */
  loadMoreAITools: () => Promise<void>;
  /** Another page of tools is available from the server. */
  hasMoreAITools: boolean;
  /** A `loadMoreAITools()` page fetch is in flight. */
  isLoadingMoreAITools: boolean;

  // Social feed refresh (now integrated with PostDistributionContext)
  refreshSocialFeed: () => Promise<void>;

  // Refresh states
  isSocialRefreshing: boolean;
  isAIRefreshing: boolean;
  postsVersion: number;
}

const RefreshContext = createContext<RefreshContextType | undefined>(undefined);

export function RefreshProvider({ children }: { children: React.ReactNode }) {
  const [tools, setTools] = useState<AITool[]>([]);
  const [isSocialRefreshing, setIsSocialRefreshing] = useState(false);
  const [isAIRefreshing, setIsAIRefreshing] = useState(false);
  const [isLoadingMoreAITools, setIsLoadingMoreAITools] = useState(false);
  const [hasMoreAITools, setHasMoreAITools] = useState(false);
  const [postsVersion, setPostsVersion] = useState(0);
  // Cursor + in-flight guard in refs so loadMore reads the latest without
  // being recreated on every render.
  const toolsCursorRef = useRef<string | null>(null);
  const toolsLoadingRef = useRef(false);

  // Load page 1 of tools from API on mount.
  useEffect(() => {
    let cancelled = false;
    toolsLoadingRef.current = true;
    fetchToolsPage({ limit: TOOLS_PAGE_SIZE })
      .then(({ tools: apiTools, nextCursor }) => {
        if (cancelled) return;
        setTools(apiTools.map(adaptApiTool));
        toolsCursorRef.current = nextCursor;
        setHasMoreAITools(nextCursor != null);
      })
      .catch(() => {/* leave tools empty on error */})
      .finally(() => { toolsLoadingRef.current = false; });
    return () => { cancelled = true; };
  }, []);

  // Append the next cursor page, deduping by id.
  const loadMoreAITools = useCallback(async () => {
    if (toolsLoadingRef.current) return;
    const cursor = toolsCursorRef.current;
    if (cursor == null) return;
    toolsLoadingRef.current = true;
    setIsLoadingMoreAITools(true);
    try {
      const { tools: apiTools, nextCursor } = await fetchToolsPage({ limit: TOOLS_PAGE_SIZE, cursor });
      const adapted = apiTools.map(adaptApiTool);
      setTools((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const fresh = adapted.filter((t) => !seen.has(t.id));
        return fresh.length === 0 ? prev : [...prev, ...fresh];
      });
      toolsCursorRef.current = nextCursor;
      setHasMoreAITools(nextCursor != null);
    } catch {
      // keep existing tools on error
    } finally {
      toolsLoadingRef.current = false;
      setIsLoadingMoreAITools(false);
    }
  }, []);

  const refreshSocialFeed = useCallback(async () => {
    setIsSocialRefreshing(true);
    
    // Simulate API call
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Create realistic new posts from our demo users
    const refreshPosts = [
      {
        id: `refresh-${Date.now()}-1`,
        userId: 'u10',
        authorName: 'Dr. Maya Patel',
        authorHandle: 'maya_ethics',
        authorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=maya',
        content: `🔥 BREAKING: Just discovered a critical bias in GPT-4's medical recommendations. Our EthicsGuard AI caught it in real-time during a clinical trial.\\n\\nThis is exactly why we need continuous AI monitoring in healthcare. Lives depend on it. Thread below 🧵\\n\\n#AIEthics #HealthcareAI #Bias`,
        likes: Math.floor(Math.random() * 1000) + 800,  // Higher engagement for visibility
        comments: Math.floor(Math.random() * 100) + 50,
        shares: Math.floor(Math.random() * 200) + 100,
        reposts: Math.floor(Math.random() * 150) + 75,
        timestamp: new Date().toISOString(),
        hashtags: ['#AIEthics', '#HealthcareAI', '#Bias'],
        isLiked: false,
        isReposted: false,
        likedBy: [] as string[],
        repostedBy: [] as string[]
      },
      {
        id: `refresh-${Date.now()}-2`,
        userId: 'u11',
        authorName: 'James Rodriguez',
        authorHandle: 'james_voice',
        authorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=james',
        content: `🎤 VoiceFlow Pro update is LIVE! \\n\\n✨ Sub-100ms latency (down from 200ms)\\n✨ Memory that persists across sessions\\n✨ Emotional tone detection\\n✨ 40+ languages supported\\n\\nOpen source release in 3 days. Who's ready to build the future of voice AI? 🚀`,
        likes: Math.floor(Math.random() * 1200) + 1000,  // Higher engagement for visibility
        comments: Math.floor(Math.random() * 120) + 80,
        shares: Math.floor(Math.random() * 250) + 150,
        reposts: Math.floor(Math.random() * 200) + 100,
        timestamp: new Date().toISOString(),
        hashtags: ['#VoiceAI', '#OpenSource', '#RealTime'],
        isLiked: false,
        isReposted: false,
        likedBy: [] as string[],
        repostedBy: [] as string[]
      },
      {
        id: `refresh-${Date.now()}-3`,
        userId: 'c10',
        authorName: 'QuantumLabs Inc.',
        authorHandle: 'quantumlabs',
        authorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=quantum',
        content: `🧠 QUANTUM BREAKTHROUGH ALERT \\n\\nOur QuantumNet just solved the traveling salesman problem for 10,000 cities in 0.3 seconds. Classical computers would need centuries.\\n\\nQuantum + AI = The future is here. Paper publishing in Nature next week. 💥\\n\\n#QuantumAI #Breakthrough #Research`,
        likes: Math.floor(Math.random() * 1500) + 1200,  // Highest engagement for visibility
        comments: Math.floor(Math.random() * 150) + 100,
        shares: Math.floor(Math.random() * 400) + 200,
        reposts: Math.floor(Math.random() * 300) + 150,
        timestamp: new Date().toISOString(),
        hashtags: ['#QuantumAI', '#Breakthrough', '#Research'],
        isLiked: false,
        isReposted: false,
        likedBy: [] as string[],
        repostedBy: [] as string[]
      }
    ];
    
    // Randomly select 1-2 posts to add
    const newPosts = refreshPosts.slice(0, Math.floor(Math.random() * 2) + 1);
    
    // Dispatch event to notify PostDistributionContext with new posts AND engagement updates
    window.dispatchEvent(new CustomEvent('refreshPosts', { 
      detail: { 
        newPosts,
        shouldUpdateEngagement: true // Signal to update engagement on existing posts
      } 
    }));
    
    setPostsVersion(prev => prev + 1);
    console.log('🔄 RefreshContext: Dispatched refresh event with', newPosts.length, 'new posts + engagement updates');
    
    setIsSocialRefreshing(false);
  }, []);

  const refreshAITools = useCallback(async () => {
    // A refresh RESETS pagination: re-fetch page 1 and drop the old cursor.
    setIsAIRefreshing(true);
    toolsLoadingRef.current = true;
    try {
      const { tools: apiTools, nextCursor } = await fetchToolsPage({ limit: TOOLS_PAGE_SIZE });
      setTools(apiTools.map(adaptApiTool));
      toolsCursorRef.current = nextCursor;
      setHasMoreAITools(nextCursor != null);
    } catch {
      // keep existing tools on error
    } finally {
      toolsLoadingRef.current = false;
      setIsAIRefreshing(false);
    }
  }, []);

  return (
    <RefreshContext.Provider value={{
      tools,
      setTools,
      refreshAITools,
      loadMoreAITools,
      hasMoreAITools,
      isLoadingMoreAITools,
      refreshSocialFeed,
      isSocialRefreshing,
      isAIRefreshing,
      postsVersion
    }}>
      {children}
    </RefreshContext.Provider>
  );
}

export function useRefresh() {
  const context = useContext(RefreshContext);
  if (context === undefined) {
    throw new Error('useRefresh must be used within a RefreshProvider');
  }
  return context;
}