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
  Link2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { demoUsers } from '@/data/index';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: Post;
}

export function ShareModal({ isOpen, onClose, post }: ShareModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  const author = demoUsers.find(u => u.id === post.userId);
  const postUrl = `${window.location.origin}/post/${post.id}`;
  const defaultShareText = `Check out this post by ${author?.name || 'User'}: ${post.content.substring(0, 100)}${post.content.length > 100 ? '...' : ''}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(postUrl);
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
          title: `Post by ${author?.name || 'User'}`,
          text: shareText || defaultShareText,
          url: postUrl,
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
    const url = encodeURIComponent(postUrl);
    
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
      default:
        return;
    }
    
    window.open(shareUrl, '_blank', 'width=600,height=400');
    console.log(`📤 Shared to ${platform}`);
  };

  const handleSendMessage = () => {
    // TODO: Implement direct message functionality
    console.log('💬 Send via direct message');
    onClose();
  };

  const handleEmailShare = () => {
    const subject = encodeURIComponent(`Check out this post by ${author?.name || 'User'}`);
    const body = encodeURIComponent(`${shareText || defaultShareText}\n\n${postUrl}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    console.log('📧 Share via email');
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/50"
          onClick={onClose}
        />
        
        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-lg mx-4 bg-background rounded-xl shadow-xl border"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b">
            <h2 className="text-lg font-semibold">{t('share.share_post', 'Share post')}</h2>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Content */}
          <div className="p-4 space-y-4">
            {/* Post Preview */}
            <div className="p-3 border rounded-lg bg-muted/30">
              <div className="flex gap-3 mb-2">
                <Avatar className="w-8 h-8">
                  <AvatarImage src={author?.avatar} />
                  <AvatarFallback>{author?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <div>
                  <div className="font-medium text-sm">{author?.name || 'User'}</div>
                  <div className="text-xs text-muted-foreground">@{author?.username || 'user'}</div>
                </div>
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3">
                {post.content}
              </p>
            </div>

            {/* Share Text Input */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Add a message (optional)</label>
              <Textarea
                value={shareText}
                onChange={(e) => setShareText(e.target.value)}
                placeholder={t('share.your_thoughts', 'What do you think about this post?')}
                className="min-h-[80px] resize-none"
                maxLength={280}
              />
              <div className="text-xs text-muted-foreground text-right">
                {shareText.length}/280
              </div>
            </div>

            {/* Share Options */}
            <div className="space-y-3">
              {/* Native Share (Mobile) */}
              {navigator.share && (
                <Button
                  onClick={handleNativeShare}
                  disabled={sharing}
                  className="w-full justify-start gap-3"
                  variant="outline"
                >
                  <Share2 className="w-4 h-4" />
                  {sharing ? 'Sharing...' : 'Share via system'}
                </Button>
              )}

              {/* Copy Link */}
              <Button
                onClick={handleCopyLink}
                className="w-full justify-start gap-3"
                variant="outline"
              >
                <Copy className="w-4 h-4" />
                {copied ? 'Link copied!' : 'Copy link'}
              </Button>

              {/* Social Media Sharing */}
              <div className="grid grid-cols-3 gap-2">
                <Button
                  onClick={() => handleSocialShare('twitter')}
                  variant="outline"
                  className="flex-col gap-2 h-16"
                >
                  <Twitter className="w-5 h-5" />
                  <span className="text-xs">Twitter</span>
                </Button>
                
                <Button
                  onClick={() => handleSocialShare('linkedin')}
                  variant="outline"
                  className="flex-col gap-2 h-16"
                >
                  <Linkedin className="w-5 h-5" />
                  <span className="text-xs">LinkedIn</span>
                </Button>
                
                <Button
                  onClick={() => handleSocialShare('facebook')}
                  variant="outline"
                  className="flex-col gap-2 h-16"
                >
                  <Facebook className="w-5 h-5" />
                  <span className="text-xs">Facebook</span>
                </Button>
              </div>

              {/* Other Options */}
              <div className="grid grid-cols-2 gap-2">
                <Button
                  onClick={handleSendMessage}
                  variant="outline"
                  className="justify-start gap-3"
                >
                  <MessageSquare className="w-4 h-4" />
                  Send message
                </Button>
                
                <Button
                  onClick={handleEmailShare}
                  variant="outline"
                  className="justify-start gap-3"
                >
                  <Mail className="w-4 h-4" />
                  Email
                </Button>
              </div>
            </div>

            {/* Link Preview */}
            <div className="p-3 bg-muted/30 rounded-lg">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Link2 className="w-4 h-4" />
                <span className="truncate">{postUrl}</span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-2 p-4 border-t">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleCopyLink}>
              {copied ? 'Copied!' : 'Copy & Close'}
            </Button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}