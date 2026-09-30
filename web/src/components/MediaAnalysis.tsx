/**
 * Web Network media analysis UI bits: the first-upload consent modal, the
 * two-stage loading state, the search-bar attachment chip and the reality-check
 * card. The insight/guidance/tools themselves reuse `SearchInsightPanel` and
 * `AIToolCard` so a media query looks exactly like a text query.
 */
import React, { useEffect, useState } from 'react';
import { Film, ImageIcon, Loader2, Search, Sparkles, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { recordMediaConsent, type MediaAnalysis, type MediaKind } from '@/lib/api/mediaAnalysis';

/** Shown once, before the first upload ever starts (dev guide §9). */
export function MediaConsentModal({
  open,
  onAgree,
  onCancel,
}: {
  open: boolean;
  onAgree: () => void;
  onCancel: () => void;
}) {
  const [agreed, setAgreed] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setAgreed(false); onCancel(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Before you upload</DialogTitle>
          <DialogDescription>How your file is handled.</DialogDescription>
        </DialogHeader>

        <ul className="space-y-3 text-sm text-foreground/90">
          <li className="flex gap-2">
            <span className="text-primary">•</span>
            <span>Your file is analysed by AI and automatically deleted within 24 hours.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-primary">•</span>
            <span>Only upload content you own or have rights to (fair use).</span>
          </li>
          <li className="flex gap-2">
            <span className="text-primary">•</span>
            <span>Don't upload private info, IDs or sensitive documents.</span>
          </li>
        </ul>

        <label className="flex items-center gap-2 text-sm cursor-pointer mt-2">
          <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
          <span>I understand and agree</span>
        </label>

        <DialogFooter>
          <Button
            disabled={!agreed}
            onClick={() => {
              recordMediaConsent();
              setAgreed(false);
              onAgree();
            }}
          >
            Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STAGE_1 = ['Reading visual elements…', 'Understanding technique…', 'Detecting style and tools…'];
const STAGE_2 = ['Matching to tools…', 'Crafting your guide…', 'Finalizing recommendations…'];

/**
 * Two-stage loading (dev guide §7). The client can't see the Grok → OpenAI
 * handoff (it's one request), so the stages switch on the guide's own timing:
 * media analysis for the first 8s, insight generation after.
 */
export function MediaAnalysisLoading({
  kind,
  uploadPct,
}: {
  kind: MediaKind;
  /** 0-100 while the file is uploading, null once analysis has started. */
  uploadPct: number | null;
}) {
  const [elapsed, setElapsed] = useState(0);
  const uploading = uploadPct !== null;

  useEffect(() => {
    if (uploading) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [uploading]);

  if (uploading) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-6 mb-4">
        <p className="text-sm font-medium mb-3">Uploading your {kind}…</p>
        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-[width] duration-200"
            style={{ width: `${uploadPct}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground mt-2">{uploadPct}%</p>
      </div>
    );
  }

  const stageTwo = elapsed >= 8;
  const messages = stageTwo ? STAGE_2 : STAGE_1;
  const message = messages[Math.floor(elapsed / 2) % messages.length];

  return (
    <div className="rounded-xl border border-border/60 bg-card p-6 mb-4 flex flex-col items-center gap-3">
      <span
        className={`w-10 h-10 rounded-full flex items-center justify-center animate-pulse ${
          stageTwo ? 'bg-purple-500/15 text-purple-500' : 'bg-primary/15 text-primary'
        }`}
      >
        {stageTwo ? <Sparkles className="w-5 h-5" /> : <Search className="w-5 h-5" />}
      </span>
      <p className="text-sm font-semibold">
        {stageTwo ? 'Generating insights…' : `Analysing your ${kind}…`}
      </p>
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Loader2 className="w-3 h-3 animate-spin" />
        {message}
      </p>
      <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ${
            stageTwo ? 'bg-purple-500' : 'bg-primary'
          }`}
          // 15s is the expected total; cap so it never looks finished early.
          style={{ width: `${Math.min(95, (elapsed / 15) * 100)}%` }}
        />
      </div>
    </div>
  );
}

/** The attached file, shown under the search bar until it's removed or sent. */
export function MediaChip({
  kind,
  name,
  sizeBytes,
  onRemove,
}: {
  kind: MediaKind;
  name: string;
  sizeBytes: number;
  onRemove: () => void;
}) {
  const Icon = kind === 'video' ? Film : ImageIcon;
  return (
    <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted/60 border border-border/60 text-sm max-w-full">
      <Icon className="w-4 h-4 text-primary flex-shrink-0" />
      <span className="truncate max-w-[220px]">{name}</span>
      <span className="text-xs text-muted-foreground flex-shrink-0">
        {(sizeBytes / (1024 * 1024)).toFixed(1)} MB
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove attachment"
        className="p-0.5 rounded-full hover:bg-muted flex-shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** Honest-about-complexity card + how many analyses are left this month. */
export function MediaRealityCheck({ result }: { result: MediaAnalysis }) {
  const check = result.difficultyRealityCheck;
  const usage = result.usageRemaining;
  if (!check && !usage && !result.beginnerFriendlyStartingPoint) return null;

  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 mb-3 space-y-2">
      {check && (
        <div className="flex flex-wrap gap-2 text-xs">
          {check.level && (
            <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-semibold capitalize">
              {check.level}
            </span>
          )}
          {check.timeEstimate && (
            <span className="px-2.5 py-1 rounded-full bg-muted font-medium">{check.timeEstimate}</span>
          )}
          {check.budgetEstimate && (
            <span className="px-2.5 py-1 rounded-full bg-muted font-medium">{check.budgetEstimate}</span>
          )}
        </div>
      )}
      {check?.note && <p className="text-sm text-foreground/85">{check.note}</p>}
      {result.beginnerFriendlyStartingPoint && (
        <p className="text-sm text-foreground/85">
          <strong>Start with: </strong>
          {result.beginnerFriendlyStartingPoint}
        </p>
      )}
      {usage && (
        <p className="text-xs text-muted-foreground">
          {usage.videos} video{usage.videos === 1 ? '' : 's'} and {usage.images} image
          {usage.images === 1 ? '' : 's'} left this month.
        </p>
      )}
    </div>
  );
}
