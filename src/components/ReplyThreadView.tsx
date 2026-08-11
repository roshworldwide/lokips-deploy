import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { InlinePostDetail } from '@/components/InlinePostDetail';
import { useReplies, type Reply } from '@/contexts/ReplyContext';
import { fetchReply, type ApiReply } from '@/lib/api/replies';
import { fetchPost } from '@/lib/api/posts';
import { type Post } from '@/lib/index';
import { FeedErrorState } from '@/components/feed/FeedStates';

/**
 * A REPLY OPENED AS A POST — the X/Twitter conversation model.
 *
 * Every reply is a post: opening one makes it the HERO of its own page, with
 * the conversation that led to it above (ancestors, tappable) and its own
 * direct replies below (tappable, each opening as a post in turn — arbitrarily
 * deep). Before this, `/post/:id/thread/:replyId` still rendered the ORIGINAL
 * post as the hero and demoted the reply to a small row, so a reply-to-a-reply
 * had nowhere to live and looked like it "didn't show" (client 2026-08-05).
 */
interface ReplyThreadViewProps {
  postId: string;
  replyId: string;
}

function adapt(r: ApiReply): Reply {
  return {
    id: r.id,
    postId: r.postId,
    parentReplyId: r.parentReplyId ?? undefined,
    userId: r.userId,
    authorName: r.authorName,
    authorHandle: r.authorHandle,
    authorAvatar: r.authorAvatar,
    content: r.content,
    timestamp: r.timestamp,
    likes: r.likes,
    reposts: r.reposts,
    shares: 0,
    repliesCount: r.repliesCount ?? 0,
    replies: [],
    isHidden: r.isHidden,
    mentionedUsers: r.mentionedUsers,
    isLiked: r.isLiked,
    isReposted: r.isReposted,
    isSaved: r.isSaved,
  };
}

export function ReplyThreadView({ postId, replyId }: ReplyThreadViewProps) {
  const navigate = useNavigate();
  const { hydrateReplyFlags, getReplyCount } = useReplies();

  const [hero, setHero] = useState<Reply | null>(null);
  // The conversation above this reply: the root post, then every ancestor
  // reply in order (oldest first) — exactly what X shows for context.
  const [ancestors, setAncestors] = useState<Reply[]>([]);
  const [rootPost, setRootPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const focused = adapt(await fetchReply(replyId));
      hydrateReplyFlags({
        id: focused.id,
        isLiked: focused.isLiked,
        isReposted: focused.isReposted,
        isSaved: focused.isSaved,
      });
      setHero(focused);

      // Walk up the parent chain. Depth is small in practice; each hop is a
      // cheap single-row read, and a broken link just shortens the context
      // rather than failing the page.
      const chain: Reply[] = [];
      let cursor = focused.parentReplyId;
      let guard = 0;
      while (cursor && guard < 20) {
        guard += 1;
        try {
          const parent = adapt(await fetchReply(cursor));
          chain.unshift(parent);
          hydrateReplyFlags({
            id: parent.id,
            isLiked: parent.isLiked,
            isReposted: parent.isReposted,
            isSaved: parent.isSaved,
          });
          cursor = parent.parentReplyId;
        } catch {
          break;
        }
      }
      setAncestors(chain);

      try {
        setRootPost(await fetchPost(focused.postId || postId));
      } catch {
        setRootPost(null);
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [replyId, postId, hydrateReplyFlags]);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (failed || !hero) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
        <FeedErrorState
          message="This reply doesn't exist or has been deleted."
          isOffline={false}
          onRetry={() => { void load(); }}
          isRetrying={loading}
        />
      </div>
    );
  }

  // BACK = ONE STEP UP THE CONVERSATION, not "all the way to the feed"
  // (client 2026-08-05). A reply's parent is either another reply or the post.
  const goBack = () => {
    if (hero.parentReplyId) navigate(`/post/${hero.postId}/thread/${hero.parentReplyId}`);
    else navigate(`/post/${hero.postId}`);
  };

  // The SAME component the post page uses — so the reply page is identical
  // chrome: "Post" header, hero, stats row, action bar, collapsed composer and
  // reply rows. Only the hero and the reply bucket differ.
  return (
    <InlinePostDetail
      post={rootPost ?? ({
        id: hero.postId,
        userId: hero.userId,
        authorName: hero.authorName,
        authorHandle: hero.authorHandle,
        authorAvatar: hero.authorAvatar ?? null,
        content: '',
        likes: 0, comments: 0, shares: 0, reposts: 0,
        timestamp: hero.timestamp, hashtags: [],
      } as unknown as Post)}
      heroReply={hero}
      ancestors={[
        ...(rootPost
          ? [{
              id: rootPost.id,
              authorName: rootPost.authorName,
              authorHandle: rootPost.authorHandle,
              authorAvatar: rootPost.authorAvatar,
              content: rootPost.content,
              onOpen: () => navigate(`/post/${rootPost.id}`),
            }]
          : []),
        ...ancestors.map((a) => ({
          id: a.id,
          authorName: a.authorName,
          authorHandle: a.authorHandle,
          authorAvatar: a.authorAvatar,
          content: a.content,
          onOpen: () => navigate(`/post/${a.postId}/thread/${a.id}`),
        })),
      ]}
      onBack={goBack}
      onLike={() => {}}
      onRepost={() => {}}
      onShare={() => {}}
      onComment={() => {}}
    />
  );
}
