import React from 'react';
import { AITool } from '@/lib/index';
import { Star, Heart, MessageSquare, Share2 } from 'lucide-react';

interface FeaturedResultProps {
  tool: AITool;
  onClick: () => void;
}

export function FeaturedResult({ tool, onClick }: FeaturedResultProps) {
  if (!tool) return null;
  
  return (
    <div
      onClick={onClick}
      className="relative overflow-hidden rounded-2xl border-2 border-primary bg-gradient-to-br from-primary/5 to-primary/10 p-6 cursor-pointer hover:shadow-xl transition-all duration-300 mb-6"
    >
      {/* Badge */}
      <div className="absolute top-4 right-4 bg-primary text-white px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1">
        <Star className="w-3 h-3 fill-current" />
        Best Match
      </div>
      
      <div className="flex gap-6">
        {/* Tool image */}
        {tool.imageUrl && (
          <div className="flex-shrink-0">
            <img
              src={tool.imageUrl}
              alt={tool.name}
              className="w-32 h-32 rounded-xl object-cover"
            />
          </div>
        )}
        
        <div className="flex-1 min-w-0">
          {/* Title */}
          <h3 className="text-2xl font-bold text-foreground mb-2">
            {tool.name}
          </h3>
          
          {/* Category */}
          <div className="inline-block bg-primary/20 text-primary px-3 py-1 rounded-full text-sm font-medium mb-3">
            {tool.category}
          </div>
          
          {/* Description */}
          <p className="text-muted-foreground leading-relaxed mb-4">
            {tool.description?.substring(0, 200)}
            {tool.description && tool.description.length > 200 ? '...' : ''}
          </p>
          
          {/* Stats */}
          <div className="flex items-center gap-6 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Heart className="w-4 h-4" />
              {(tool as any).likes || 0}
            </div>
            <div className="flex items-center gap-1">
              <MessageSquare className="w-4 h-4" />
              {(tool as any).comments || 0}
            </div>
            <div className="flex items-center gap-1">
              <Share2 className="w-4 h-4" />
              {(tool as any).shares || 0}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}