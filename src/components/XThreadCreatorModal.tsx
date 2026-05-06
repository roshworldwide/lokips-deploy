import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Globe, Image, Smile, BarChart3, Calendar, MapPin, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { formatCompactNumber, getRelativeTime } from '@/lib/index';
import { demoUsers } from '@/data/index';
import { ReplyPermissionIndicator } from './ReplySettings';
import { cn } from '@/lib/utils';

interface XThreadCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onThreadSubmit: (content: string) => void;
}

export function XThreadCreatorModal({ isOpen, onClose, onThreadSubmit }: XThreadCreatorModalProps) {
  const { user } = useAuth();
  const [threadContent, setThreadContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const characterLimit = 280;
  const remainingChars = characterLimit - threadContent.length;
  const isOverLimit = remainingChars < 0;
  const isNearLimit = remainingChars <= 20 && remainingChars >= 0;

  const handleSubmit = async () => {
    if (!threadContent.trim() || isOverLimit || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await onThreadSubmit(threadContent);
      setThreadContent('');
      onClose();
    } catch (error) {
      console.error('Error submitting thread:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSubmit();
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-16">
        {/* Backdrop */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={onClose}
        />
        
        {/* Modal */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: -20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -20 }}
          className="relative bg-background rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[80vh] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
              <h2 className="text-lg font-semibold">Create Thread</h2>
            </div>
            <Button
              onClick={handleSubmit}
              disabled={!threadContent.trim() || isOverLimit || isSubmitting}
              className="rounded-full px-6 font-semibold"
              size="sm"
            >
              {isSubmitting ? 'Posting...' : 'Post'}
            </Button>
          </div>

          {/* Content */}
          <div className="p-4 max-h-[60vh] overflow-y-auto">
            <div className="flex gap-3">
              {/* User Avatar */}
              <Avatar className="w-12 h-12 flex-shrink-0">
                <AvatarImage src={user?.avatar} />
                <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
              </Avatar>

              {/* Thread Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-semibold">{user?.name}</span>
                  <span className="text-muted-foreground text-sm">@{user?.username}</span>
                </div>

                {/* Thread Textarea */}
                <Textarea
                  placeholder="Start a thread..."
                  value={threadContent}
                  onChange={(e) => setThreadContent(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="min-h-[120px] border-none p-0 resize-none text-lg placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                  autoFocus
                />

                {/* Character Count */}
                <div className="flex items-center justify-between mt-4">
                  <div className="flex items-center gap-4">
                    {/* Action Buttons */}
                    <button className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary">
                      <Image className="w-5 h-5" />
                    </button>
                    <button className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary">
                      <BarChart3 className="w-5 h-5" />
                    </button>
                    <button className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary">
                      <Smile className="w-5 h-5" />
                    </button>
                    <button className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary">
                      <Calendar className="w-5 h-5" />
                    </button>
                    <button className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary">
                      <MapPin className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Character Counter */}
                  <div className="flex items-center gap-3">
                    <ReplyPermissionIndicator permission="everyone" />
                    <div className={cn(
                      "text-sm",
                      isOverLimit ? "text-red-500" : 
                      isNearLimit ? "text-yellow-500" : 
                      "text-muted-foreground"
                    )}>
                      {remainingChars}
                    </div>
                  </div>
                </div>

                {/* Thread Indicator */}
                <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
                  <Plus className="w-4 h-4" />
                  <span>Add another post to this thread</span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}