import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { PostCreationModal } from '@/components/PostCreationModal';
import { 
  ArrowRight, 
  Sparkles, 
  TrendingUp, 
  Users, 
  Zap,
  Award,
  Star,
  Cpu,
  Image as ImageIcon,
  Layers,
  Rocket,
  MessageSquare,
  Code2,
  Search,
  Upload,
  PlusCircle
} from 'lucide-react';
import { ROUTE_PATHS } from '@/lib/index';
import { demoAITools, demoPosts, demoUsers } from '@/data/index';
import { AIToolCard, PostCard, TrendingCard, UserCard } from '@/components/Cards';
import { IMAGES } from '@/assets/images';

const Home: React.FC = () => {
  const navigate = useNavigate();
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [showPublishOptions, setShowPublishOptions] = useState(false);
  
  // Filter featured content
  const featuredTools = demoAITools.slice(0, 3);
  const recentPosts = demoPosts.slice(0, 4);
  const recommendedUsers = demoUsers.slice(0, 3);

  const trendingModels = [
    { id: '1', title: 'Llama-4-Instruct-70B', subtitle: '45.2k downloads' },
    { id: '2', title: 'Flux.1-Dev-LoRA', subtitle: '12.8k downloads' },
    { id: '3', title: 'Sonic-X Audio Engine', subtitle: '8.4k downloads' },
  ];

  return (
    <div className="flex flex-col min-h-screen">
      {/* Main Content */}
      <div className="w-full">
        <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left Sidebar - Desktop Only */}
            <aside className="hidden lg:block lg:col-span-3 space-y-6">
              <div className="sticky top-28">
                {/* User Quick Stats */}
                <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
                  <h3 className="font-bold mb-4 flex items-center gap-2">
                    <TrendingUp size={18} className="text-primary" />
                    Trending Categories
                  </h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-2 rounded-lg hover:bg-accent/50 cursor-pointer transition-colors">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-blue-500" />
                        <span className="text-sm font-medium">LLMs</span>
                      </div>
                      <span className="text-xs text-muted-foreground">2.3k tools</span>
                    </div>
                    <div className="flex items-center justify-between p-2 rounded-lg hover:bg-accent/50 cursor-pointer transition-colors">
                      <div className="flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-purple-500" />
                        <span className="text-sm font-medium">Computer Vision</span>
                      </div>
                      <span className="text-xs text-muted-foreground">1.8k tools</span>
                    </div>
                    <div className="flex items-center justify-between p-2 rounded-lg hover:bg-accent/50 cursor-pointer transition-colors">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-green-500" />
                        <span className="text-sm font-medium">APIs</span>
                      </div>
                      <span className="text-xs text-muted-foreground">950 services</span>
                    </div>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
                  <h3 className="font-bold mb-4 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-primary" />
                    Quick Actions
                  </h3>
                  <div className="space-y-3">
                    <button 
                      onClick={() => navigate(ROUTE_PATHS.AI_NETWORK)}
                      className="w-full px-4 py-3 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-all flex items-center justify-center gap-2"
                    >
                      <Search className="w-4 h-4" />
                      Explore AI Tools
                    </button>
                    <div 
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setShowPublishOptions(true);
                      }}
                      className="w-full px-4 py-3 bg-secondary text-secondary-foreground rounded-xl font-semibold border border-border hover:bg-accent transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Publish
                    </div>
                    <button 
                      onClick={() => setShowCreatePost(true)}
                      className="w-full px-4 py-3 bg-accent text-accent-foreground rounded-xl font-semibold border border-border hover:bg-accent/80 transition-all flex items-center justify-center gap-2"
                    >
                      <PlusCircle className="w-4 h-4" />
                      Post
                    </button>
                  </div>
                </div>
              </div>
            </aside>

            {/* Main Content Area */}
            <div className="lg:col-span-6 space-y-12">
            
            {/* Web Network Highlights */}
            <section>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-accent rounded-lg">
                    <Rocket className="w-6 h-6 text-primary" />
                  </div>
                  <h2 className="text-2xl font-bold">Featured AI Tools</h2>
                </div>
                <Link to={ROUTE_PATHS.AI_NETWORK} className="text-primary font-medium hover:underline flex items-center gap-1">
                  View All <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {featuredTools.map((tool) => (
                  <AIToolCard key={tool.id} tool={tool} />
                ))}
                {/* Special Promotional Card */}
                <div className="relative group overflow-hidden rounded-xl border border-dashed border-primary/40 bg-primary/5 flex flex-col items-center justify-center p-8 text-center">
                  <Zap className="w-12 h-12 text-primary mb-4 animate-pulse" />
                  <h3 className="text-xl font-bold mb-2">Have an AI Model?</h3>
                  <p className="text-muted-foreground text-sm mb-6">Join 500+ companies selling their models directly on Lokips.</p>
                  <Link to={ROUTE_PATHS.PUBLISH}>
                    <button className="px-6 py-2 bg-primary text-primary-foreground rounded-full text-sm font-medium transition-transform group-hover:scale-105">
                      Start Selling Now
                    </button>
                  </Link>
                </div>
              </div>
            </section>

            {/* Social Feed Highlights */}
            <section>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-accent rounded-lg">
                    <MessageSquare className="w-6 h-6 text-primary" />
                  </div>
                  <h2 className="text-2xl font-bold">Community Feed</h2>
                </div>
                <Link to={ROUTE_PATHS.SOCIAL} className="text-primary font-medium hover:underline">
                  Join Discussion
                </Link>
              </div>
              <div className="space-y-6">
                {recentPosts.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            </section>
          </div>

            {/* Right Sidebar - Desktop Only */}
            <aside className="hidden lg:block lg:col-span-3 space-y-6">
              <div className="sticky top-28">
                {/* Trending Models */}
                <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
                  <h3 className="font-bold mb-4">Trending Models</h3>
                  <div className="space-y-4">
                    {trendingModels.map((model) => (
                      <div key={model.id} className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-sm">{model.title}</p>
                          <p className="text-xs text-muted-foreground">{model.subtitle}</p>
                        </div>
                        <TrendingUp className="w-4 h-4 text-emerald-500" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Who to Follow */}
                <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
                  <h3 className="font-bold mb-4">Who to Follow</h3>
                  <div className="space-y-4">
                    {recommendedUsers.map((user) => (
                      <UserCard key={user.id} user={user} />
                    ))}
                  </div>
                  <button className="w-full mt-4 py-2 text-sm font-medium text-primary hover:bg-primary/5 rounded-lg transition-colors">
                    View More
                  </button>
                </div>

                {/* API Access Promo */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-primary/60 text-primary-foreground p-6">
                  <div className="relative z-10">
                    <Code2 className="w-8 h-8 mb-3" />
                    <h3 className="font-bold mb-2">API Access</h3>
                    <p className="text-sm opacity-90 mb-4">
                      Access thousands of models via our unified API.
                    </p>
                    <button className="text-xs font-bold uppercase tracking-wider border-b border-primary-foreground/50 pb-1">
                      Learn More
                    </button>
                  </div>
                </div>
              </div>
            </aside>
          </div>

        </div>
      </div>
      
      {/* Publish Options Modal */}
      {showPublishOptions && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-card border border-border rounded-2xl w-full max-w-lg mx-4 shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-bold">What would you like to publish?</h2>
              <button 
                onClick={() => setShowPublishOptions(false)}
                className="rounded-full w-8 h-8 p-0 hover:bg-accent transition-colors flex items-center justify-center text-xl font-bold"
              >
                ×
              </button>
            </div>
            
            {/* Modal Content */}
            <div className="p-6 space-y-4">
              <button 
                onClick={() => {
                  setShowPublishOptions(false);
                  navigate(ROUTE_PATHS.PUBLISH);
                }}
                className="w-full p-5 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-all flex items-center gap-4"
              >
                <div className="w-14 h-14 bg-primary-foreground/20 rounded-xl flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">AI Tool / Model</h3>
                  <p className="text-sm opacity-90">Publish your AI model, tool, or API to the Web Network</p>
                </div>
              </button>
              
              <button 
                onClick={() => {
                  setShowPublishOptions(false);
                  setShowCreatePost(true);
                }}
                className="w-full p-5 bg-secondary text-secondary-foreground rounded-xl font-semibold border border-border hover:bg-accent transition-all flex items-center gap-4"
              >
                <div className="w-14 h-14 bg-accent rounded-xl flex items-center justify-center">
                  <PlusCircle className="w-7 h-7" />
                </div>
                <div className="text-left flex-1">
                  <h3 className="font-bold text-lg">Post</h3>
                  <p className="text-sm text-muted-foreground">Share your thoughts, updates, or insights with the community</p>
                </div>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      
      {/* Post Creation Modal */}
      <PostCreationModal 
        isOpen={showCreatePost}
        onClose={() => setShowCreatePost(false)}
      />
    </div>
  );
};

export default Home;