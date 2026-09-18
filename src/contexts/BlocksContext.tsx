import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  BlockedUser,
  blockUserApi,
  unblockUserApi,
  fetchBlockedUsers,
} from '@/lib/api/blocks';

interface BlocksContextType {
  blockedUsers: BlockedUser[];
  loaded: boolean;
  isBlocked: (userId: string) => boolean;
  block: (user: { id: string; name?: string; username?: string; avatar?: string | null }) => Promise<boolean>;
  unblock: (userId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
}

const BlocksContext = createContext<BlocksContextType | undefined>(undefined);

export function BlocksProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await fetchBlockedUsers();
      setBlockedUsers(list);
      setLoaded(true);
    } catch {
    }
  }, []);

  useEffect(() => {
    if (!user?.id) { setBlockedUsers([]); setLoaded(false); return; }
    void refresh();
  }, [user?.id, refresh]);

  const isBlocked = useCallback(
    (userId: string) => blockedUsers.some((b) => b.id === userId),
    [blockedUsers],
  );

  const block = useCallback(
    async (u: { id: string; name?: string; username?: string; avatar?: string | null }): Promise<boolean> => {
      const entry: BlockedUser = {
        id: u.id,
        name: u.name ?? '',
        username: u.username ?? '',
        avatar: u.avatar ?? null,
        createdAt: Date.now(),
      };
      setBlockedUsers((prev) => [entry, ...prev.filter((b) => b.id !== u.id)]);
      try {
        await blockUserApi(u.id);
        return true;
      } catch {
        setBlockedUsers((prev) => prev.filter((b) => b.id !== u.id));
        return false;
      }
    },
    [],
  );

  const unblock = useCallback(
    async (userId: string): Promise<boolean> => {
      const prev = blockedUsers;
      setBlockedUsers((p) => p.filter((b) => b.id !== userId));
      try {
        await unblockUserApi(userId);
        return true;
      } catch {
        setBlockedUsers(prev);
        return false;
      }
    },
    [blockedUsers],
  );

  return (
    <BlocksContext.Provider value={{ blockedUsers, loaded, isBlocked, block, unblock, refresh }}>
      {children}
    </BlocksContext.Provider>
  );
}

export function useBlocks(): BlocksContextType {
  const ctx = useContext(BlocksContext);
  if (!ctx) throw new Error('useBlocks must be used within a BlocksProvider');
  return ctx;
}
