import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Copy, 
  MessageSquare, 
  Mail, 
  Share2,
  ExternalLink,
  Facebook,
  Twitter,
  Linkedin,
  Link2,
  Instagram,
  Send,
  Bookmark,
  Download
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { Post, AITool } from '@/lib/index';
import { demoUsers } from '@/data/index';

interface UniversalShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: Post | AITool | any;
  itemType: 'post' | 'tool' | 'reply' | 'comment';
  title?: string;
}

export function UniversalShareModal({ isOpen, onClose, item, itemType, title }: UniversalShareModalProps) {
  const { user } = useAuth();
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  const getAuthorInfo = () => {
    if (itemType === 'tool') {
      return demoUsers.find(u => u.id === item.creatorId) || { name: 'Creator', username: 'creator' };
    } else {
      const demoUser = demoUsers.find(u => u.id === item.userId);
      if (demoUser) return demoUser;
      
      const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
      const localUser = allUsers.find((u: any) => u.id === item.userId);
      if (localUser) return localUser;
      
      if (item.authorName || item.authorHandle) {
        return {
          name: item.authorName || 'User',
          username: item.authorHandle || 'user',
          avatar: item.authorAvatar || null
        };
      }
      
      return { name: 'User', username: 'user' };
    }
  };

  const author = getAuthorInfo();
  const itemUrl = `${window.location.origin}/${itemType}/${item.id}`;
  
  const getDefaultShareText = () => {
    switch (itemType) {
      case 'tool':
        return `Check out this AI tool: ${item.name} by ${author.name}. ${item.description?.substring(0, 100)}${item.description?.length > 100 ? '...' : ''}`;
      case 'post':
        return `Check out this post by ${author.name}: ${item.content?.substring(0, 100)}${item.content?.length > 100 ? '...' : ''}`;
      case 'reply':
      case 'comment':
        return `Check out this ${itemType} by ${author.name}: ${item.content?.substring(0, 100)}${item.content?.length > 100 ? '...' : ''}`;
      default:
        return `Check out this content by ${author.name}`;
    }
  };

  const defaultShareText = getDefaultShareText();

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(itemUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      console.log('📋 Link copied to clipboard');
    } catch (error) {
      console.error('Failed to copy link:', error);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        setSharing(true);
        await navigator.share({
          title: title || `${itemType} by ${author.name}`,
          text: shareText || defaultShareText,
          url: itemUrl,
        });
        console.log('📤 Shared successfully');
        onClose();
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Share failed:', error);
        }
      } finally {
        setSharing(false);
      }
    }
  };

  const handleSocialShare = (platform: string) => {
    const text = encodeURIComponent(shareText || defaultShareText);
    const url = encodeURIComponent(itemUrl);
    
    let shareUrl = '';
    
    switch (platform) {
      case 'twitter':
        shareUrl = `https://twitter.com/intent/tweet?text=${text}&url=${url}`;
        break;
      case 'linkedin':
        shareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
        break;
      case 'facebook':
        shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${url}`;
        break;
      case 'instagram':
        handleCopyLink();
        return;
      default:
        return;
    }
    
    window.open(shareUrl, '_blank', 'width=600,height=400');
    console.log(`📤 Shared to ${platform}`);
  };

  const handleSendMessage = () => {
    console.log('💬 Send via direct message');
    onClose();
  };

  const handleEmailShare = () => {
    const subject = encodeURIComponent(`Check out this ${itemType} by ${author.name}`);
    const body = encodeURIComponent(`${shareText || defaultShareText}\n\n${itemUrl}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    console.log('📧 Share via email');
  };

  const handleSaveToBookmarks = () => {
    console.log('🔖 Save to bookmarks');
    onClose();
  };

  const handleDownload = () => {
    console.log('💾 Download content');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/50"
          onClick={onClose}
        />
        
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 100 }}
          className="relative w-full max-w-lg mx-4 mb-4 sm:mb-0 bg-background rounded-t-2xl sm:rounded-2xl shadow-xl border"
        >
          <div className="flex items-center justify-between p-4 border-b">
            <h2 className="text-lg font-semibold">Share</h2>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="p-4 space-y-4">
            <div className="p-3 border rounded-lg bg-muted/30">
              <div className="flex gap-3 mb-2">
                <Avatar className="w-8 h-8">
                  <AvatarImage src={(author as any)?.avatar} />
                  <AvatarFallback>{author?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <div>
                  <div className="font-medium text-sm">{author?.name || 'User'}</div>
                  <div className="text-xs text-muted-foreground">@{author?.username || 'user'}</div>
                </div>
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3">
                {itemType === 'tool' ? item.name : item.content}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <Button
                onClick={handleCopyLink}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Copy className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">{copied ? 'Copied!' : 'Copy'}</span>
              </Button>

              <Button
                onClick={handleSendMessage}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Send className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">Send</span>
              </Button>

              <Button
                onClick={handleSaveToBookmarks}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Bookmark className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">Save</span>
              </Button>

              <Button
                onClick={handleDownload}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Download className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">Download</span>
              </Button>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <Button
                onClick={() => handleSocialShare('twitter')}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-blue-500/10 rounded-full flex items-center justify-center">
                  <Twitter className="w-4 h-4 text-blue-500" />
                </div>
                <span className="text-xs">Twitter</span>
              </Button>
              
              <Button
                onClick={() => handleSocialShare('facebook')}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-blue-600/10 rounded-full flex items-center justify-center">
                  <Facebook className="w-4 h-4 text-blue-600" />
                </div>
                <span className="text-xs">Facebook</span>
              </Button>
              
              <Button
                onClick={() => handleSocialShare('linkedin')}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-blue-700/10 rounded-full flex items-center justify-center">
                  <Linkedin className="w-4 h-4 text-blue-700" />
                </div>
                <span className="text-xs">LinkedIn</span>
              </Button>

              <Button
                onClick={() => handleSocialShare('instagram')}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-pink-500/10 rounded-full flex items-center justify-center">
                  <Instagram className="w-4 h-4 text-pink-500" />
                </div>
                <span className="text-xs">Instagram</span>
              </Button>
            </div>

            <Button
              onClick={handleEmailShare}
              variant="outline"
              className="w-full justify-start gap-3 h-12"
            >
              <div className="w-8 h-8 bg-gray-500/10 rounded-full flex items-center justify-center">
                <Mail className="w-4 h-4 text-gray-600" />
              </div>
              <span>Share via Email</span>
            </Button>

            {navigator.share && (
              <Button
                onClick={handleNativeShare}
                disabled={sharing}
                className="w-full justify-start gap-3 h-12"
                variant="outline"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Share2 className="w-4 h-4 text-primary" />
                </div>
                <span>{sharing ? 'Sharing...' : 'More options'}</span>
              </Button>
            )}

            <div className="p-3 bg-muted/30 rounded-lg">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Link2 className="w-4 h-4" />
                <span className="truncate">{itemUrl}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}