import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  ApiTool,
  likeTool as likeToolApi,
  unlikeTool as unlikeToolApi,
  saveTool as saveToolApi,
  unsaveTool as unsaveToolApi,
  recordToolView,
} from '@/lib/api/tools';

export interface ToolEngagement {
  likes: number;
  isLiked: boolean;
  saves: number;
  isSaved: boolean;
  comments: number;
  views: number;
}

interface ToolInteractionsContextType {
  seed: (tools: ApiTool[] | ApiTool, opts?: { force?: boolean }) => void;
  get: (tool: { id: string; likesCount?: number; isLiked?: boolean; savesCount?: number; isSaved?: boolean; commentsCount?: number; viewsCount?: number }) => ToolEngagement;
  toggleLike: (toolId: string) => Promise<void>;
  toggleSave: (toolId: string) => Promise<void>;
  bumpComments: (toolId: string, delta?: number) => void;
  recordView: (toolId: string) => void;
}

const ToolInteractionsContext = createContext<ToolInteractionsContextType | undefined>(undefined);

export function ToolInteractionsProvider({ children }: { children: React.ReactNode }) {
  const [map, setMap] = useState<Record<string, ToolEngagement>>({});
  const viewedRef = useRef<Set<string>>(new Set());
  const inflightRef = useRef<Set<string>>(new Set());

  const seed = useCallback((input: ApiTool[] | ApiTool, opts?: { force?: boolean }) => {
    const tools = Array.isArray(input) ? input : [input];
    if (!tools.length) return;
    const force = !!opts?.force;
    setMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const t of tools) {
        if (!t?.id || inflightRef.current.has(t.id)) continue;
        if (!force && prev[t.id]) continue;
        const incoming: ToolEngagement = {
          likes: t.likesCount ?? 0,
          isLiked: !!t.isLiked,
          saves: t.savesCount ?? 0,
          isSaved: !!t.isSaved,
          comments: t.commentsCount ?? 0,
          views: (t as ApiTool & { viewsCount?: number }).viewsCount ?? 0,
        };
        const cur = prev[t.id];
        if (
          !cur ||
          cur.likes !== incoming.likes ||
          cur.isLiked !== incoming.isLiked ||
          cur.saves !== incoming.saves ||
          cur.isSaved !== incoming.isSaved ||
          cur.comments !== incoming.comments ||
          cur.views !== incoming.views
        ) {
          next[t.id] = incoming;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const get = useCallback(
    (tool: { id: string; likesCount?: number; isLiked?: boolean; savesCount?: number; isSaved?: boolean; commentsCount?: number; viewsCount?: number }): ToolEngagement =>
      map[tool.id] ?? {
        likes: tool.likesCount ?? 0,
        isLiked: !!tool.isLiked,
        saves: tool.savesCount ?? 0,
        isSaved: !!tool.isSaved,
        comments: tool.commentsCount ?? 0,
        views: tool.viewsCount ?? 0,
      },
    [map],
  );

  const toggleLike = useCallback(async (toolId: string) => {
    let wasLiked = false;
    setMap((prev) => {
      const cur = prev[toolId] ?? { likes: 0, isLiked: false, saves: 0, isSaved: false, comments: 0, views: 0 };
      wasLiked = cur.isLiked;
      return {
        ...prev,
        [toolId]: { ...cur, isLiked: !cur.isLiked, likes: Math.max(0, cur.likes + (cur.isLiked ? -1 : 1)) },
      };
    });
    inflightRef.current.add(toolId);
    try {
      if (wasLiked) await unlikeToolApi(toolId);
      else await likeToolApi(toolId);
    } catch {
      setMap((prev) => {
        const cur = prev[toolId];
        if (!cur) return prev;
        return {
          ...prev,
          [toolId]: { ...cur, isLiked: wasLiked, likes: Math.max(0, cur.likes + (wasLiked ? 1 : -1)) },
        };
      });
    } finally {
      inflightRef.current.delete(toolId);
    }
  }, []);

  const toggleSave = useCallback(async (toolId: string) => {
    let wasSaved = false;
    setMap((prev) => {
      const cur = prev[toolId] ?? { likes: 0, isLiked: false, saves: 0, isSaved: false, comments: 0, views: 0 };
      wasSaved = cur.isSaved;
      return {
        ...prev,
        [toolId]: { ...cur, isSaved: !cur.isSaved, saves: Math.max(0, cur.saves + (cur.isSaved ? -1 : 1)) },
      };
    });
    inflightRef.current.add(toolId);
    try {
      if (wasSaved) await unsaveToolApi(toolId);
      else await saveToolApi(toolId);
    } catch {
      setMap((prev) => {
        const cur = prev[toolId];
        if (!cur) return prev;
        return { ...prev, [toolId]: { ...cur, isSaved: wasSaved, saves: Math.max(0, cur.saves + (wasSaved ? 1 : -1)) } };
      });
    } finally {
      inflightRef.current.delete(toolId);
    }
  }, []);

  const bumpComments = useCallback((toolId: string, delta = 1) => {
    setMap((prev) => {
      const cur = prev[toolId] ?? { likes: 0, isLiked: false, saves: 0, isSaved: false, comments: 0, views: 0 };
      return { ...prev, [toolId]: { ...cur, comments: Math.max(0, cur.comments + delta) } };
    });
  }, []);

  const recordView = useCallback((toolId: string) => {
    if (!toolId || viewedRef.current.has(toolId)) return;
    viewedRef.current.add(toolId);
    recordToolView(toolId)
      .then((viewsCount) => {
        if (typeof viewsCount !== 'number') return;
        setMap((prev) => {
          const cur = prev[toolId] ?? { likes: 0, isLiked: false, saves: 0, isSaved: false, comments: 0, views: 0 };
          return { ...prev, [toolId]: { ...cur, views: viewsCount } };
        });
      })
      .catch(() => {
        viewedRef.current.delete(toolId);
      });
  }, []);

  return (
    <ToolInteractionsContext.Provider value={{ seed, get, toggleLike, toggleSave, bumpComments, recordView }}>
      {children}
    </ToolInteractionsContext.Provider>
  );
}

export function useToolInteractions(): ToolInteractionsContextType {
  const ctx = useContext(ToolInteractionsContext);
  if (!ctx) throw new Error('useToolInteractions must be used within a ToolInteractionsProvider');
  return ctx;
}
