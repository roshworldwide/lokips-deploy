import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';

export default function EditTool() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tool, setTool] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Read current user directly from localStorage (always available, avoids async null)
    let currentUserId: string | undefined;
    try {
      const stored = localStorage.getItem('lokips_current_user');
      if (stored) currentUserId = JSON.parse(stored)?.id;
    } catch { /* ignore */ }
    // Fallback to useAuth user if localStorage not yet set
    if (!currentUserId) currentUserId = user?.id;

    // Load tool from localStorage
    const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');

    const foundTool = [...liveTools, ...offlineTools].find((t: any) => t.id === id);

    if (foundTool) {
      // Check if current user is the owner (check all possible owner fields)
      const isOwner =
        currentUserId &&
        (
          foundTool.userId === currentUserId ||
          foundTool.sellerId === currentUserId ||
          foundTool.publisherId === currentUserId
        );
      if (!isOwner) {
        navigate('/manage-projects');
        return;
      }
      setTool(foundTool);
    } else {
      navigate('/manage-projects');
    }

    setLoading(false);
  }, [id, user, navigate]);

  const handleSave = () => {
    if (!tool) return;
    
    // Update tool in localStorage
    const storageKey = tool.listingType === 'live' ? 'lokips_user_tools' : 'lokips_offline_tools';
    const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const toolIndex = tools.findIndex((t: any) => t.id === tool.id);
    
    if (toolIndex !== -1) {
      tools[toolIndex] = tool;
      localStorage.setItem(storageKey, JSON.stringify(tools));
    }
    
    // Show success message
    const successDiv = document.createElement('div');
    successDiv.className = 'fixed top-4 right-4 z-50 bg-green-500 text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-2';
    successDiv.innerHTML = `
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
      </svg>
      <span>Tool updated successfully!</span>
    `;
    document.body.appendChild(successDiv);
    setTimeout(() => {
      successDiv.remove();
      navigate('/manage-projects');
    }, 2000);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading tool...</p>
        </div>
      </div>
    );
  }

  if (!tool) return null;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/manage-projects')}
              className="rounded-full"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold">Edit Tool</h1>
              <p className="text-muted-foreground">Update your tool information</p>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="container mx-auto px-4 py-8 max-w-3xl">
        <Card>
          <CardHeader>
            <h2 className="text-xl font-bold">Tool Information</h2>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Tool Name */}
            <div>
              <label className="text-sm font-medium mb-2 block">Tool Name</label>
              <input
                type="text"
                value={tool.name}
                onChange={(e) => setTool({ ...tool, name: e.target.value })}
                className="w-full p-3 border border-border rounded-lg bg-background"
                placeholder="Enter tool name"
              />
            </div>

            {/* Description */}
            <div>
              <label className="text-sm font-medium mb-2 block">Description</label>
              <textarea
                value={tool.description}
                onChange={(e) => setTool({ ...tool, description: e.target.value })}
                className="w-full p-3 border border-border rounded-lg min-h-[150px] bg-background"
                placeholder="Describe your tool"
              />
            </div>

            {/* Category */}
            <div>
              <label className="text-sm font-medium mb-2 block">Category</label>
              <select
                value={tool.category}
                onChange={(e) => setTool({ ...tool, category: e.target.value })}
                className="w-full p-3 border border-border rounded-lg bg-background"
              >
                <option value="AI Tools">AI Tools</option>
                <option value="Chatbots">Chatbots</option>
                <option value="Code Assistants">Code Assistants</option>
                <option value="Image Generation">Image Generation</option>
                <option value="Text Generation">Text Generation</option>
                <option value="Data Analysis">Data Analysis</option>
                <option value="Productivity">Productivity</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {/* Website URL */}
            <div>
              <label className="text-sm font-medium mb-2 block">Website URL</label>
              <input
                type="url"
                value={tool.websiteUrl || ''}
                onChange={(e) => setTool({ ...tool, websiteUrl: e.target.value })}
                placeholder="https://example.com"
                className="w-full p-3 border border-border rounded-lg bg-background"
              />
            </div>

            {/* Price */}
            <div>
              <label className="text-sm font-medium mb-2 block">Price</label>
              <input
                type="text"
                value={tool.price || 'Free'}
                onChange={(e) => setTool({ ...tool, price: e.target.value })}
                placeholder="Free or ₹999"
                className="w-full p-3 border border-border rounded-lg bg-background"
              />
            </div>

            {/* Tags */}
            <div>
              <label className="text-sm font-medium mb-2 block">Tags (comma-separated)</label>
              <input
                type="text"
                value={tool.tags?.join(', ') || ''}
                onChange={(e) => setTool({ 
                  ...tool, 
                  tags: e.target.value.split(',').map(t => t.trim()).filter(t => t) 
                })}
                placeholder="AI, Machine Learning, NLP"
                className="w-full p-3 border border-border rounded-lg bg-background"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3 pt-4">
              <Button
                variant="outline"
                onClick={() => navigate('/manage-projects')}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                className="flex-1"
              >
                Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
