import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, Image, Video, Smile, MapPin, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';

interface ThreadPost {
  id: string;
  content: string;
  media?: string | string[] | null;
  images?: string[];
  videos?: string[];
}

interface ThreadCreatorProps {
  initialPost?: Post;
  onThreadCreate: (threadPosts: ThreadPost[]) => void;
  onClose: () => void;
  isOpen: boolean;
}

export function ThreadCreator({ initialPost, onThreadCreate, onClose, isOpen }: ThreadCreatorProps) {
  const { user } = useAuth();
  const [threadPosts, setThreadPosts] = useState<ThreadPost[]>(() => {
    if (initialPost) {
      return [{
        id: initialPost.id,
        content: initialPost.content,
        media: initialPost.media,
        images: (initialPost as any).images,
        videos: (initialPost as any).videos
      }];
    }
    return [{ id: '1', content: '' }];
  });

  const addThreadPost = () => {
    const newPost: ThreadPost = {
      id: (threadPosts.length + 1).toString(),
      content: ''
    };
    setThreadPosts(prev => [...prev, newPost]);
  };

  const removeThreadPost = (id: string) => {
    if (threadPosts.length > 1) {
      setThreadPosts(prev => prev.filter(post => post.id !== id));
    }
  };

  const updateThreadPost = (id: string, content: string) => {
    setThreadPosts(prev => prev.map(post => 
      post.id === id ? { ...post, content } : post
    ));
  };

  const handleSubmit = () => {
    const validPosts = threadPosts.filter(post => post.content.trim());
    if (validPosts.length > 0) {
      onThreadCreate(validPosts);
      onClose();
    }
  };

  const canSubmit = threadPosts.some(post => post.content.trim());

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-background rounded-lg shadow-lg w-full max-w-2xl max-h-[80vh] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">
            {initialPost ? 'Add to thread' : 'Create thread'}
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Thread Posts */}
        <div className="overflow-y-auto max-h-[60vh] p-4 space-y-4">
          {threadPosts.map((post, index) => (
            <motion.div
              key={post.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative"
            >
              <Card className={`${index === 0 && initialPost ? 'bg-muted/30' : ''}`}>
                <CardContent className="p-4">
                  <div className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <Avatar className="w-10 h-10">
                        <AvatarImage src={user?.avatar} />
                        <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
                      </Avatar>
                      {index < threadPosts.length - 1 && (
                        <div className="w-0.5 bg-border flex-1 mt-2 min-h-[20px]" />
                      )}
                    </div>
                    
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-medium text-sm">{user?.name || 'User'}</span>
                        <Badge variant="outline" className="text-xs">
                          {index + 1}/{threadPosts.length}
                        </Badge>
                        {index === 0 && initialPost && (
                          <Badge variant="secondary" className="text-xs">
                            Original
                          </Badge>
                        )}
                      </div>
                      
                      <Textarea
                        value={post.content}
                        onChange={(e) => updateThreadPost(post.id, e.target.value)}
                        placeholder={index === 0 ? "What's happening?" : "Continue your thread..."}
                        className="min-h-[100px] border-none p-0 resize-none focus-visible:ring-0 text-base"
                        disabled={index === 0 && !!initialPost}
                      />
                      
                      {/* Media Preview */}
                      {post.media && (
                        <img 
                          src={Array.isArray(post.media) ? post.media[0] : post.media} 
                          alt="Thread media" 
                          className="mt-3 rounded-lg max-w-full h-auto" 
                        />
                      )}
                      
                      {/* Thread Post Actions */}
                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center gap-2">
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <Image className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <Video className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <Smile className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <MapPin className="w-4 h-4" />
                          </Button>
                        </div>
                        
                        {threadPosts.length > 1 && !(index === 0 && initialPost) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeThreadPost(post.id)}
                            className="text-destructive hover:text-destructive"
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
          
          {/* Add Thread Post Button */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-center"
          >
            <Button
              variant="outline"
              onClick={addThreadPost}
              className="w-full max-w-md border-dashed"
              disabled={threadPosts.length >= 10} // Limit to 10 posts per thread
            >
              <Plus className="w-4 h-4 mr-2" />
              Add another post to thread
            </Button>
          </motion.div>
        </div>

        {/* Footer */}
        <div className="border-t p-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            {threadPosts.filter(p => p.content.trim()).length} of {threadPosts.length} posts ready
          </div>
          
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button 
              onClick={handleSubmit}
              disabled={!canSubmit}
            >
              {initialPost ? 'Add to thread' : 'Post thread'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}