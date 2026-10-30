import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { motion } from 'framer-motion';
import { 
  TrendingUp, 
  Users, 
  Eye, 
  Heart, 
  MessageSquare, 
  Share2, 
  Download,
  Star,
  Calendar,
  BarChart3,
  PieChart,
  Activity,
  Zap,
  Target,
  Award,
  Clock,
  Globe,
  Smartphone,
  Monitor,
  ArrowUp,
  ArrowDown,
  Minus
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';

interface AnalyticsData {
  overview: {
    totalViews: number;
    totalLikes: number;
    totalFollowers: number;
    totalTools: number;
    totalPosts: number;
    totalRevenue: number;
    growthRate: number;
  };
  engagement: {
    likesGrowth: number;
    commentsGrowth: number;
    sharesGrowth: number;
    followersGrowth: number;
  };
  demographics: {
    ageGroups: { label: string; value: number; percentage: number }[];
    locations: { country: string; users: number; percentage: number }[];
    devices: { type: string; users: number; percentage: number }[];
  };
  performance: {
    topTools: { id: string; name: string; views: number; revenue: number; rating: number }[];
    topPosts: { id: string; content: string; likes: number; shares: number; engagement: number }[];
    recentActivity: { type: string; description: string; timestamp: Date; value?: number }[];
  };
  timeSeriesData: {
    views: { date: string; value: number }[];
    engagement: { date: string; likes: number; comments: number; shares: number }[];
    revenue: { date: string; value: number }[];
  };
}

// Mock analytics data
const mockAnalyticsData: AnalyticsData = {
  overview: {
    totalViews: 125420,
    totalLikes: 8934,
    totalFollowers: 2847,
    totalTools: 12,
    totalPosts: 89,
    totalRevenue: 15420.50,
    growthRate: 23.5
  },
  engagement: {
    likesGrowth: 15.2,
    commentsGrowth: 8.7,
    sharesGrowth: 12.4,
    followersGrowth: 18.9
  },
  demographics: {
    ageGroups: [
      { label: '18-24', value: 342, percentage: 28.5 },
      { label: '25-34', value: 456, percentage: 38.0 },
      { label: '35-44', value: 289, percentage: 24.1 },
      { label: '45+', value: 113, percentage: 9.4 }
    ],
    locations: [
      { country: 'United States', users: 1247, percentage: 43.8 },
      { country: 'United Kingdom', users: 398, percentage: 14.0 },
      { country: 'Germany', users: 287, percentage: 10.1 },
      { country: 'Canada', users: 234, percentage: 8.2 },
      { country: 'Others', users: 681, percentage: 23.9 }
    ],
    devices: [
      { type: 'Desktop', users: 1542, percentage: 54.2 },
      { type: 'Mobile', users: 987, percentage: 34.7 },
      { type: 'Tablet', users: 318, percentage: 11.1 }
    ]
  },
  performance: {
    topTools: [
      { id: 't1', name: 'GhostCoder Pro', views: 15420, revenue: 2847.50, rating: 4.8 },
      { id: 't2', name: 'DataMind Analytics', views: 12340, revenue: 1956.00, rating: 4.6 },
      { id: 't3', name: 'VisionCraft AI', views: 9876, revenue: 1234.75, rating: 4.7 },
      { id: 't4', name: 'TextFlow Engine', views: 8765, revenue: 987.25, rating: 4.5 },
      { id: 't5', name: 'AudioWave Pro', views: 7654, revenue: 876.50, rating: 4.4 }
    ],
    topPosts: [
      { id: 'p1', content: 'The future of AI development is here...', likes: 234, shares: 45, engagement: 89.2 },
      { id: 'p2', content: 'Just launched my new AI tool for...', likes: 189, shares: 38, engagement: 76.5 },
      { id: 'p3', content: 'Thoughts on the latest GPT-4 update...', likes: 156, shares: 29, engagement: 68.3 },
      { id: 'p4', content: 'Building AI tools that actually help...', likes: 142, shares: 31, engagement: 65.7 },
      { id: 'p5', content: 'The importance of ethical AI...', likes: 128, shares: 24, engagement: 58.9 }
    ],
    recentActivity: [
      { type: 'tool_view', description: 'GhostCoder Pro received 50 new views', timestamp: new Date(Date.now() - 30 * 60 * 1000), value: 50 },
      { type: 'follower', description: 'Gained 5 new followers', timestamp: new Date(Date.now() - 45 * 60 * 1000), value: 5 },
      { type: 'purchase', description: 'DataMind Analytics was purchased', timestamp: new Date(Date.now() - 60 * 60 * 1000), value: 49.99 },
      { type: 'like', description: 'Your post received 12 new likes', timestamp: new Date(Date.now() - 90 * 60 * 1000), value: 12 },
      { type: 'comment', description: 'New comment on VisionCraft AI', timestamp: new Date(Date.now() - 120 * 60 * 1000) }
    ]
  },
  timeSeriesData: {
    views: [
      { date: '2026-02-04', value: 1240 },
      { date: '2026-02-05', value: 1456 },
      { date: '2026-02-06', value: 1389 },
      { date: '2026-02-07', value: 1678 },
      { date: '2026-02-08', value: 1834 },
      { date: '2026-02-09', value: 1923 },
      { date: '2026-02-10', value: 2156 },
      { date: '2026-02-11', value: 2347 }
    ],
    engagement: [
      { date: '2026-02-04', likes: 89, comments: 23, shares: 12 },
      { date: '2026-02-05', likes: 134, comments: 34, shares: 18 },
      { date: '2026-02-06', likes: 156, comments: 29, shares: 15 },
      { date: '2026-02-07', likes: 189, comments: 45, shares: 23 },
      { date: '2026-02-08', likes: 234, comments: 56, shares: 31 },
      { date: '2026-02-09', likes: 267, comments: 67, shares: 38 },
      { date: '2026-02-10', likes: 298, comments: 78, shares: 42 },
      { date: '2026-02-11', likes: 334, comments: 89, shares: 47 }
    ],
    revenue: [
      { date: '2026-02-04', value: 234.50 },
      { date: '2026-02-05', value: 456.75 },
      { date: '2026-02-06', value: 389.25 },
      { date: '2026-02-07', value: 567.80 },
      { date: '2026-02-08', value: 678.90 },
      { date: '2026-02-09', value: 789.45 },
      { date: '2026-02-10', value: 892.30 },
      { date: '2026-02-11', value: 1023.75 }
    ]
  }
};

export default function UserAnalyticsDashboard() {
  const { t } = useLanguage();
  const [selectedTimeRange, setSelectedTimeRange] = useState<'7d' | '30d' | '90d' | '1y'>('30d');
  const [data] = useState<AnalyticsData>(mockAnalyticsData);

  const formatNumber = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount);
  };

  const getGrowthIcon = (growth: number) => {
    if (growth > 0) return <ArrowUp className="w-4 h-4 text-green-500" />;
    if (growth < 0) return <ArrowDown className="w-4 h-4 text-red-500" />;
    return <Minus className="w-4 h-4 text-muted-foreground" />;
  };

  const getGrowthColor = (growth: number) => {
    if (growth > 0) return 'text-green-500';
    if (growth < 0) return 'text-red-500';
    return 'text-muted-foreground';
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">{t('analytics.title', 'Analytics Dashboard')}</h1>
            <p className="text-muted-foreground mt-1">
              Track your performance and grow your AI tools business
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            <div className="flex bg-muted rounded-lg p-1">
              {(['7d', '30d', '90d', '1y'] as const).map((range) => (
                <Button
                  key={range}
                  variant={selectedTimeRange === range ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setSelectedTimeRange(range)}
                  className="text-xs"
                >
                  {range === '7d' ? '7 days' : range === '30d' ? '30 days' : range === '90d' ? '90 days' : '1 year'}
                </Button>
              ))}
            </div>
            
            <Button variant="outline">
              <Download className="w-4 h-4 mr-2" />
              Export
            </Button>
          </div>
        </div>

        {/* Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('analytics.total_views', 'Total Views')}</p>
                  <p className="text-2xl font-bold">{formatNumber(data.overview.totalViews)}</p>
                  <div className="flex items-center gap-1 mt-1">
                    {getGrowthIcon(data.overview.growthRate)}
                    <span className={`text-sm ${getGrowthColor(data.overview.growthRate)}`}>
                      {Math.abs(data.overview.growthRate)}%
                    </span>
                  </div>
                </div>
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <Eye className="w-6 h-6 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('analytics.total_likes', 'Total Likes')}</p>
                  <p className="text-2xl font-bold">{formatNumber(data.overview.totalLikes)}</p>
                  <div className="flex items-center gap-1 mt-1">
                    {getGrowthIcon(data.engagement.likesGrowth)}
                    <span className={`text-sm ${getGrowthColor(data.engagement.likesGrowth)}`}>
                      {Math.abs(data.engagement.likesGrowth)}%
                    </span>
                  </div>
                </div>
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <Heart className="w-6 h-6 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('analytics.followers', 'Followers')}</p>
                  <p className="text-2xl font-bold">{formatNumber(data.overview.totalFollowers)}</p>
                  <div className="flex items-center gap-1 mt-1">
                    {getGrowthIcon(data.engagement.followersGrowth)}
                    <span className={`text-sm ${getGrowthColor(data.engagement.followersGrowth)}`}>
                      {Math.abs(data.engagement.followersGrowth)}%
                    </span>
                  </div>
                </div>
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <Users className="w-6 h-6 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('analytics.revenue', 'Revenue')}</p>
                  <p className="text-2xl font-bold">{formatCurrency(data.overview.totalRevenue)}</p>
                  <div className="flex items-center gap-1 mt-1">
                    {getGrowthIcon(15.8)}
                    <span className="text-sm text-green-500">15.8%</span>
                  </div>
                </div>
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Content */}
        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="overview">{t('analytics.overview', 'Overview')}</TabsTrigger>
            <TabsTrigger value="performance">{t('analytics.performance', 'Performance')}</TabsTrigger>
            <TabsTrigger value="audience">{t('analytics.audience', 'Audience')}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Views Chart */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5" />
                    Views Over Time
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-64 flex items-end justify-between gap-2">
                    {data.timeSeriesData.views.map((item, index) => (
                      <div key={index} className="flex-1 flex flex-col items-center">
                        <div 
                          className="w-full bg-primary rounded-t-sm transition-all hover:bg-primary/80"
                          style={{ 
                            height: `${(item.value / Math.max(...data.timeSeriesData.views.map(v => v.value))) * 200}px`,
                            minHeight: '4px'
                          }}
                        />
                        <span className="text-xs text-muted-foreground mt-2">
                          {new Date(item.date).getDate()}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Engagement Chart */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="w-5 h-5" />
                    Engagement Metrics
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Heart className="w-4 h-4 text-primary" />
                        <span className="text-sm">{t('analytics.likes', 'Likes')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{formatNumber(data.overview.totalLikes)}</span>
                        <span className="text-xs text-green-500">+{data.engagement.likesGrowth}%</span>
                      </div>
                    </div>
                    <Progress value={75} className="h-2" />

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-primary" />
                        <span className="text-sm">{t('analytics.comments', 'Comments')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">2.4K</span>
                        <span className="text-xs text-green-500">+{data.engagement.commentsGrowth}%</span>
                      </div>
                    </div>
                    <Progress value={60} className="h-2" />

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Share2 className="w-4 h-4 text-primary" />
                        <span className="text-sm">{t('analytics.shares', 'Shares')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">1.8K</span>
                        <span className="text-xs text-green-500">+{data.engagement.sharesGrowth}%</span>
                      </div>
                    </div>
                    <Progress value={45} className="h-2" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Revenue Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Revenue Trends
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-48 flex items-end justify-between gap-2">
                  {data.timeSeriesData.revenue.map((item, index) => (
                    <div key={index} className="flex-1 flex flex-col items-center">
                      <div 
                        className="w-full bg-primary rounded-t-sm transition-all hover:bg-primary/80"
                        style={{ 
                          height: `${(item.value / Math.max(...data.timeSeriesData.revenue.map(v => v.value))) * 160}px`,
                          minHeight: '4px'
                        }}
                      />
                      <span className="text-xs text-muted-foreground mt-2">
                        {new Date(item.date).getDate()}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="performance" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Tools */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Zap className="w-5 h-5" />
                    Top Performing Tools
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {data.performance.topTools.map((tool, index) => (
                      <div key={tool.id} className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                        <div className="flex items-center gap-3">
                          <Badge variant="secondary" className="w-6 h-6 rounded-full p-0 flex items-center justify-center text-xs">
                            {index + 1}
                          </Badge>
                          <div>
                            <p className="font-medium">{tool.name}</p>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                              <Eye className="w-3 h-3" />
                              <span>{formatNumber(tool.views)} views</span>
                              <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                              <span>{tool.rating}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-primary">{formatCurrency(tool.revenue)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Top Posts */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MessageSquare className="w-5 h-5" />
                    Top Performing Posts
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {data.performance.topPosts.map((post, index) => (
                      <div key={post.id} className="p-3 bg-muted/30 rounded-lg">
                        <div className="flex items-start gap-3">
                          <Badge variant="secondary" className="w-6 h-6 rounded-full p-0 flex items-center justify-center text-xs mt-1">
                            {index + 1}
                          </Badge>
                          <div className="flex-1">
                            <p className="text-sm line-clamp-2 mb-2">{post.content}</p>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <div className="flex items-center gap-1">
                                <Heart className="w-3 h-3" />
                                <span>{post.likes}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Share2 className="w-3 h-3" />
                                <span>{post.shares}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Target className="w-3 h-3" />
                                <span>{post.engagement}% engagement</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="audience" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Age Demographics */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="w-5 h-5" />
                    Age Groups
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {data.demographics.ageGroups.map((group) => (
                      <div key={group.label} className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span>{group.label}</span>
                          <span className="font-medium">{group.percentage}%</span>
                        </div>
                        <Progress value={group.percentage} className="h-2" />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Geographic Distribution */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Globe className="w-5 h-5" />
                    Top Locations
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {data.demographics.locations.map((location) => (
                      <div key={location.country} className="flex items-center justify-between">
                        <span className="text-sm">{location.country}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{formatNumber(location.users)}</span>
                          <span className="text-xs text-muted-foreground">({location.percentage}%)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Device Types */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Monitor className="w-5 h-5" />
                    Device Usage
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {data.demographics.devices.map((device) => (
                      <div key={device.type} className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <div className="flex items-center gap-2">
                            {device.type === 'Desktop' && <Monitor className="w-4 h-4" />}
                            {device.type === 'Mobile' && <Smartphone className="w-4 h-4" />}
                            {device.type === 'Tablet' && <Monitor className="w-4 h-4" />}
                            <span>{device.type}</span>
                          </div>
                          <span className="font-medium">{device.percentage}%</span>
                        </div>
                        <Progress value={device.percentage} className="h-2" />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}