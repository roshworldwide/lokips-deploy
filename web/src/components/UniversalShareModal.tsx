import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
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
import { SendPostDialog } from './SendPostDialog';

interface UniversalShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: Post | AITool | any;
  itemType: 'post' | 'tool' | 'reply' | 'comment';
  title?: string;
}

export function UniversalShareModal(props: UniversalShareModalProps) {
  // Posts share through the inbox-aware Send dialog (share spec v2); tools,
  // replies and comments keep the generic sheet below.
  if (props.itemType === 'post') {
    const { item } = props;
    return (
      <SendPostDialog
        open={props.isOpen}
        onClose={props.onClose}
        post={{
          id: item.id,
          media: item.media,
          mediaType: item.mediaType,
          authorHandle: item.authorHandle,
          authorAvatar: item.authorAvatar,
        }}
      />
    );
  }
  return <GenericShareModal {...props} />;
}

function GenericShareModal({ isOpen, onClose, item, itemType, title }: UniversalShareModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  // Get author/creator info based on item type
  const getAuthorInfo = () => {
    if (itemType === 'tool') {
      return demoUsers.find(u => u.id === item.creatorId) || { name: 'Creator', username: 'creator' };
    } else {
      // Try to find user in demoUsers first
      const demoUser = demoUsers.find(u => u.id === item.userId);
      if (demoUser) return demoUser;
      
      // Check localStorage users
      const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
      const localUser = allUsers.find((u: any) => u.id === item.userId);
      if (localUser) return localUser;
      
      // Use embedded author data from post
      if (item.authorName || item.authorHandle) {
        return {
          name: item.authorName || 'User',
          username: item.authorHandle || 'user',
          avatar: item.authorAvatar || null
        };
      }
      
      // Final fallback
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
        // Instagram doesn't support direct URL sharing, so copy to clipboard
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
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/50"
          onClick={onClose}
        />
        
        {/* Modal - Mobile-first design */}
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 100 }}
          className="relative w-full max-w-lg mx-4 mb-4 sm:mb-0 bg-background rounded-t-2xl sm:rounded-2xl shadow-xl border"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b">
            <h2 className="text-lg font-semibold">{t('share.share', 'Share')}</h2>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Content */}
          <div className="p-4 space-y-4">
            {/* Item Preview */}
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

            {/* Quick Actions Grid - X.com Style */}
            <div className="grid grid-cols-4 gap-3">
              {/* Copy Link */}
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

              {/* Send Message */}
              <Button
                onClick={handleSendMessage}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Send className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">{t('share.send', 'Send')}</span>
              </Button>

              {/* Bookmark */}
              <Button
                onClick={handleSaveToBookmarks}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Bookmark className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">{t('common.save', 'Save')}</span>
              </Button>

              {/* Download */}
              <Button
                onClick={handleDownload}
                variant="outline"
                className="flex-col gap-2 h-20 p-2"
              >
                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                  <Download className="w-4 h-4 text-primary" />
                </div>
                <span className="text-xs">{t('share.download', 'Download')}</span>
              </Button>
            </div>

            {/* Social Media Grid */}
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

            {/* Email Option */}
            <Button
              onClick={handleEmailShare}
              variant="outline"
              className="w-full justify-start gap-3 h-12"
            >
              <div className="w-8 h-8 bg-gray-500/10 rounded-full flex items-center justify-center">
                <Mail className="w-4 h-4 text-gray-600" />
              </div>
              <span>{t('share.via_email', 'Share via Email')}</span>
            </Button>

            {/* Native Share (Mobile) */}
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

            {/* Link Preview */}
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