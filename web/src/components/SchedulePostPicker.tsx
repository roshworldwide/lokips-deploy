import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  formatScheduleLabel,
  getUserTimeZone,
  listTimeZones,
  wallTimeToUtcMs,
  type ScheduleSelection,
} from '@/lib/timezone';
import { fetchScheduledPosts, updatePostApi } from '@/lib/api/posts';
import type { Post } from '@/lib/index';

interface SchedulePostPickerProps {
  onSchedule: (selection: ScheduleSelection) => void;
  onClose: () => void;
  /** Pre-fill from an existing pending schedule, if any. */
  initial?: ScheduleSelection | null;
}

const MIN_LEAD_MS = 60 * 1000; // at least a minute in the future
const MAX_AHEAD_MS = 365 * 24 * 60 * 60 * 1000; // backend rejects > 1 year

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** yyyy-MM-dd / HH:mm strings for "one hour from now" in the user's own zone. */
function defaultFields(): { date: string; time: string } {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** The same strings for an existing selection, rendered in its own zone. */
function fieldsFromSelection(sel: ScheduleSelection): { date: string; time: string } {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: sel.timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(sel.epochMs))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${pad(Number(parts.hour) % 24)}:${parts.minute}`,
  };
}

export function SchedulePostPicker({ onSchedule, onClose, initial }: SchedulePostPickerProps) {
  const userZone = useMemo(() => getUserTimeZone(), []);
  const zones = useMemo(() => listTimeZones(), []);
  const initialFields = useMemo(
    () => (initial ? fieldsFromSelection(initial) : defaultFields()),
    [initial],
  );

  const [date, setDate] = useState(initialFields.date);
  const [time, setTime] = useState(initialFields.time);
  const [timeZone, setTimeZone] = useState(initial?.timeZone ?? userZone);

  // Convert the chosen wall-clock time in the chosen zone to a UTC epoch.
  const epochMs = useMemo(() => {
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const tm = /^(\d{2}):(\d{2})$/.exec(time);
    if (!dm || !tm) return null;
    return wallTimeToUtcMs(
      { year: +dm[1], month: +dm[2], day: +dm[3], hour: +tm[1], minute: +tm[2] },
      timeZone,
    );
  }, [date, time, timeZone]);

  const error = useMemo(() => {
    if (epochMs === null) return 'Pick a date and time.';
    const now = Date.now();
    if (epochMs < now + MIN_LEAD_MS) return 'That time is in the past — pick a future time.';
    if (epochMs > now + MAX_AHEAD_MS) return 'Posts can be scheduled at most one year ahead.';
    return null;
  }, [epochMs]);

  const handleConfirm = () => {
    if (error || epochMs === null) return;
    onSchedule({ epochMs, timeZone });
    onClose();
  };

  return (
    <div className="schedule-calendar" style={{ width: 340 }}>
      <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <CalendarClock className="w-5 h-5 text-primary" />
        Schedule Post
      </h3>

      {/* Date */}
      <label className="text-sm text-muted-foreground mb-1 block" htmlFor="schedule-date">
        Date
      </label>
      <input
        id="schedule-date"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="time-select w-full mb-3"
        style={{ backgroundImage: 'none', paddingRight: 12 }}
      />

      {/* Time */}
      <label className="text-sm text-muted-foreground mb-1 block" htmlFor="schedule-time">
        Time
      </label>
      <input
        id="schedule-time"
        type="time"
        value={time}
        onChange={(e) => setTime(e.target.value)}
        className="time-select w-full mb-3"
        style={{ backgroundImage: 'none', paddingRight: 12 }}
      />

      {/* Timezone */}
      <label className="text-sm text-muted-foreground mb-1 block" htmlFor="schedule-timezone">
        Timezone
      </label>
      <select
        id="schedule-timezone"
        value={timeZone}
        onChange={(e) => setTimeZone(e.target.value)}
        className="time-select w-full mb-3"
      >
        {zones.map((z) => (
          <option key={z} value={z}>
            {z === userZone ? `${z} (your time)` : z}
          </option>
        ))}
      </select>

      {/* Preview / inline error */}
      {error ? (
        <p className="text-sm text-destructive mb-3" role="alert">
          {error}
        </p>
      ) : (
        epochMs !== null && (
          <p className="text-sm text-muted-foreground mb-3">
            Will post at {formatScheduleLabel(epochMs, timeZone)}
          </p>
        )
      )}

      <Button onClick={handleConfirm} disabled={!!error} className="w-full rounded-full mb-3">
        Confirm Schedule
      </Button>

      <button
        onClick={onClose}
        className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        Cancel
      </button>

      <ScheduledPostsPanel />
    </div>
  );
}

/**
 * The caller's queued posts (GET /posts/scheduled) with a "Post now" action
 * (PATCH scheduledAt: null). Renders nothing when the queue is empty.
 */
function ScheduledPostsPanel() {
  const [queued, setQueued] = useState<Post[] | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const posts = await fetchScheduledPosts();
        if (!cancelled) setQueued(posts);
      } catch {
        if (!cancelled) setQueued([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePostNow = async (id: string) => {
    setPublishing(id);
    try {
      await updatePostApi(id, { scheduledAt: null });
      setQueued((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
    } catch {
      /* leave the row in place; the user can retry */
    } finally {
      setPublishing(null);
    }
  };

  if (!queued || queued.length === 0) return null;

  return (
    <div className="mt-4 pt-3 border-t border-border">
      <div className="text-sm font-semibold mb-2">Scheduled ({queued.length})</div>
      <div className="space-y-2 max-h-40 overflow-y-auto">
        {queued.map((p) => (
          <div key={p.id} className="flex items-center gap-2 text-sm">
            <div className="flex-1 min-w-0">
              <div className="truncate">{p.content || '(media post)'}</div>
              {typeof p.scheduledAt === 'number' && (
                <div className="text-xs text-muted-foreground">
                  {formatScheduleLabel(p.scheduledAt, getUserTimeZone())}
                </div>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full flex-shrink-0 h-7 px-3 text-xs"
              disabled={publishing === p.id}
              onClick={() => void handlePostNow(p.id)}
            >
              {publishing === p.id ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <>
                  <Send className="w-3 h-3 mr-1" />
                  Post now
                </>
              )}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
