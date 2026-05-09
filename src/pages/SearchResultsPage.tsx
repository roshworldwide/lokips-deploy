import React, { useState, useEffect } from 'react';
import { Search, ArrowLeft, Users, Hash, Zap, Briefcase, MapPin, Clock, DollarSign } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/UserAvatar';
import { demoPosts, demoAITools, demoUsers } from '@/data/index';
import { useAuth } from '@/hooks/useAuth';
import { PostCard, AIToolCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { searchAll } from '@/lib/api/search';
import { adaptApiPost } from '@/lib/api/posts';
import type { Post } from '@/lib/index';

interface SearchResult {
  id: string;
  type: 'account' | 'post' | 'aitool';
  content: any;
}

interface Account {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio: string;
  followers: number;
  isVerified: boolean;
  isFollowing: boolean;
}


interface AITool {
  id: string;
  name: string;
  description: string;
  category: string;
  rating: number;
  users: number;
  isPremium: boolean;
  logo: string;
}

const SearchResultsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  
  // ✅ FIX: Default to 'posts' tab when query is a hashtag (starts with #)
  const isHashtagSearch = query.startsWith('#') || query.startsWith('%23');
  const [activeTab, setActiveTab] = useState<'accounts' | 'posts' | 'aitools' | 'work' | 'whoToFollow'>(isHashtagSearch ? 'posts' : 'accounts');
  const [searchQuery, setSearchQuery] = useState(query);
  const [filter, setFilter] = useState<'top' | 'latest'>('top');

  // Sync searchQuery and tab when URL query param changes (e.g., hashtag click navigates here)
  useEffect(() => {
    setSearchQuery(query);
    if (query.startsWith('#') || query.startsWith('%23')) {
      setActiveTab('posts');
    }
  }, [query]);

  // Fetch posts + hashtag matches from the backend whenever query changes.
  const [apiPosts, setApiPosts] = useState<Post[]>([]);
  const [apiPostsLoading, setApiPostsLoading] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) { setApiPosts([]); return; }
    let cancelled = false;
    setApiPostsLoading(true);
    searchAll(q, 'all', 20)
      .then((r) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const combined = [...(r.posts ?? []), ...(r.hashtagPosts ?? [])]
          .filter((p) => { if (seen.has(p.id)) return false; seen.add(p.id); return true; })
          .map(adaptApiPost);
        setApiPosts(combined);
      })
      .catch(() => { if (!cancelled) setApiPosts([]); })
      .finally(() => { if (!cancelled) setApiPostsLoading(false); });
    return () => { cancelled = true; };
  }, [query]);

  // Mock data
  const mockAccounts: Account[] = [
    {
      id: '1',
      name: 'Dr. Sarah Chen',
      username: 'sarahchen_ai',
      avatar: '/api/placeholder/40/40',
      bio: 'AI Researcher at MIT. Working on machine learning and neural networks.',
      followers: 15400,
      isVerified: true,
      isFollowing: false
    },
    {
      id: '2',
      name: 'Alex Rodriguez',
      username: 'alexr_dev',
      avatar: '/api/placeholder/40/40',
      bio: 'Full Stack Developer. Building the future with code.',
      followers: 8200,
      isVerified: false,
      isFollowing: true
    },
    {
      id: '3',
      name: 'Emma Thompson',
      username: 'emmathompson',
      avatar: '/api/placeholder/40/40',
      bio: 'Climate Scientist. Passionate about environmental research.',
      followers: 22100,
      isVerified: true,
      isFollowing: false
    }
  ];



  const mockAITools: AITool[] = [
    {
      id: '1',
      name: 'GPT-4 Assistant',
      description: 'Advanced language model for text generation, analysis, and conversation.',
      category: 'Language Model',
      rating: 4.8,
      users: 1200000,
      isPremium: true,
      logo: '/api/placeholder/40/40'
    },
    {
      id: '2',
      name: 'DALL-E 3',
      description: 'AI-powered image generation from text descriptions.',
      category: 'Image Generation',
      rating: 4.6,
      users: 800000,
      isPremium: true,
      logo: '/api/placeholder/40/40'
    },
    {
      id: '3',
      name: 'Code Copilot',
      description: 'AI pair programmer that helps you write better code faster.',
      category: 'Development',
      rating: 4.7,
      users: 950000,
      isPremium: false,
      logo: '/api/placeholder/40/40'
    }
  ];

  // Calculate relevance scores for Who to Follow
  const whoToFollowUsers = React.useMemo(() => {
    if (!query || !user) return mockAccounts.filter(account => !account.isFollowing).slice(0, 3);
    
    const keyword = query.toLowerCase().replace('#', '');
    const userScores = new Map<string, number>();

    demoUsers.forEach(u => {
      if (u.id === user.id) return; // Exclude current user
      if (u.isFollowing) return; // Exclude users already following
      
      let score = 0;

      // Posts created with this keyword (score: +10 per post)
      const userPosts = demoPosts.filter(p => p.userId === u.id);
      const postsWithKeyword = userPosts.filter(p => {
        const content = p.content.toLowerCase();
        const hashtags = p.hashtags?.map(h => h.toLowerCase()) || [];
        return content.includes(`#${keyword}`) || content.includes(keyword) || hashtags.includes(keyword);
      });
      score += postsWithKeyword.length * 10;

      // Tools published with this keyword (score: +15 per tool)
      const userTools = demoAITools.filter(t => t.sellerId === u.id);
      const toolsWithKeyword = userTools.filter(t => {
        const name = t.name.toLowerCase();
        const description = t.description.toLowerCase();
        const tags = t.tags?.map(tag => tag.toLowerCase()) || [];
        return name.includes(keyword) || description.includes(keyword) || tags.includes(keyword);
      });
      score += toolsWithKeyword.length * 15;

      // Simulate interactions based on user activity
      const postsWithKeywordAll = demoPosts.filter(p => {
        const content = p.content.toLowerCase();
        const hashtags = p.hashtags?.map(h => h.toLowerCase()) || [];
        return content.includes(`#${keyword}`) || content.includes(keyword) || hashtags.includes(keyword);
      });
      
      const activityMultiplier = Math.min((u.followers || 0) / 10000, 1);
      const estimatedLikes = Math.floor(postsWithKeywordAll.length * activityMultiplier * 0.3);
      const estimatedReposts = Math.floor(postsWithKeywordAll.length * activityMultiplier * 0.1);
      const estimatedComments = Math.floor(postsWithKeywordAll.length * activityMultiplier * 0.15);
      
      score += estimatedLikes * 1;      // +1 per like
      score += estimatedReposts * 2;    // +2 per repost
      score += estimatedComments * 3;   // +3 per comment
      
      // Tools starred with this keyword (+1 per star)
      const toolsWithKeywordAll = demoAITools.filter(t => {
        const name = t.name.toLowerCase();
        const description = t.description.toLowerCase();
        const tags = t.tags?.map(tag => tag.toLowerCase()) || [];
        return name.includes(keyword) || description.includes(keyword) || tags.includes(keyword);
      });
      const estimatedStars = Math.floor(toolsWithKeywordAll.length * activityMultiplier * 0.2);
      score += estimatedStars * 1;

      // Follower count boost (+0.01 per follower)
      score += (u.followers || 0) * 0.01;

      if (score > 0) {
        userScores.set(u.id, score);
      }
    });

    // Sort by score and return top users
    return Array.from(userScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([userId]) => demoUsers.find(u => u.id === userId)!)
      .filter(Boolean);
  }, [query, user]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search/results?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleFollowToggle = (accountId: string) => {
    // In a real app, this would make an API call
    console.log('Toggle follow for account:', accountId);
  };

  const tabs = [
    { id: 'accounts', label: 'People', icon: Users },
    { id: 'posts', label: 'Posts', icon: Hash },
    { id: 'aitools', label: 'Web Network', icon: Zap },
    { id: 'work', label: 'Work', icon: Briefcase },
    { id: 'whoToFollow', label: 'Who to Follow', icon: Users }
  ];

  const renderAccounts = () => (
    <div className="space-y-4">
      {mockAccounts.map((account) => (
        <div key={account.id} className="bg-card rounded-lg border p-4">
          <div className="flex items-start justify-between">
            <button
              onClick={() => navigate(`/profile/${account.username}`)}
              className="flex items-start gap-3 flex-1 text-left"
            >
              <UserAvatar 
                name={account.name}
                imageUrl={account.avatar}
                size="md"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-semibold truncate">{account.name}</span>
                  {account.isVerified && (
                    <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">@{account.username}</p>
                <p className="text-sm mt-1 line-clamp-2">{account.bio}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {account.followers.toLocaleString()} followers
                </p>
              </div>
            </button>
            <button
              onClick={() => handleFollowToggle(account.id)}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
                account.isFollowing
                  ? "bg-muted text-foreground hover:bg-muted/80"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              )}
            >
              {account.isFollowing ? 'Following' : 'Follow'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );

  const renderPosts = () => {
    if (apiPostsLoading) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    if (apiPosts.length === 0) {
      return (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No posts found for '{query}'</p>
        </div>
      );
    }
    return (
      <div className="space-y-0">
        {apiPosts.map((post) => <PostCard key={post.id} post={post} />)}
      </div>
    );
  };

  const renderAITools = () => {
    // Filter tools by search query
    const keyword = query.toLowerCase().replace('#', '');
    const filteredTools = demoAITools.filter(tool => {
      const name = tool.name.toLowerCase();
      const description = tool.description.toLowerCase();
      const tags = tool.tags?.map(t => t.toLowerCase()) || [];
      const category = tool.category.toLowerCase();
      
      return name.includes(keyword) || 
             description.includes(keyword) || 
             tags.some(tag => tag.includes(keyword)) ||
             category.includes(keyword);
    });
    
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredTools.length > 0 ? (
          filteredTools.map((tool) => (
            <AIToolCard key={tool.id} tool={tool} />
          ))
        ) : (
          <div className="col-span-2 text-center py-12">
            <p className="text-muted-foreground">No Web Network tools found for '{query}'</p>
          </div>
        )}
      </div>
    );
  };

  const renderWhoToFollow = () => (
    <div className="space-y-4">
      {whoToFollowUsers.length > 0 ? (
        whoToFollowUsers.map((user) => (
        <div key={user.id} className="bg-card rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate(`/profile/${user.username}`)}
              className="flex items-center gap-3 flex-1 text-left"
            >
              <UserAvatar 
                name={user.name}
                imageUrl={user.avatar}
                size="md"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-medium truncate">{user.name}</span>
                  {user.isVerified && (
                    <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                <p className="text-xs text-muted-foreground truncate">{user.bio}</p>
                <p className="text-xs text-muted-foreground">{user.followers.toLocaleString()} followers</p>
              </div>
            </button>
            <button
              onClick={() => handleFollowToggle(user.id)}
              className="px-4 py-1.5 bg-primary text-primary-foreground rounded-full text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              Follow
            </button>
          </div>
        </div>
      ))
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No recommendations found for '{query}'. Try a different search.</p>
        </div>
      )}
    </div>
  );

  // ── Work / Jobs tab ──────────────────────────────────────────────────────
  const renderWork = () => {
    // Load real jobs from localStorage; seed mock jobs if none
    let allJobs: any[] = [];
    try { allJobs = JSON.parse(localStorage.getItem('lokips_jobs') || '[]'); } catch { allJobs = []; }

    if (allJobs.length === 0) {
      allJobs = [
        { id: 'job-1', title: 'Senior Frontend Engineer', company: 'Lokips', location: 'Mumbai, India', type: 'Full-time', mode: 'Remote', salary: '₹18–28 LPA', skills: ['React', 'TypeScript', 'Tailwind'], postedBy: 'Lokips HR', postedAt: Date.now() - 86400000 * 2 },
        { id: 'job-2', title: 'AI/ML Engineer', company: 'DataLabs AI', location: 'Bengaluru, India', type: 'Full-time', mode: 'Hybrid', salary: '₹22–35 LPA', skills: ['Python', 'TensorFlow', 'LLMs'], postedBy: 'DataLabs HR', postedAt: Date.now() - 86400000 * 3 },
        { id: 'job-3', title: 'Product Manager — Web3', company: 'ChainVentures', location: 'Remote', type: 'Full-time', mode: 'Remote', salary: '$80–120K', skills: ['Product', 'Blockchain', 'Go-to-Market'], postedBy: 'ChainVentures', postedAt: Date.now() - 86400000 },
        { id: 'job-4', title: 'Backend Developer (Node.js)', company: 'FinStack', location: 'Pune, India', type: 'Full-time', mode: 'On-site', salary: '₹12–20 LPA', skills: ['Node.js', 'PostgreSQL', 'AWS'], postedBy: 'FinStack Tech', postedAt: Date.now() - 86400000 * 5 },
        { id: 'job-5', title: 'UI/UX Designer', company: 'CreativeHive', location: 'Delhi, India', type: 'Contract', mode: 'Remote', salary: '₹60–90K/month', skills: ['Figma', 'Prototyping', 'Research'], postedBy: 'CreativeHive', postedAt: Date.now() - 86400000 * 4 },
        { id: 'job-6', title: 'DevOps Engineer', company: 'CloudNex', location: 'Hyderabad, India', type: 'Full-time', mode: 'Hybrid', salary: '₹15–25 LPA', skills: ['Docker', 'Kubernetes', 'Terraform'], postedBy: 'CloudNex', postedAt: Date.now() - 86400000 * 7 },
        { id: 'job-7', title: 'Data Scientist — NLP', company: 'LinguaAI', location: 'Remote', type: 'Full-time', mode: 'Remote', salary: '$90–130K', skills: ['Python', 'NLP', 'PyTorch'], postedBy: 'LinguaAI', postedAt: Date.now() - 86400000 * 6 },
        { id: 'job-8', title: 'iOS Developer (Swift)', company: 'AppForge', location: 'Mumbai, India', type: 'Full-time', mode: 'On-site', salary: '₹14–22 LPA', skills: ['Swift', 'SwiftUI', 'Core Data'], postedBy: 'AppForge', postedAt: Date.now() - 86400000 * 8 },
      ];
      try { localStorage.setItem('lokips_jobs', JSON.stringify(allJobs)); } catch { /* ignore */ }
    }

    const keyword = (query || searchQuery).toLowerCase().replace('#', '').trim();
    const filteredJobs = keyword
      ? allJobs.filter((job: any) => {
          const haystack = [
            job.title, job.company, job.location, job.type, job.mode,
            ...(job.skills || []), job.postedBy || '',
          ].join(' ').toLowerCase();
          return haystack.includes(keyword);
        })
      : allJobs;

    const formatDate = (ts: number) => {
      const diff = Date.now() - ts;
      const days = Math.floor(diff / 86400000);
      if (days === 0) return 'Today';
      if (days === 1) return 'Yesterday';
      return `${days}d ago`;
    };

    const modeColor = (mode: string) => {
      if (mode === 'Remote') return 'bg-green-100 text-green-700';
      if (mode === 'Hybrid') return 'bg-blue-100 text-blue-700';
      return 'bg-gray-100 text-gray-700';
    };

    return (
      <div className="space-y-3">
        {filteredJobs.length === 0 ? (
          <div className="text-center py-12">
            <Briefcase className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground">No jobs found matching your search</p>
          </div>
        ) : (
          filteredJobs.map((job: any) => (
            <div key={job.id} className="bg-card border border-border rounded-2xl p-4 hover:bg-muted/30 transition-colors cursor-pointer">
              <div className="flex items-start gap-3">
                {/* Company icon */}
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <Briefcase className="w-5 h-5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  {/* Title */}
                  <h3 className="font-bold text-base mb-0.5 truncate">{job.title}</h3>
                  {/* Company */}
                  <p className="text-sm font-medium text-muted-foreground mb-2">{job.company}</p>
                  {/* Meta row */}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground mb-2">
                    <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{job.location}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{job.type}</span>
                    {job.salary && <span className="flex items-center gap-1"><DollarSign className="w-3 h-3" />{job.salary}</span>}
                  </div>
                  {/* Skills */}
                  {job.skills && job.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-2">
                      {job.skills.slice(0, 5).map((skill: string) => (
                        <span key={skill} className="px-2 py-0.5 rounded-full bg-muted text-xs font-medium">{skill}</span>
                      ))}
                    </div>
                  )}
                  {/* Footer */}
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs text-muted-foreground">Posted by {job.postedBy} · {formatDate(job.postedAt)}</span>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${modeColor(job.mode)}`}>{job.mode}</span>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'accounts':
        return renderAccounts();
      case 'posts':
        return renderPosts();
      case 'aitools':
        return renderAITools();
      case 'work':
        return renderWork();
      case 'whoToFollow':
        return renderWhoToFollow();
      default:
        return renderAccounts();
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-background/80 backdrop-blur border-b">
        <div className="flex items-center gap-4 p-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-muted rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <form onSubmit={handleSearch}>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-muted rounded-full border-0 focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>
            </form>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-colors relative",
                  activeTab === tab.id
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {activeTab === tab.id && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                )}
              </button>
            );
          })}
        </div>
        
        {/* Filter Pills (for Posts and AI Tools tabs only) */}
        {(activeTab === 'posts' || activeTab === 'aitools') && (
          <div className="flex gap-3 px-4 py-3 border-b border-border">
            <button
              onClick={() => setFilter('top')}
              className={cn(
                "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                filter === 'top'
                  ? "bg-foreground text-background"
                  : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              Top
            </button>
            <button
              onClick={() => setFilter('latest')}
              className={cn(
                "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                filter === 'latest'
                  ? "bg-foreground text-background"
                  : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              Latest
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto p-4">
        {query && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold mb-2">
              Search results for "{query}"
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing results in {tabs.find(t => t.id === activeTab)?.label}
            </p>
          </div>
        )}
        
        {renderContent()}
      </div>
    </div>
  );
};

export default SearchResultsPage;