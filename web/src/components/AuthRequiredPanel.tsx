import { useEffect } from 'react';
import { LogIn } from 'lucide-react';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { translateReason } from '@/components/AuthPromptDialog';

/**
 * What a signed-out visitor sees on a page that genuinely needs an account —
 * Messages, Notifications, Settings, Saved, the dashboards.
 *
 * It replaces the old `<Navigate to="/auth" replace />`. A redirect threw away
 * the URL they asked for and dumped them on a full-page form with no
 * explanation; this raises the usual prompt on top of the app shell and
 * **keeps the address bar**, so signing in returns them here (the prompt
 * stashes `lokips_redirect_after_login`).
 *
 * The prompt is dismissible — "Keep browsing" leaves this panel behind, which
 * is why the panel repeats the invitation with its own button rather than
 * relying on the dialog alone.
 */
export function AuthRequiredPanel({
  /** Verb phrase completing "You need an account to …", e.g. `"read your messages"`. */
  reason,
}: {
  reason?: string;
}) {
  const { promptAuth } = useAuthGate();
  const { t } = useLanguage();

  // Prompt immediately — the visitor asked for this page, so the answer
  // shouldn't need a second tap. Re-runs only if the reason changes, i.e. on a
  // genuine navigation to a different gated page.
  useEffect(() => {
    promptAuth(reason);
  }, [promptAuth, reason]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-accent/50">
        <LogIn className="h-6 w-6 text-muted-foreground" />
      </div>
      <h1 className="mb-2 text-2xl font-bold text-foreground">
        {t('auth.login_to_continue', 'Log in to continue')}
      </h1>
      <p className="mb-7 max-w-sm text-muted-foreground">
        {reason
          ? t('auth.need_account_to', 'You need a Lokips account to {reason}.', {
              reason: translateReason(t, reason)!,
            })
          : t('auth.need_account_generic', 'You need a Lokips account to see this page.')}{' '}
        {t('auth.open_without_account', 'The feed, Web Network and search stay open without one.')}
      </p>
      <button
        onClick={() => promptAuth(reason)}
        className="rounded-full bg-primary px-7 py-2.5 font-semibold text-primary-foreground transition-opacity hover:opacity-90"
      >
        {t('auth.login_or_signup', 'Log in or sign up')}
      </button>
    </div>
  );
}
