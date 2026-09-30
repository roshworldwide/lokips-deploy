import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { PushNotifications } from '@/lib/pushNotifications';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Bell, 
  Heart, 
  MessageSquare, 
  UserPlus, 
  Share2, 
  Award, 
  TrendingUp,
  X,
  Check,
  Eye,
  Star,
  Zap
} from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';

export interface Notification {
  id: string;
  type: 'like' | 'comment' | 'follow' | 'share' | 'mention' | 'tool_featured' | 'achievement' | 'system';
  title: string;
  message: string;
  timestamp: Date;
  isRead: boolean;
  actionUrl?: string;
  avatar?: string;
  userName?: string;
  metadata?: {
    postId?: string;
    toolId?: string;
    userId?: string;
    achievementType?: string;
  };
}

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  addNotification: (notification: Omit<Notification, 'id' | 'timestamp' | 'isRead'>) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  removeNotification: (id: string) => void;
  clearAll: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

// Mock notifications for demo
const mockNotifications: Notification[] = [
  {
    id: 'n1',
    type: 'like',
    title: 'New Like',
    message: 'Sarah Chen liked your post about "The Future of AI Development"',
    timestamp: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
    isRead: false,
    actionUrl: '/post/p1',
    avatar: '/api/placeholder/40/40',
    userName: 'Sarah Chen',
    metadata: { postId: 'p1', userId: 'u1' }
  },
  {
    id: 'n2',
    type: 'comment',
    title: 'New Comment',
    message: 'Marcus Thorne commented on your AI tool "GhostCoder Pro"',
    timestamp: new Date(Date.now() - 15 * 60 * 1000), // 15 minutes ago
    isRead: false,
    actionUrl: '/tool/t1',
    avatar: '/api/placeholder/40/40',
    userName: 'Marcus Thorne',
    metadata: { toolId: 't1', userId: 'u2' }
  },
  {
    id: 'n3',
    type: 'follow',
    title: 'New Follower',
    message: 'Alex Rivera started following you',
    timestamp: new Date(Date.now() - 30 * 60 * 1000), // 30 minutes ago
    isRead: false,
    actionUrl: '/profile/alex-rivera',
    avatar: '/api/placeholder/40/40',
    userName: 'Alex Rivera',
    metadata: { userId: 'u3' }
  },
  {
    id: 'n4',
    type: 'tool_featured',
    title: 'Tool Featured',
    message: 'Your AI tool "DataMind Analytics" was featured in trending!',
    timestamp: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago
    isRead: true,
    actionUrl: '/tool/t2',
    metadata: { toolId: 't2' }
  },
  {
    id: 'n5',
    type: 'achievement',
    title: 'Achievement Unlocked',
    message: 'You\'ve reached 1,000 followers! 🎉',
    timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
    isRead: true,
    metadata: { achievementType: 'followers_1k' }
  }
];

export function NotificationProvider({ children }: { children: ReactNode }) {
  // Load notifications from localStorage on mount (per user)
  const [notifications, setNotifications] = useState<Notification[]>(() => {
    try {
      // Get current user ID
      const currentUserJson = localStorage.getItem('lokips_current_user');
      if (!currentUserJson) return mockNotifications;
      
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      
      // Load user-specific notifications
      const stored = localStorage.getItem(`lokips_notifications_${userId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        // Convert timestamp strings back to Date objects
        return parsed.map((n: any) => ({
          ...n,
          timestamp: new Date(n.timestamp)
        }));
      }
    } catch (error) {
      console.error('Error loading notifications:', error);
    }
    return mockNotifications;
  });
  
  const [unreadCount, setUnreadCount] = useState(0);

  // Save notifications to localStorage whenever they change (per user)
  useEffect(() => {
    try {
      // Get current user ID
      const currentUserJson = localStorage.getItem('lokips_current_user');
      if (!currentUserJson) return;
      
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      
      // Save user-specific notifications
      localStorage.setItem(`lokips_notifications_${userId}`, JSON.stringify(notifications));
    } catch (error) {
      console.error('Error saving notifications:', error);
    }
  }, [notifications]);

  // Calculate unread count
  useEffect(() => {
    const count = notifications.filter(n => !n.isRead).length;
    setUnreadCount(count);
  }, [notifications]);

  // Listen for notification events from other components
  useEffect(() => {
    const handleNotificationAdded = (event: CustomEvent) => {
      const notification = event.detail as Notification;
      setNotifications(prev => [notification, ...prev]);
      showToastNotification(notification);
      // Send browser push notification when tab is not focused
      PushNotifications.send(
        notification.title || 'New notification',
        notification.message || '',
        null,
        null
      );
    };
    
    window.addEventListener('notification-added', handleNotificationAdded as EventListener);
    
    return () => {
      window.removeEventListener('notification-added', handleNotificationAdded as EventListener);
    };
  }, []);

  // Simulate real-time notifications (demo purposes - can be removed in production)
  useEffect(() => {
    const interval = setInterval(() => {
      // Randomly add new notifications (demo purposes)
      if (Math.random() < 0.1) { // 10% chance every 30 seconds
        const newNotification = generateRandomNotification();
        addNotification(newNotification);
      }
    }, 30000); // Check every 30 seconds

    return () => clearInterval(interval);
  }, []);

  const addNotification = (notification: Omit<Notification, 'id' | 'timestamp' | 'isRead'>) => {
    const newNotification: Notification = {
      ...notification,
      id: `n-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date(),
      isRead: false
    };

    setNotifications(prev => [newNotification, ...prev]);

    // Show toast notification
    showToastNotification(newNotification);

    // Browser push notification (only when tab is in background)
    PushNotifications.send(
      newNotification.title || 'New notification',
      newNotification.message || '',
      null,
      null
    );
  };

  const markAsRead = (id: string) => {
    setNotifications(prev => 
      prev.map(n => n.id === id ? { ...n, isRead: true } : n)
    );
  };

  const markAllAsRead = () => {
    setNotifications(prev => 
      prev.map(n => ({ ...n, isRead: true }))
    );
  };

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const clearAll = () => {
    setNotifications([]);
  };

  return (
    <NotificationContext.Provider value={{
      notifications,
      unreadCount,
      addNotification,
      markAsRead,
      markAllAsRead,
      removeNotification,
      clearAll
    }}>
      {children}
    </NotificationContext.Provider>
  );
}

// Generate random notification for demo
function generateRandomNotification(): Omit<Notification, 'id' | 'timestamp' | 'isRead'> {
  const types = ['like', 'comment', 'follow', 'share'] as const;
  const type = types[Math.floor(Math.random() * types.length)];
  
  const messages = {
    like: 'Someone liked your post',
    comment: 'Someone replied to your post',
    follow: 'Someone started following you',
    share: 'Someone shared your content'
  };

  return {
    type,
    title: `New ${type.charAt(0).toUpperCase() + type.slice(1)}`,
    message: messages[type],
    actionUrl: '/',
    avatar: '/api/placeholder/40/40',
    userName: 'AI User'
  };
}

// Toast notification component
function showToastNotification(notification: Notification) {
  // This would integrate with a toast library like react-hot-toast
  console.log('New notification:', notification.message);
}

// Notification icon component
export function NotificationIcon({ className }: { className?: string }) {
  const { unreadCount } = useNotifications();
  
  return (
    <div className="relative">
      <Bell className={className} />
      {unreadCount > 0 && (
        <Badge 
          variant="destructive" 
          className="absolute -top-2 -right-2 h-5 w-5 flex items-center justify-center p-0 text-xs"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </Badge>
      )}
    </div>
  );
}

// Notification panel component
export function NotificationPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { notifications, markAsRead, markAllAsRead, removeNotification, clearAll } = useNotifications();

  const getNotificationIcon = (type: Notification['type']) => {
    const iconProps = { className: "w-4 h-4" };
    
    switch (type) {
      case 'like': return <Heart {...iconProps} className="w-4 h-4 text-red-500" />;
      case 'comment': return <ReplyIcon {...iconProps} className="w-4 h-4 text-blue-500" />;
      case 'follow': return <UserPlus {...iconProps} className="w-4 h-4 text-green-500" />;
      case 'share': return <Share2 {...iconProps} className="w-4 h-4 text-purple-500" />;
      case 'mention': return <MessageSquare {...iconProps} className="w-4 h-4 text-orange-500" />;
      case 'tool_featured': return <TrendingUp {...iconProps} className="w-4 h-4 text-yellow-500" />;
      case 'achievement': return <Award {...iconProps} className="w-4 h-4 text-gold-500" />;
      case 'system': return <Zap {...iconProps} className="w-4 h-4 text-primary" />;
      default: return <Bell {...iconProps} />;
    }
  };

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className="absolute top-full right-0 mt-2 w-96 bg-card border border-border rounded-2xl shadow-2xl z-50 max-h-96 overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-lg">Notifications</h3>
            <div className="flex items-center gap-2">
              {notifications.some(n => !n.isRead) && (
                <Button variant="ghost" size="sm" onClick={markAllAsRead}>
                  <Check className="w-4 h-4 mr-1" />
                  Mark all read
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={onClose}>
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Notifications List */}
        <div className="max-h-80 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <Bell className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No notifications yet</p>
              <p className="text-sm">We'll notify you when something happens!</p>
            </div>
          ) : (
            notifications.map((notification) => (
              <motion.div
                key={notification.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className={`p-4 border-b border-border hover:bg-muted/50 cursor-pointer transition-colors ${
                  !notification.isRead ? 'bg-primary/5' : ''
                }`}
                onClick={() => {
                  markAsRead(notification.id);
                  if (notification.actionUrl) {
                    window.location.href = notification.actionUrl;
                  }
                }}
              >
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-1">
                    {notification.avatar ? (
                      <Avatar className="w-8 h-8">
                        <AvatarImage src={notification.avatar} />
                        <AvatarFallback>{notification.userName?.[0]}</AvatarFallback>
                      </Avatar>
                    ) : (
                      <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center">
                        {getNotificationIcon(notification.type)}
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="text-sm font-medium">{notification.title}</p>
                        <p className="text-sm text-muted-foreground mt-1">{notification.message}</p>
                        <p className="text-xs text-muted-foreground mt-2">{formatTime(notification.timestamp)}</p>
                      </div>
                      
                      <div className="flex items-center gap-1 ml-2">
                        {!notification.isRead && (
                          <div className="w-2 h-2 bg-primary rounded-full" />
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeNotification(notification.id);
                          }}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))
          )}
        </div>

        {/* Footer */}
        {notifications.length > 0 && (
          <div className="p-3 border-t border-border">
            <div className="flex justify-between">
              <Button variant="ghost" size="sm" onClick={clearAll}>
                Clear all
              </Button>
              <Button variant="ghost" size="sm">
                View all notifications
              </Button>
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// Helper function to create tool notifications (called from other components)
export function createToolNotification(
  type: 'like' | 'comment',
  toolId: string,
  toolName: string,
  toolOwnerId: string,
  actorId: string,
  actorName: string,
  actorAvatar?: string
) {
  try {
    // Don't notify if the actor is the owner (self-like/comment)
    if (actorId === toolOwnerId) {
      console.log('🔕 Skipping notification: user is the owner');
      return;
    }
    
    // Load existing notifications for the OWNER (not current user)
    const stored = localStorage.getItem(`lokips_notifications_${toolOwnerId}`);
    const notifications: Notification[] = stored ? JSON.parse(stored) : [];
    
    // Create new notification
    const newNotification: Notification = {
      id: `n-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      title: type === 'like' ? 'New Like on Your Tool' : 'New Comment on Your Tool',
      message: type === 'like' 
        ? `${actorName} liked your tool "${toolName}"`
        : `${actorName} commented on your tool "${toolName}"`,
      timestamp: new Date(),
      isRead: false,
      actionUrl: `/tool/${toolId}`,
      avatar: actorAvatar,
      userName: actorName,
      metadata: { toolId, userId: actorId }
    };
    
    // Add to notifications
    notifications.unshift(newNotification);
    
    // Keep only last 50 notifications
    const trimmedNotifications = notifications.slice(0, 50);
    
    // Save back to localStorage for the OWNER
    localStorage.setItem(`lokips_notifications_${toolOwnerId}`, JSON.stringify(trimmedNotifications));
    
    // Dispatch event to update UI (only if current user is the owner)
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (currentUserJson) {
      const currentUser = JSON.parse(currentUserJson);
      if (currentUser.id === toolOwnerId) {
        window.dispatchEvent(new CustomEvent('notification-added', { detail: newNotification }));
      }
    }
    
    console.log(`✅ Created ${type} notification for tool owner:`, toolOwnerId);
  } catch (error) {
    console.error('Error creating tool notification:', error);
  }
}