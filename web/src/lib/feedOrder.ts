/**
 * The social feed renders the server's batch in the order it arrived:
 * followed accounts → trending topics → everyone else (and, after the
 * "N new posts" pill, the new posts ahead of all that). Re-sorting it on the
 * client — newest first, as the Social page once did — scatters those phases,
 * so the only thing done here is dropping a repeated id (first copy wins). The
 * viewer's own just-created post stays on top because `addPost` prepends it.
 */
export function dedupeFeedPosts<T extends { id: string }>(posts: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const p of posts) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}
