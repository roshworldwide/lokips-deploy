import React, { useState, useEffect } from 'react';
import { Bookmark, Send } from 'lucide-react';
import { PostCard, AIToolCard } from '@/components/Cards';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { useNavigate } from 'react-router-dom';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';


export default function Saved() {
  const navigate = useNavigate();
  const { getAllSavedItems, getSavedCount } = useUserInteractions();
  const [savedItems, setSavedItems] = useState<any[]>([]);
  const [savedCount, setSavedCount] = useState(0);

  // Load all saved items including innovation ideas
  const loadAllSavedItems = () => {
    const regularSavedItems = getAllSavedItems();
    
    // Load saved innovation ideas
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const savedIdeaIds = JSON.parse(localStorage.getItem(`lokips_saved_ideas_${currentUser.id}`) || '[]');
    const allIdeas = JSON.parse(localStorage.getItem('lokips_innovation_ideas') || '[]');
    const savedIdeas = allIdeas
      .filter((idea: any) => savedIdeaIds.includes(idea.id))
      .map((idea: any) => ({ ...idea, itemType: 'innovation' }));
    
    const allSaved = [...regularSavedItems, ...savedIdeas];
    setSavedItems(allSaved);
    setSavedCount(allSaved.length);
  };

  // Listen for real-time updates
  useEffect(() => {
    const handleInteractionsChange = () => {
      console.log('🔄 Saved page: Updating saved items due to interaction change');
      loadAllSavedItems();
    };

    const handlePostsChange = () => {
      console.log('🔄 Saved page: Updating saved items due to posts change (likes/reposts)');
      loadAllSavedItems();
    };

    // Listen for custom events
    window.addEventListener('userInteractionsChanged', handleInteractionsChange);
    window.addEventListener('lokips-posts-changed', handlePostsChange);

    // Also update on component mount
    loadAllSavedItems();

    return () => {
      window.removeEventListener('userInteractionsChanged', handleInteractionsChange);
      window.removeEventListener('lokips-posts-changed', handlePostsChange);
    };
  }, []);

  // Force re-render when component becomes visible (for navigation)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        console.log('🔄 Saved page: Refreshing on visibility change');
        loadAllSavedItems();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="p-4">
          <h1 className="text-2xl font-bold">Saved ({savedCount})</h1>
          <p className="text-muted-foreground">Posts, tools, and comments you've saved for later</p>
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        {savedItems.length > 0 ? (
          <div className="space-y-4">
            {savedItems.map((item) => {
              if (item.itemType === 'post' || item.itemType === 'reply') {
                return <PostCard key={item.id} post={item} />;
              } else if (item.itemType === 'innovation') {
                // Render innovation idea card
                return (
                  <div key={item.id} className="border-b border-border bg-background hover:bg-accent/5 transition-colors">
                    <div className="p-4">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <button onClick={() => navigate(`/profile/${item.userHandle}`)} className="hover:opacity-80 transition-opacity">
                            <Avatar className="w-12 h-12">
                              <AvatarImage src={item.userAvatar || undefined} />
                              <AvatarFallback>{item.userName[0]}</AvatarFallback>
                            </Avatar>
                          </button>
                          <div>
                            <button onClick={() => navigate(`/profile/${item.userHandle}`)} className="font-semibold hover:text-primary transition-colors">
                              {item.userName}
                            </button>
                            <p className="text-sm text-muted-foreground">@{item.userHandle}</p>
                          </div>
                        </div>
                      </div>
                      <div className="mb-3 ml-[60px]">
                        <p className="text-lg leading-relaxed whitespace-pre-wrap">{item.content}</p>
                      </div>
                    </div>
                  </div>
                );
              } else {
                return (
                  <div key={item.id} className="grid grid-cols-1 gap-4">
                    <AIToolCard tool={item} />
                  </div>
                );
              }
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Bookmark className="w-16 h-16 text-muted-foreground/30 mb-4" />
            <h2 className="text-xl font-semibold mb-2">No saved items yet</h2>
            <p className="text-muted-foreground max-w-md">
              When you save posts, tools, or comments, they'll appear here. Save items by clicking the bookmark icon.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}