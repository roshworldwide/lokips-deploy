import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

/**
 * `reason` is a verb phrase the caller passes ("read your messages"), dropped
 * into a sentence. Each one is its own key, looked up by a slug of the
 * English with the English itself as the fallback — so a reason added later
 * still reads correctly until someone translates it, instead of rendering a
 * humanized key.
 */
export function translateReason(
  t: (key: string, fallback?: string) => string,
  reason?: string | null,
): string | undefined {
  if (!reason) return undefined;
  return t('auth.reason_' + reason.replace(/[^a-zA-Z]+/g, '_').toLowerCase(), reason);
}


/**
 * The "you need an account for that" prompt.
 *
 * Shown by `AuthGateContext` the instant a signed-out visitor taps something
 * beyond the public feed. Both buttons stash the current path first, so landing
 * back here after signing in is automatic (`navigateAfterAuth` in `pages/Auth.tsx`
 * reads `lokips_redirect_after_login`).
 *
 * Built from the Radix primitives rather than `ui/dialog`'s `DialogContent`,
 * and the class names dodge a few substrings on purpose — both because of the
 * legacy element CSS described in `context/web.md`:
 *
 *   - `DialogContent` bakes in `z-50`, which renders UNDER XLayout's phone top
 *     bar (`header` gets `z-index: 1000 !important` at ≤768px). The scrim and
 *     card sit at 1010/1011 instead.
 *   - At ≤640px any class containing `overlay` is forced to `z-index: 2999`,
 *     which would bury the card under its own scrim — hence `lk-auth-scrim`,
 *     not `…-overlay`. Same reason the card avoids `modal`/`dialog` substrings.
 *   - `lk-reset` opts the subtree out of the global `!important` button/heading
 *     restyling so these two buttons keep their shape.
 *
 * `role="dialog"` still makes the card a bottom sheet at ≤640px (that rule
 * matches on the role, which we can't opt out of) — which is the right phone
 * presentation here, so it's left alone rather than escaped with `.lk-vv`.
 */
export function AuthPromptDialog({
  open,
  reason,
  onOpenChange,
}: {
  open: boolean;
  /** Verb phrase completing "Log in to …", e.g. `"like posts"`. */
  reason?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  /** Remember where they were so auth can send them back. */
  const go = (action: 'login' | 'signup') => {
    try {
      const dest = window.location.pathname + window.location.search;
      if (dest && !dest.startsWith('/auth')) {
        sessionStorage.setItem('lokips_redirect_after_login', dest);
      }
    } catch {
      /* private mode — they just land on /social instead */
    }
    onOpenChange(false);
    navigate(`/auth?action=${action}`);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="lk-auth-scrim fixed inset-0 z-[1010] bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          className="lk-reset lk-auth-card fixed z-[1011] left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-background p-6 shadow-2xl focus:outline-none"
        >
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute right-3 top-3 rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>

          <div className="mb-5 flex flex-col items-center text-center">
            <div className="mb-4 h-14 w-14 overflow-hidden rounded-full">
              <img
                src="/lokips-logo.jpg"
                alt="Lokips"
                className="h-full w-full scale-110 object-cover"
              />
            </div>
            <DialogPrimitive.Title className="text-xl font-bold leading-snug">
              {t('auth.join_to_continue', 'Join Lokips to continue')}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 text-sm leading-normal text-muted-foreground">
              {reason
                ? t(
                    'auth.need_account_free',
                    'You need an account to {reason}. Browsing the feed stays free.',
                    { reason: translateReason(t, reason)! },
                  )
                : t(
                    'auth.need_account_generic_free',
                    'You need an account for that. Browsing the feed stays free.',
                  )}
            </DialogPrimitive.Description>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              onClick={() => go('signup')}
              className="w-full rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t('auth.create_account_short', 'Create account')}
            </button>
            <button
              onClick={() => go('login')}
              className="w-full rounded-full border border-border px-6 py-3 font-semibold transition-colors hover:bg-accent/50"
            >
              {t('auth.login', 'Log in')}
            </button>
            <button
              onClick={() => onOpenChange(false)}
              className="w-full px-6 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {t('auth.keep_browsing', 'Keep browsing')}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
