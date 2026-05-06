import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Sparkles, 
  TrendingUp, 
  Users, 
  Zap, 
  Target, 
  Brain,
  Star,
  Eye,
  Heart,
  MessageSquare,
  Share2,
  Clock,
  Filter,
  RefreshCw,
  ChevronRight,
  X,
  Lightbulb,
  Rocket,
  Award
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { AIToolCard, PostCard } from '@/components/Cards';
import { demoAITools, demoUsers, demoPosts } from '@/data/index';
import { AITool, User, Post } from '@/lib/index';

interface Recommendation {
  id: string;
  type: 'tool' | 'user' | 'post' | 'hashtag' | 'trend' | 'opportunity';
  title: string;
  description: string;
  reason: string;
  confidence: number;
  priority: 'high' | 'medium' | 'low';
  category: string;
  data?: AITool | User | Post;
  metadata?: {
    potentialViews?: number;
    potentialRevenue?: number;
    engagementRate?: number;
    trendingScore?: number;
    similarityScore?: number;
  };
  actionable: boolean;
  actionText?: string;
  actionUrl?: string;
}

interface AIInsight {
  id: string;
  type: 'performance' | 'opportunity' | 'trend' | 'optimization';
  title: string;
  description: string;
  impact: 'high' | 'medium' | 'low';
  effort: 'low' | 'medium' | 'high';
  timeframe: 'immediate' | 'short' | 'medium' | 'long';
  metrics?: {
    currentValue: number;
    projectedValue: number;
    improvement: number;
  };
}

// Mock AI recommendations
const mockRecommendations: Recommendation[] = [
  {
    id: 'r1',
    type: 'tool',
    title: 'Trending AI Tool: VisionCraft AI',
    description: 'This computer vision tool is gaining massive traction. Similar to your DataMind Analytics.',
    reason: 'Based on your interest in data analysis tools and current market trends',
    confidence: 92,
    priority: 'high',
    category: 'Computer Vision',
    data: demoAITools.find(t => t.name.includes('VisionCraft')),
    metadata: {
      potentialViews: 15420,
      trendingScore: 8.7,
      similarityScore: 85
    },
    actionable: true,
    actionText: 'Explore Tool',
    actionUrl: '/tool/t3'
  },
  {
    id: 'r2',
    type: 'user',
    title: 'Connect with Sarah Chen',
    description: 'AI researcher with 15K followers, frequently posts about machine learning trends.',
    reason: 'High engagement rate and similar interests to your content',
    confidence: 88,
    priority: 'high',
    category: 'Networking',
    data: demoUsers.find(u => u.name === 'Sarah Chen'),
    metadata: {
      engagementRate: 12.4,
      similarityScore: 78
    },
    actionable: true,
    actionText: 'Follow',
    actionUrl: '/profile/sarah-chen'
  },
  {
    id: 'r3',
    type: 'opportunity',
    title: 'Create a Code Generation Tool',
    description: 'Market gap identified: Advanced code generation for Rust and Zig languages.',
    reason: 'Low competition, high demand based on recent search trends',
    confidence: 85,
    priority: 'medium',
    category: 'Market Opportunity',
    metadata: {
      potentialRevenue: 25000,
      potentialViews: 50000
    },
    actionable: true,
    actionText: 'Start Building',
    actionUrl: '/publish'
  },
  {
    id: 'r4',
    type: 'trend',
    title: 'AI Ethics Discussion Trending',
    description: 'Posts about AI ethics are getting 3x more engagement this week.',
    reason: 'Recent industry events have sparked conversations about responsible AI',
    confidence: 91,
    priority: 'high',
    category: 'Content Strategy',
    metadata: {
      engagementRate: 18.5,
      trendingScore: 9.2
    },
    actionable: true,
    actionText: 'Create Post',
    actionUrl: '/social'
  },
  {
    id: 'r5',
    type: 'post',
    title: 'Viral Post: "The Future of AI Development"',
    description: 'This post by Marcus Thorne has 2.3K likes and growing rapidly.',
    reason: 'Similar topic to your recent posts, high engagement potential',
    confidence: 79,
    priority: 'medium',
    category: 'Content Inspiration',
    data: demoPosts.find(p => p.content.includes('Future')),
    metadata: {
      engagementRate: 15.2,
      potentialViews: 8500
    },
    actionable: true,
    actionText: 'View Post',
    actionUrl: '/post/p1'
  }
];

// Mock AI insights
const mockInsights: AIInsight[] = [
  {
    id: 'i1',
    type: 'performance',
    title: 'Your engagement rate is 23% above average',
    description: 'Your posts are performing exceptionally well. Consider posting more frequently to capitalize on this momentum.',
    impact: 'high',
    effort: 'low',
    timeframe: 'immediate',
    metrics: {
      currentValue: 12.4,
      projectedValue: 18.7,
      improvement: 51
    }
  },
  {
    id: 'i2',
    type: 'opportunity',
    title: 'Untapped audience in Europe',
    description: 'Only 15% of your followers are from Europe, but European users show 40% higher engagement with AI tools.',
    impact: 'medium',
    effort: 'medium',
    timeframe: 'short',
    metrics: {
      currentValue: 15,
      projectedValue: 35,
      improvement: 133
    }
  },
  {
    id: 'i3',
    type: 'optimization',
    title: 'Optimal posting time: 2-4 PM EST',
    description: 'Your posts get 67% more engagement when published between 2-4 PM EST on weekdays.',
    impact: 'medium',
    effort: 'low',
    timeframe: 'immediate'
  },
  {
    id: 'i4',
    type: 'trend',
    title: 'Voice AI tools are gaining momentum',
    description: 'Search volume for voice AI tools increased 340% this month. Consider exploring this niche.',
    impact: 'high',
    effort: 'high',
    timeframe: 'medium'
  }
];

export function AIRecommendations() {
  const [recommendations, setRecommendations] = useState<Recommendation[]>(mockRecommendations);
  const [insights, setInsights] = useState<AIInsight[]>(mockInsights);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dismissedRecommendations, setDismissedRecommendations] = useState<string[]>([]);

  const categories = useMemo(() => {
    const cats = ['all', ...new Set(recommendations.map(r => r.category))];
    return cats;
  }, [recommendations]);

  const filteredRecommendations = useMemo(() => {
    return recommendations
      .filter(r => !dismissedRecommendations.includes(r.id))
      .filter(r => selectedCategory === 'all' || r.category === selectedCategory)
      .sort((a, b) => {
        // Sort by priority and confidence
        const priorityOrder = { high: 3, medium: 2, low: 1 };
        if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
          return priorityOrder[b.priority] - priorityOrder[a.priority];
        }
        return b.confidence - a.confidence;
      });
  }, [recommendations, selectedCategory, dismissedRecommendations]);

  const refreshRecommendations = async () => {
    setIsRefreshing(true);
    // Simulate AI processing
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // In a real app, this would call an AI service
    const newRecommendations = [...mockRecommendations].map(r => ({
      ...r,
      confidence: Math.max(70, Math.min(95, r.confidence + (Math.random() - 0.5) * 10))
    }));
    
    setRecommendations(newRecommendations);
    setIsRefreshing(false);
  };

  const dismissRecommendation = (id: string) => {
    setDismissedRecommendations(prev => [...prev, id]);
  };

  const getPriorityColor = (priority: Recommendation['priority']) => {
    switch (priority) {
      case 'high': return 'text-red-500 bg-red-500/10';
      case 'medium': return 'text-yellow-500 bg-yellow-500/10';
      case 'low': return 'text-green-500 bg-green-500/10';
    }
  };

  const getTypeIcon = (type: Recommendation['type']) => {
    switch (type) {
      case 'tool': return <Zap className="w-4 h-4" />;
      case 'user': return <Users className="w-4 h-4" />;
      case 'post': return <MessageSquare className="w-4 h-4" />;
      case 'trend': return <TrendingUp className="w-4 h-4" />;
      case 'opportunity': return <Target className="w-4 h-4" />;
      case 'hashtag': return <Sparkles className="w-4 h-4" />;
    }
  };

  const getInsightIcon = (type: AIInsight['type']) => {
    switch (type) {
      case 'performance': return <Award className="w-5 h-5 text-green-500" />;
      case 'opportunity': return <Rocket className="w-5 h-5 text-blue-500" />;
      case 'trend': return <TrendingUp className="w-5 h-5 text-purple-500" />;
      case 'optimization': return <Lightbulb className="w-5 h-5 text-yellow-500" />;
    }
  };

  const getImpactColor = (impact: AIInsight['impact']) => {
    switch (impact) {
      case 'high': return 'text-green-600 bg-green-100';
      case 'medium': return 'text-yellow-600 bg-yellow-100';
      case 'low': return 'text-gray-600 bg-gray-100';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">AI Recommendations</h2>
            <p className="text-muted-foreground">Personalized insights to grow your presence</p>
          </div>
        </div>
        
        <Button 
          onClick={refreshRecommendations} 
          disabled={isRefreshing}
          variant="outline"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
          {isRefreshing ? 'Analyzing...' : 'Refresh'}
        </Button>
      </div>

      {/* AI Insights */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-500" />
            AI Insights
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {insights.map((insight) => (
              <motion.div
                key={insight.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 bg-muted/30 rounded-xl border border-border"
              >
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-1">
                    {getInsightIcon(insight.type)}
                  </div>
                  <div className="flex-1">
                    <h4 className="font-semibold mb-1">{insight.title}</h4>
                    <p className="text-sm text-muted-foreground mb-3">{insight.description}</p>
                    
                    <div className="flex items-center gap-2 mb-2">
                      <Badge className={getImpactColor(insight.impact)}>
                        {insight.impact} impact
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {insight.timeframe}
                      </Badge>
                    </div>
                    
                    {insight.metrics && (
                      <div className="mt-3 p-2 bg-background rounded-lg">
                        <div className="flex items-center justify-between text-sm">
                          <span>Projected improvement</span>
                          <span className="font-semibold text-green-600">
                            +{insight.metrics.improvement}%
                          </span>
                        </div>
                        <Progress 
                          value={insight.metrics.improvement} 
                          className="h-2 mt-1" 
                        />
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex items-center gap-3">
        <Filter className="w-4 h-4 text-muted-foreground" />
        <div className="flex gap-2 flex-wrap">
          {categories.map((category) => (
            <Button
              key={category}
              variant={selectedCategory === category ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSelectedCategory(category)}
            >
              {category === 'all' ? 'All' : category}
            </Button>
          ))}
        </div>
      </div>

      {/* Recommendations */}
      <div className="space-y-4">
        <AnimatePresence>
          {filteredRecommendations.map((recommendation, index) => (
            <motion.div
              key={recommendation.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -100 }}
              transition={{ delay: index * 0.1 }}
            >
              <Card className="hover:shadow-lg transition-shadow">
                <CardContent className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-4 flex-1">
                      <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                        {getTypeIcon(recommendation.type)}
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="font-semibold">{recommendation.title}</h3>
                          <Badge className={getPriorityColor(recommendation.priority)}>
                            {recommendation.priority}
                          </Badge>
                          <div className="flex items-center gap-1 text-sm text-muted-foreground">
                            <Brain className="w-3 h-3" />
                            <span>{recommendation.confidence}% confidence</span>
                          </div>
                        </div>
                        
                        <p className="text-muted-foreground mb-2">{recommendation.description}</p>
                        <p className="text-sm text-muted-foreground italic mb-3">
                          💡 {recommendation.reason}
                        </p>
                        
                        {recommendation.metadata && (
                          <div className="flex items-center gap-4 text-sm text-muted-foreground mb-3">
                            {recommendation.metadata.potentialViews && (
                              <div className="flex items-center gap-1">
                                <Eye className="w-3 h-3" />
                                <span>{recommendation.metadata.potentialViews.toLocaleString()} potential views</span>
                              </div>
                            )}
                            {recommendation.metadata.potentialRevenue && (
                              <div className="flex items-center gap-1">
                                <TrendingUp className="w-3 h-3" />
                                <span>${recommendation.metadata.potentialRevenue.toLocaleString()} potential revenue</span>
                              </div>
                            )}
                            {recommendation.metadata.engagementRate && (
                              <div className="flex items-center gap-1">
                                <Heart className="w-3 h-3" />
                                <span>{recommendation.metadata.engagementRate}% engagement rate</span>
                              </div>
                            )}
                          </div>
                        )}
                        
                        <div className="flex items-center gap-3">
                          {recommendation.actionable && (
                            <Button size="sm" className="gap-2">
                              {recommendation.actionText}
                              <ChevronRight className="w-3 h-3" />
                            </Button>
                          )}
                          <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => dismissRecommendation(recommendation.id)}
                          >
                            Dismiss
                          </Button>
                        </div>
                      </div>
                    </div>
                    
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => dismissRecommendation(recommendation.id)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {filteredRecommendations.length === 0 && (
        <div className="text-center py-12">
          <Brain className="w-16 h-16 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-semibold mb-2">No recommendations available</h3>
          <p className="text-muted-foreground mb-4">
            {selectedCategory === 'all' 
              ? "We're analyzing your activity to generate personalized recommendations."
              : `No recommendations found for ${selectedCategory}.`
            }
          </p>
          <Button onClick={refreshRecommendations} disabled={isRefreshing}>
            <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
            Generate Recommendations
          </Button>
        </div>
      )}
    </div>
  );
}