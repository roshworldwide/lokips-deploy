import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Post } from '@/lib/index';
import { createPost, deletePostApi, fetchFeed, type CreatePostPayload } from '@/lib/api/posts';

/**
 * Lightweight backend-backed Posts provider.
 *
 * Most of the UI uses `usePostDistribution()` (in PostDistributionContext) for
 * the feed; this provider exists for the rare components that imported the
 * older API and is now a thin wrapper around `/api/v1/feed`.
 */
interface PostsContextType {
  posts: Post[];
  isLoading: boolean;
  addPost: (payload: CreatePostPayload | Post) => Promise<Post | null>;
  updatePost: (postId: string, updates: Partial<Post>) => void;
  deletePost: (postId: string) => Promise<void>;
  refreshPosts: () => Promise<void>;
}

const PostsContext = createContext<PostsContextType | undefined>(undefined);

export function PostsProvider({ children }: { children: React.ReactNode }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshPosts = useCallback(async () => {
    setIsLoading(true);
    try {
      const page = await fetchFeed({ limit: 20 });
      setPosts(page.posts);
    } catch (err) {
      console.warn('[PostsContext] failed to load feed:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPosts();
  }, [refreshPosts]);

  const addPost = useCallback(async (payload: CreatePostPayload | Post): Promise<Post | null> => {
    // Accept either a CreatePostPayload (new path) or a legacy Post object.
    const body: CreatePostPayload =
      'content' in payload && typeof (payload as Post).timestamp === 'string'
        ? {
            content: (payload as Post).content,
            media: Array.isArray((payload as Post).media)
              ? ((payload as Post).media as string[])
              : (payload as Post).media
              ? [(payload as Post).media as string]
              : undefined,
            mediaType: (payload as Post).mediaType,
          }
        : (payload as CreatePostPayload);
    try {
      const created = await createPost(body);
      setPosts((prev) => (prev.some((p) => p.id === created.id) ? prev : [created, ...prev]));
      return created;
    } catch (err) {
      console.error('[PostsContext] addPost failed:', err);
      return null;
    }
  }, []);

  const updatePost = useCallback((postId: string, updates: Partial<Post>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...updates } : p)));
  }, []);

  const deletePost = useCallback(async (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId)); // optimistic
    try {
      await deletePostApi(postId);
    } catch (err) {
      console.error('[PostsContext] deletePost failed; reloading:', err);
      void refreshPosts();
    }
  }, [refreshPosts]);

  return (
    <PostsContext.Provider value={{ posts, isLoading, addPost, updatePost, deletePost, refreshPosts }}>
      {children}
    </PostsContext.Provider>
  );
}

export function usePosts() {
  const context = useContext(PostsContext);
  if (context === undefined) {
    throw new Error('usePosts must be used within a PostsProvider');
  }
  return context;
}
