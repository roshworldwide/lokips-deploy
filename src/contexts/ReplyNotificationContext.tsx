import React, { createContext, useContext, useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';

export interface ReplyNotification {
  id: string;
  type: 'reply' | 'mention' | 'like_reply' | 'repost_reply';
  fromUserId: string;
  fromUserName: string;
  fromUserAvatar: string;
  postId: string;
  replyId?: string;
  content: string;
  timestamp: string;
  isRead: boolean;
}

interface ReplyNotificationContextType {
  notifications: ReplyNotification[];
  unreadCount: number;
  addNotification: (notification: Omit<ReplyNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  markAsRead: (notificationId: string) => void;
  markAllAsRead: () => void;
  clearNotification: (notificationId: string) => void;
  clearAllNotifications: () => void;
}

const ReplyNotificationContext = createContext<ReplyNotificationContextType | undefined>(undefined);

export function ReplyNotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<ReplyNotification[]>([]);

  // Add a new notification
  const addNotification = useCallback((
    notificationData: Omit<ReplyNotification, 'id' | 'timestamp' | 'isRead'>
  ) => {
    if (!user) return;

    const notification: ReplyNotification = {
      ...notificationData,
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date().toISOString(),
      isRead: false
    };

    setNotifications(prev => [notification, ...prev]);
    
    console.log('🔔 Reply notification added:', notification.type, 'from', notification.fromUserName);
  }, [user]);

  // Mark notification as read
  const markAsRead = useCallback((notificationId: string) => {
    setNotifications(prev => 
      prev.map(notif => 
        notif.id === notificationId 
          ? { ...notif, isRead: true }
          : notif
      )
    );
  }, []);

  // Mark all notifications as read
  const markAllAsRead = useCallback(() => {
    setNotifications(prev => 
      prev.map(notif => ({ ...notif, isRead: true }))
    );
  }, []);

  // Clear a specific notification
  const clearNotification = useCallback((notificationId: string) => {
    setNotifications(prev => 
      prev.filter(notif => notif.id !== notificationId)
    );
  }, []);

  // Clear all notifications
  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  // Calculate unread count
  const unreadCount = notifications.filter(notif => !notif.isRead).length;

  const value: ReplyNotificationContextType = {
    notifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllAsRead,
    clearNotification,
    clearAllNotifications
  };

  return (
    <ReplyNotificationContext.Provider value={value}>
      {children}
    </ReplyNotificationContext.Provider>
  );
}

export function useReplyNotifications(): ReplyNotificationContextType {
  const context = useContext(ReplyNotificationContext);
  if (context === undefined) {
    throw new Error('useReplyNotifications must be used within a ReplyNotificationProvider');
  }
  return context;
}