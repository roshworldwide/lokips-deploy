import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Wifi, 
  WifiOff, 
  Activity, 
  Users, 
  Heart, 
  Share2,
  TrendingUp,
  Zap,
  Bell,
  Eye,
  Clock
} from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';

interface RealTimeUpdate {
  id: string;
  type: 'like' | 'comment' | 'share' | 'follow' | 'view' | 'purchase' | 'mention' | 'system';
  title: string;
  message: string;
  timestamp: Date;
  userId?: string;
  userName?: string;
  userAvatar?: string;
  targetId?: string; // post id, tool id, etc.
  targetType?: 'post' | 'tool' | 'user';
  metadata?: {
    count?: number;
    value?: number;
    location?: string;
  };
}

interface ConnectionStatus {
  isConnected: boolean;
  lastUpdate: Date | null;
  reconnectAttempts: number;
  latency: number;
}

interface RealTimeContextType {
  updates: RealTimeUpdate[];
  connectionStatus: ConnectionStatus;
  isLiveMode: boolean;
  setLiveMode: (enabled: boolean) => void;
  clearUpdates: () => void;
  liveStats: {
    activeUsers: number;
    totalViews: number;
    totalEngagement: number;
    recentActivity: RealTimeUpdate[];
  };
}

const RealTimeContext = createContext<RealTimeContextType | undefined>(undefined);

export function useRealTime() {
  const context = useContext(RealTimeContext);
  if (!context) {
    throw new Error('useRealTime must be used within a RealTimeProvider');
  }
  return context;
}

// Mock real-time updates generator
const generateMockUpdate = (): RealTimeUpdate => {
  const types: RealTimeUpdate['type'][] = ['like', 'comment', 'share', 'follow', 'view', 'purchase'];
  const type = types[Math.floor(Math.random() * types.length)];
  
  const users = [
    { name: 'Sarah Chen', avatar: '/api/placeholder/40/40' },
    { name: 'Marcus Thorne', avatar: '/api/placeholder/40/40' },
    { name: 'Alex Rivera', avatar: '/api/placeholder/40/40' },
    { name: 'Emma Watson', avatar: '/api/placeholder/40/40' },
    { name: 'David Kim', avatar: '/api/placeholder/40/40' }
  ];
  
  const user = users[Math.floor(Math.random() * users.length)];
  
  const messages: Record<RealTimeUpdate['type'], string> = {
    like: `${user.name} liked your post`,
    comment: `${user.name} commented on your tool`,
    share: `${user.name} shared your content`,
    follow: `${user.name} started following you`,
    view: `Your tool received a new view`,
    purchase: `Someone purchased your AI tool`,
    mention: `${user.name} mentioned you in a post`,
    system: `System notification`
  };

  return {
    id: `update-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    type,
    title: `New ${type.charAt(0).toUpperCase() + type.slice(1)}`,
    message: messages[type],
    timestamp: new Date(),
    userName: user.name,
    userAvatar: user.avatar,
    targetId: `target-${Math.random().toString(36).substr(2, 9)}`,
    targetType: Math.random() > 0.5 ? 'post' : 'tool',
    metadata: {
      count: Math.floor(Math.random() * 50) + 1,
      value: type === 'purchase' ? Math.floor(Math.random() * 100) + 10 : undefined
    }
  };
};

export function RealTimeProvider({ children }: { children: ReactNode }) {
  const [updates, setUpdates] = useState<RealTimeUpdate[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({
    isConnected: true,
    lastUpdate: new Date(),
    reconnectAttempts: 0,
    latency: 45
  });
  const [isLiveMode, setLiveMode] = useState(true);
  const [liveStats, setLiveStats] = useState({
    activeUsers: 1247,
    totalViews: 15420,
    totalEngagement: 8934,
    recentActivity: [] as RealTimeUpdate[]
  });

  // Simulate real-time connection
  useEffect(() => {
    if (!isLiveMode) return;

    const interval = setInterval(() => {
      // Simulate connection status
      const isConnected = Math.random() > 0.05; // 95% uptime
      
      setConnectionStatus(prev => ({
        ...prev,
        isConnected,
        lastUpdate: isConnected ? new Date() : prev.lastUpdate,
        latency: Math.floor(Math.random() * 100) + 20,
        reconnectAttempts: isConnected ? 0 : prev.reconnectAttempts + 1
      }));

      if (isConnected && Math.random() < 0.3) { // 30% chance of new update
        const newUpdate = generateMockUpdate();
        setUpdates(prev => [newUpdate, ...prev.slice(0, 49)]); // Keep last 50 updates
        
        // Update live stats
        setLiveStats(prev => ({
          activeUsers: prev.activeUsers + Math.floor(Math.random() * 10) - 5,
          totalViews: prev.totalViews + Math.floor(Math.random() * 20) + 1,
          totalEngagement: prev.totalEngagement + Math.floor(Math.random() * 5) + 1,
          recentActivity: [newUpdate, ...prev.recentActivity.slice(0, 9)]
        }));
      }
    }, 3000); // Check every 3 seconds

    return () => clearInterval(interval);
  }, [isLiveMode]);

  // Simulate periodic stats updates
  useEffect(() => {
    if (!isLiveMode) return;

    const statsInterval = setInterval(() => {
      setLiveStats(prev => ({
        ...prev,
        activeUsers: Math.max(800, prev.activeUsers + Math.floor(Math.random() * 20) - 10),
        totalViews: prev.totalViews + Math.floor(Math.random() * 50) + 10,
        totalEngagement: prev.totalEngagement + Math.floor(Math.random() * 10) + 2
      }));
    }, 10000); // Update every 10 seconds

    return () => clearInterval(statsInterval);
  }, [isLiveMode]);

  const clearUpdates = () => {
    setUpdates([]);
  };

  return (
    <RealTimeContext.Provider value={{
      updates,
      connectionStatus,
      isLiveMode,
      setLiveMode,
      clearUpdates,
      liveStats
    }}>
      {children}
    </RealTimeContext.Provider>
  );
}

// Connection status indicator
export function ConnectionStatusIndicator() {
  const { connectionStatus, isLiveMode } = useRealTime();

  if (!isLiveMode) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className={`flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium ${
          connectionStatus.isConnected 
            ? 'bg-green-500/10 text-green-600 border border-green-500/20' 
            : 'bg-red-500/10 text-red-600 border border-red-500/20'
        }`}
      >
        {connectionStatus.isConnected ? (
          <Wifi className="w-4 h-4" />
        ) : (
          <WifiOff className="w-4 h-4" />
        )}
        <span>
          {connectionStatus.isConnected ? 'Live' : 'Reconnecting...'}
        </span>
        {connectionStatus.isConnected && (
          <Badge variant="secondary" className="text-xs">
            {connectionStatus.latency}ms
          </Badge>
        )}
      </motion.div>
    </div>
  );
}

// Live activity feed
export function LiveActivityFeed({ maxItems = 10 }: { maxItems?: number }) {
  const { updates, isLiveMode, setLiveMode } = useRealTime();

  const getUpdateIcon = (type: RealTimeUpdate['type']) => {
    switch (type) {
      case 'like': return <Heart className="w-4 h-4 text-red-500" />;
      case 'comment': return <ReplyIcon className="w-4 h-4 text-blue-500" />;
      case 'share': return <Share2 className="w-4 h-4 text-green-500" />;
      case 'follow': return <Users className="w-4 h-4 text-purple-500" />;
      case 'view': return <Eye className="w-4 h-4 text-orange-500" />;
      case 'purchase': return <Zap className="w-4 h-4 text-yellow-500" />;
      default: return <Bell className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const formatTimeAgo = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const seconds = Math.floor(diff / 1000);
    
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  };

  if (!isLiveMode) {
    return (
      <Card className="p-6 text-center">
        <Activity className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
        <h3 className="font-semibold mb-2">Live Mode Disabled</h3>
        <p className="text-muted-foreground text-sm mb-4">
          Enable live mode to see real-time activity updates
        </p>
        <Button onClick={() => setLiveMode(true)} size="sm">
          Enable Live Mode
        </Button>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary" />
            Live Activity
          </h3>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <span className="text-xs text-muted-foreground">Live</span>
          </div>
        </div>
      </div>
      
      <div className="max-h-96 overflow-y-auto">
        <AnimatePresence>
          {updates.slice(0, maxItems).map((update) => (
            <motion.div
              key={update.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="p-4 border-b border-border hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0 mt-1">
                  {update.userAvatar ? (
                    <Avatar className="w-8 h-8">
                      <AvatarImage src={update.userAvatar} />
                      <AvatarFallback>{update.userName?.[0]}</AvatarFallback>
                    </Avatar>
                  ) : (
                    <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center">
                      {getUpdateIcon(update.type)}
                    </div>
                  )}
                </div>
                
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{update.message}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">
                      {formatTimeAgo(update.timestamp)}
                    </span>
                    {update.metadata?.count && (
                      <Badge variant="secondary" className="text-xs">
                        +{update.metadata.count}
                      </Badge>
                    )}
                    {update.metadata?.value && (
                      <Badge variant="secondary" className="text-xs">
                        ${update.metadata.value}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        
        {updates.length === 0 && (
          <div className="p-8 text-center">
            <Clock className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
            <p className="text-sm text-muted-foreground">
              Waiting for live updates...
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// Live stats dashboard
export function LiveStats() {
  const { liveStats, isLiveMode } = useRealTime();

  const stats = [
    {
      label: 'Active Users',
      value: liveStats.activeUsers.toLocaleString(),
      icon: <Users className="w-4 h-4 text-blue-500" />,
      change: '+12'
    },
    {
      label: 'Total Views',
      value: liveStats.totalViews.toLocaleString(),
      icon: <Eye className="w-4 h-4 text-green-500" />,
      change: '+234'
    },
    {
      label: 'Engagement',
      value: liveStats.totalEngagement.toLocaleString(),
      icon: <Heart className="w-4 h-4 text-red-500" />,
      change: '+45'
    },
    {
      label: 'Trending',
      value: '↗ 23%',
      icon: <TrendingUp className="w-4 h-4 text-purple-500" />,
      change: '+5.2%'
    }
  ];

  if (!isLiveMode) return null;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, index) => (
        <motion.div
          key={stat.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.1 }}
        >
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <p className="text-xl font-bold">{stat.value}</p>
                <p className="text-xs text-green-600">
                  {stat.change} today
                </p>
              </div>
              <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                {stat.icon}
              </div>
            </div>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

// Real-time toggle control
export function RealTimeToggle() {
  const { isLiveMode, setLiveMode } = useRealTime();

  return (
    <div className="flex items-center gap-2">
      <Button
        variant={isLiveMode ? 'default' : 'outline'}
        size="sm"
        onClick={() => setLiveMode(!isLiveMode)}
        className="gap-2"
      >
        {isLiveMode ? (
          <>
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            Live Mode On
          </>
        ) : (
          <>
            <div className="w-2 h-2 bg-gray-400 rounded-full" />
            Live Mode Off
          </>
        )}
      </Button>
    </div>
  );
}