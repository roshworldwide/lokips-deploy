import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Post } from '@/lib/index';
import { createPost, deletePostApi, fetchFeed, type CreatePostPayload } from '@/lib/api/posts';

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
    setPosts((prev) => prev.filter((p) => p.id !== postId));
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
