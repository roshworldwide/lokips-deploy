import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';

export interface AIInsight {
  title?: string;
  content: string;
  suggestedTools?: string[];
  sources?: { name: string; url: string }[];
}

interface AIInsightCardProps {
  insight: AIInsight | null;
  expanded: boolean;
  onToggle: () => void;
}

export function AIInsightCard({ insight, expanded, onToggle }: AIInsightCardProps) {
  if (!insight) return null;

  // Show first 4 lines when collapsed, all when expanded
  const lines = insight.content.split('\n').filter(line => line.trim());
  const previewLines = lines.slice(0, 4);
  const hasMore = lines.length > 4;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="mx-4 my-3 rounded-xl border border-border/50 bg-gradient-to-br from-primary/5 via-background to-background overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center gap-2 border-b border-border/30">
        <div className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-white" />
        </div>
        <span className="text-sm font-bold text-foreground">AI Insight</span>
        <span className="px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-[10px] font-semibold uppercase tracking-wide">
          Beta
        </span>
      </div>

      {/* Content */}
      <div className="px-4 py-3">
        {/* Title / Direct answer */}
        {insight.title && (
          <h4 className="text-base font-bold text-foreground mb-2">
            {insight.title}
          </h4>
        )}

        {/* Body text — 4 lines visible, rest hidden unless expanded */}
        <div
          className="text-sm text-foreground/90 leading-relaxed overflow-hidden transition-all duration-300 ease-in-out"
          style={{
            maxHeight: expanded ? '2000px' : '96px',
          }}
        >
          {expanded ? (
            <div className="whitespace-pre-line">{insight.content}</div>
          ) : (
            <div className="whitespace-pre-line">{previewLines.join('\n')}</div>
          )}
        </div>

        {/* Suggested tools from insight */}
        {insight.suggestedTools && insight.suggestedTools.length > 0 && expanded && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Recommended tools:</p>
            <div className="flex flex-wrap gap-2">
              {insight.suggestedTools.map((tool, i) => (
                <span
                  key={i}
                  className="px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 text-primary text-xs font-medium cursor-pointer transition-colors"
                >
                  🔧 {tool}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Sources */}
        {insight.sources && insight.sources.length > 0 && expanded && (
          <div className="mt-3 text-xs text-muted-foreground">
            <span>Sources: </span>
            {insight.sources.map((src, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {src.name}
                </a>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Expand/Collapse button */}
      {hasMore && (
        <button
          onClick={onToggle}
          className="w-full px-4 py-2.5 flex items-center justify-center gap-1 bg-transparent border-t border-border/30 hover:bg-muted/30 transition-colors text-sm font-semibold text-primary"
        >
          {expanded ? (
            <>
              Show less <ChevronUp className="w-4 h-4" />
            </>
          ) : (
            <>
              Show more <ChevronDown className="w-4 h-4" />
            </>
          )}
        </button>
      )}

      {/* Powered by label */}
      <div className="px-4 py-2 text-[11px] text-muted-foreground/60 flex items-center gap-1">
        <Sparkles className="w-3 h-3" />
        <span>Powered by Lokips AI</span>
      </div>
    </motion.div>
  );
}
