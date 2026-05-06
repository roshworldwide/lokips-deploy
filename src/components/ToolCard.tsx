import React from 'react';
import { AIToolCard } from './Cards';
import { AITool } from '@/lib/index';

interface ToolCardProps {
  tool: AITool;
}

export function ToolCard({ tool }: ToolCardProps) {
  return <AIToolCard tool={tool} />;
}
