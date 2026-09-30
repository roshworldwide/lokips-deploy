import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Send, Bookmark, Smile } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { motion, AnimatePresence } from 'framer-motion';
import EmojiPicker from 'emoji-picker-react';
import { fetchIdeas, createIdea, toggleSaveIdea, type ApiIdea } from '@/lib/api/innovation';
interface InnovationIdea {
  id: string;
  userId: string;
  userName: string;
  userHandle: string;
  userAvatar: string | null;
  content: string;
  timestamp: string;
  savedBy: string[];
}
// Adapt the backend idea shape to the UI shape (preserves all rendering).
function adaptIdea(i: ApiIdea): InnovationIdea {
  return {
    id: i.id,
    userId: i.author?.id ?? '',
    userName: i.author?.name ?? 'Unknown',
    userHandle: i.author?.username ?? 'unknown',
    userAvatar: i.author?.avatar ?? null,
    content: i.title,
    timestamp: new Date(i.createdAt).toISOString(),
    savedBy: [],
  };
}
export default function Innovation() {
  const {
    user
  } = useAuth();
  const navigate = useNavigate();
  const [ideas, setIdeas] = useState<InnovationIdea[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [ideaContent, setIdeaContent] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [savedIdeas, setSavedIdeas] = useState<string[]>([]);

  // Load ideas from the backend.
  useEffect(() => {
    fetchIdeas()
      .then((list) => {
        setIdeas(list.map(adaptIdea));
        setSavedIdeas(list.filter((i) => i.isSaved).map((i) => i.id));
      })
      .catch(() => {});
  }, []);
  const handlePostIdea = async () => {
    if (!ideaContent.trim()) return;
    if (!user) {
      alert('Please log in to post an idea');
      return;
    }
    try {
      const created = await createIdea({ title: ideaContent.trim() });
      setIdeas([adaptIdea(created), ...ideas]);
      setIdeaContent('');
      setShowCreateModal(false);
    } catch {
      alert('Could not post your idea. Please try again.');
    }
  };
  const handleSaveIdea = async (ideaId: string) => {
    if (!user) return;
    // optimistic toggle, reconciled with the server response
    const wasSaved = savedIdeas.includes(ideaId);
    setSavedIdeas((prev) => (wasSaved ? prev.filter((id) => id !== ideaId) : [...prev, ideaId]));
    try {
      const r = await toggleSaveIdea(ideaId);
      setSavedIdeas((prev) => (r.isSaved ? [...new Set([...prev, ideaId])] : prev.filter((id) => id !== ideaId)));
    } catch {
      setSavedIdeas((prev) => (wasSaved ? [...new Set([...prev, ideaId])] : prev.filter((id) => id !== ideaId)));
    }
  };
  const handleSendMessage = (ideaUserId: string, ideaUserName: string, ideaUserHandle: string, ideaUserAvatar: string | null) => {
    if (!user) {
      alert('Please log in to send messages');
      return;
    }

    // Create conversation
    const convos = JSON.parse(localStorage.getItem('lokips_conversations') || '[]');
    let existing = convos.find((c: any) => c.participants.includes(user.id) && c.participants.includes(ideaUserId));
    if (!existing) {
      existing = {
        id: 'conv-' + Date.now(),
        participants: [user.id, ideaUserId],
        participantNames: {
          [user.id]: user.name,
          [ideaUserId]: ideaUserName
        },
        participantHandles: {
          [user.id]: user.username,
          [ideaUserId]: ideaUserHandle
        },
        participantAvatars: {
          [user.id]: user.avatar,
          [ideaUserId]: ideaUserAvatar
        },
        lastMessage: '',
        lastMessageTime: Date.now(),
        unreadCount: 0
      };
      convos.push(existing);
      localStorage.setItem('lokips_conversations', JSON.stringify(convos));
    }
    localStorage.setItem('lokips_open_conversation', existing.id);
    navigate('/messages');
  };
  const getTimeAgo = (timestamp: string) => {
    const now = new Date().getTime();
    const posted = new Date(timestamp).getTime();
    const diff = now - posted;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m`;
    if (hours < 24) return `${hours}h`;
    return `${days}d`;
  };
  const onEmojiClick = (emojiObject: any) => {
    setIdeaContent(prev => prev + emojiObject.emoji);
    setShowEmojiPicker(false);
  };
  return <div className="min-h-screen bg-background">
      {/* Header with curved text */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="relative py-8 px-4">
          {/* Curved "INNOVATION" text */}
          <svg viewBox="0 0 500 120" className="w-full max-w-md mx-auto rounded-none">
            <defs>
              <path id="curve" d="M 50,100 Q 250,20 450,100" fill="transparent" />
            </defs>
            <text className="fill-foreground text-4xl font-bold tracking-wider">
              <textPath href="#curve" startOffset="50%" textAnchor="middle">
                INNOVATION
              </textPath>
            </text>
          </svg>
          
          {/* "Can We?" centered text */}
          <div className="text-center mt-2">
            <h2 className="text-2xl font-semibold text-muted-foreground">Can We?</h2>
          </div>
        </div>
      </div>

      {/* Ideas Feed */}
      <div className="px-4 py-6 space-y-4 pb-24">
        {ideas.length === 0 ? <div className="text-center py-20">
            <div className="text-6xl mb-4">💡</div>
            <h3 className="text-xl font-semibold mb-2">No ideas yet</h3>
            <p className="text-muted-foreground">Be the first to share your IDEA !</p>
          </div> : ideas.map(idea => <motion.div key={idea.id} initial={{
        opacity: 0,
        y: 20
      }} animate={{
        opacity: 1,
        y: 0
      }} className="border-b border-border bg-background hover:bg-accent/5 transition-colors">
              <div className="p-4">
                {/* User Info */}
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <button onClick={() => navigate(`/profile/${idea.userHandle}`)} className="hover:opacity-80 transition-opacity">
                      <Avatar className="w-12 h-12">
                        <AvatarImage src={idea.userAvatar || undefined} />
                        <AvatarFallback>{idea.userName[0]}</AvatarFallback>
                      </Avatar>
                    </button>
                    <div>
                      <button onClick={() => navigate(`/profile/${idea.userHandle}`)} className="font-semibold hover:text-primary transition-colors">
                        {idea.userName}
                      </button>
                      <p className="text-sm text-muted-foreground">@{idea.userHandle} · {getTimeAgo(idea.timestamp)}</p>
                    </div>
                  </div>
                  
                  {/* Save Button */}
                  <button onClick={() => handleSaveIdea(idea.id)} className={`p-2 rounded-full transition-colors ${savedIdeas.includes(idea.id) ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:bg-accent'}`}>
                    <Bookmark className={`w-5 h-5 ${savedIdeas.includes(idea.id) ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Idea Content */}
                <div className="mb-3 ml-[60px]">
                  <p className="text-lg leading-relaxed whitespace-pre-wrap">{idea.content}</p>
                </div>

                {/* Send Message Button */}
                {user && user.id !== idea.userId && <div className="flex justify-end ml-[60px]">
                    <Button onClick={() => handleSendMessage(idea.userId, idea.userName, idea.userHandle, idea.userAvatar)} className="rounded-full px-6 bg-primary text-primary-foreground hover:bg-primary/90">
                      <Send className="w-4 h-4 mr-2" />
                      Send Message
                    </Button>
                  </div>}
              </div>
            </motion.div>)}
      </div>

      {/* Floating Add Button */}
      {user && <button onClick={() => setShowCreateModal(true)} className="fixed bottom-24 right-6 lg:bottom-8 lg:right-8 w-14 h-14 bg-primary text-primary-foreground rounded-full shadow-lg hover:shadow-xl transition-all hover:scale-110 flex items-center justify-center z-40">
          <Plus className="w-6 h-6" />
        </button>}

      {/* Create Idea Modal */}
      <AnimatePresence>
        {showCreateModal && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <motion.div initial={{
          opacity: 0,
          scale: 0.95
        }} animate={{
          opacity: 1,
          scale: 1
        }} exit={{
          opacity: 0,
          scale: 0.95
        }} className="bg-background rounded-2xl shadow-2xl w-full max-w-lg border border-border">
              {/* Modal Header */}
              <div className="flex items-center justify-between p-4 border-b border-border">
                <h3 className="text-lg font-semibold">Share Your Innovation</h3>
                <button onClick={() => {
              setShowCreateModal(false);
              setIdeaContent('');
              setShowEmojiPicker(false);
            }} className="text-muted-foreground hover:text-foreground transition-colors">
                  ✕
                </button>
              </div>

              {/* Modal Content */}
              <div className="p-4">
                <Textarea value={ideaContent} onChange={e => setIdeaContent(e.target.value)} placeholder="Share your business idea, AI innovation, or problem-solving concept..." className="min-h-[200px] resize-none border-0 focus-visible:ring-0 text-base" maxLength={1000} />
                
                <div className="flex items-center justify-between mt-4">
                  {/* Emoji Picker */}
                  <div className="relative">
                    <button onClick={() => setShowEmojiPicker(!showEmojiPicker)} className="p-2 rounded-full hover:bg-accent transition-colors">
                      <Smile className="w-5 h-5 text-primary" />
                    </button>
                    
                    {showEmojiPicker && <div className="absolute bottom-full left-0 mb-2 z-50">
                        <EmojiPicker onEmojiClick={onEmojiClick} />
                      </div>}
                  </div>

                  {/* Character Count */}
                  <span className="text-sm text-muted-foreground">
                    {ideaContent.length}/1000
                  </span>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 p-4 border-t border-border">
                <Button variant="outline" onClick={() => {
              setShowCreateModal(false);
              setIdeaContent('');
              setShowEmojiPicker(false);
            }}>
                  Cancel
                </Button>
                <Button onClick={handlePostIdea} disabled={!ideaContent.trim()} className="bg-primary text-primary-foreground hover:bg-primary/90">
                  Post Idea
                </Button>
              </div>
            </motion.div>
          </div>}
      </AnimatePresence>
    </div>;
}