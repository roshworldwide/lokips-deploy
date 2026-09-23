import { Navigate, useParams } from 'react-router-dom';

/**
 * Twitter/Instagram-style short link: /@username → /profile/username.
 *
 * React Router v6 can't match a literal prefix glued onto a dynamic segment
 * (a route path of "/@:username" never matches — v6 dropped path-to-regexp's
 * partial-segment support, each segment is either fully static or fully
 * dynamic). So this is mounted as the catch-all single-segment route
 * "/:handle" instead, and does the "@" check itself. Static sibling routes
 * (/settings, /messages, …) still win their own matches — v6 ranks by
 * specificity, not declaration order, so a literal segment always outranks
 * this dynamic one.
 *
 * Anything that isn't an "@handle" falls through to the normal 404 route.
 */
export function AtHandleRedirect() {
  const { handle } = useParams<{ handle: string }>();
  if (handle && handle.startsWith('@') && handle.length > 1) {
    return <Navigate to={`/profile/${encodeURIComponent(handle.slice(1))}`} replace />;
  }
  return <Navigate to="/not-found" replace />;
}

/** /u/username → /profile/username (older share-menu format, kept working). */
export function UsernameRedirect() {
  const { username } = useParams<{ username: string }>();
  return <Navigate to={`/profile/${encodeURIComponent(username ?? '')}`} replace />;
}
