import React from 'react';
import { Sparkles, ListOrdered, Star, Loader2 } from 'lucide-react';
import type { AiInsightMeta } from '@/lib/api/tools';

/**
 * The structured search result header for the Web Network — matches the iOS
 * layout: **AI Insight** card, then **Guidance** card (numbered steps), then
 * **Recommended tools**, with the actual tool cards rendered below by the
 * caller (grouped by category via `aiInsight.sections`).
 */
export function SearchInsightPanel({ insight }: { insight: AiInsightMeta }) {
  return (
    <div className="space-y-3 mb-4">
      {/* AI Insight */}
      <div className="rounded-xl border border-border/60 bg-gradient-to-br from-primary/5 via-background to-background p-4">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </span>
          <span className="font-bold text-sm">AI Insight</span>
        </div>
        <p className="text-sm leading-relaxed text-foreground/90">{insight.insight}</p>
      </div>

      {/* Guidance */}
      {insight.guidance.length > 0 && (
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <ListOrdered className="w-4 h-4 text-primary" />
            <span className="font-bold text-sm">Guidance</span>
          </div>
          <ol className="space-y-2.5">
            {insight.guidance.map((g, i) => (
              <li key={i} className="flex gap-2.5 text-sm">
                <span className="text-primary font-bold flex-shrink-0">{i + 1}.</span>
                <span className="leading-relaxed">
                  {g.title && <strong>{g.title}: </strong>}
                  <span className="text-foreground/85">{g.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Recommended tools */}
      {insight.recommendedTools.length > 0 && (
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <Star className="w-4 h-4 text-amber-500" />
            <span className="font-bold text-sm">Recommended tools</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {insight.recommendedTools.map((name) => (
              <span key={name} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Shown while the search request (which includes the AI planning call) is in
 * flight — the PDF ask: a loading animation until insight + guidance are
 * ready, instead of tools popping in first and text later.
 */
export function SearchInsightLoading() {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-6 mb-4 flex flex-col items-center gap-3">
      <div className="flex items-center gap-2 text-primary">
        <Sparkles className="w-5 h-5 animate-pulse" />
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
      <p className="text-sm text-muted-foreground">Generating AI insight and guidance…</p>
      <div className="w-full space-y-2 animate-pulse">
        <div className="h-3 bg-muted/70 rounded w-3/4 mx-auto" />
        <div className="h-3 bg-muted/60 rounded w-2/3 mx-auto" />
      </div>
    </div>
  );
}
