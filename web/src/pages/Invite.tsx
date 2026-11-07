import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiGet, ApiError } from '@/lib/apiClient';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/seo/home';
import { ROUTE_PATHS } from '@/lib/index';

type Inviter = { firstName: string | null; name: string | null; handle: string; avatarUrl: string | null };

/** The phone's own store goes first (C8), and sign-up on the web for everyone else. */
export function platformOf(userAgent: string): 'ios' | 'android' | 'other' {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  return 'other';
}

const PRIMARY = 'block w-full rounded-xl bg-[#6EC4F8] px-4 py-3 text-center text-sm font-semibold text-[#083048] hover:bg-[#4EB4F3]';
const SECONDARY = 'block w-full rounded-xl border border-[#C3E6F6] bg-white px-4 py-3 text-center text-sm font-semibold text-[#14344C] hover:bg-[#F3FBFE] dark:border-[#22314A] dark:bg-[#111A2B] dark:text-[#E8EEF7]';

/**
 * `lokips.com/invite/{code}`, Refer & User Fest C8. Where a friend lands when the
 * app isn't installed. Apple has no install referrer, so an iPhone has to carry
 * the code across by hand: the app's sign-up has a field for it, and takes the
 * code or this whole link. Google Play passes it along in `referrer`.
 */
export default function Invite() {
  const code = useParams().code ?? '';
  const [inviter, setInviter] = useState<Inviter | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'invalid'>('loading');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    apiGet<{ inviter: Inviter }>(`/invites/${encodeURIComponent(code)}`)
      .then((r) => {
        if (!live) return;
        setInviter(r.inviter);
        setState('ready');
      })
      .catch((err: unknown) => {
        if (!live) return;
        // Only a 404 means the code is wrong. Otherwise the page still works
        // without the name: the code in the address is what matters.
        setState(err instanceof ApiError && err.status === 404 ? 'invalid' : 'ready');
      });
    return () => {
      live = false;
    };
  }, [code]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // No clipboard permission: the code is on screen to select by hand.
    }
  };

  const shell = 'flex min-h-screen items-center justify-center bg-white px-4 py-10 text-[#14344C] dark:bg-[#0B1220] dark:text-[#E8EEF7]';

  if (state === 'loading') return <div className={shell} aria-busy="true" />;

  if (state === 'invalid') {
    return (
      <main className={shell}>
        <div className="w-full max-w-md space-y-6 text-center">
          <h1 className="text-2xl font-semibold">This invite link isn't valid.</h1>
          <a className={PRIMARY} href={ROUTE_PATHS.HOME}>Go to Lokips</a>
        </div>
      </main>
    );
  }

  const first = inviter?.firstName ?? inviter?.name ?? inviter?.handle ?? null;
  const platform = platformOf(navigator.userAgent);
  const appStore = <a key="ios" className={platform === 'android' ? SECONDARY : PRIMARY} href={APP_STORE_URL}>Get it on the App Store</a>;
  const play = (
    <a
      key="android"
      className={platform === 'ios' ? SECONDARY : PRIMARY}
      href={`${PLAY_STORE_URL}&referrer=${encodeURIComponent(`invite=${code}`)}`}
    >
      Get it on Google Play
    </a>
  );
  const web = (
    <a
      key="web"
      className={platform === 'other' ? PRIMARY : SECONDARY}
      href={`/auth?action=signup&invite=${encodeURIComponent(code)}`}
    >
      Sign up on the web
    </a>
  );
  const buttons = platform === 'ios' ? [appStore, play, web] : platform === 'android' ? [play, appStore, web] : [web, appStore, play];

  return (
    <main className={shell}>
      <div className="w-full max-w-md space-y-6 text-center">
        {inviter?.avatarUrl ? (
          <img src={inviter.avatarUrl} alt="" className="mx-auto h-[72px] w-[72px] rounded-full object-cover" />
        ) : first ? (
          <div aria-hidden className="mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#D4F1FC] text-2xl font-semibold text-[#178FC9]">
            {first.charAt(0).toUpperCase()}
          </div>
        ) : null}
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{first ? `Join ${first} on Lokips` : 'Join me on Lokips'}</h1>
          <p className="text-base text-[#4D7390] dark:text-[#9FB0C8]">
            {first
              ? `Sign up with this link and follow ${first} to help them unlock their joining gift.`
              : 'Sign up with this code and follow the friend who invited you.'}
          </p>
        </div>
        {platform !== 'android' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-2xl border border-[#C3E6F6] p-1 pl-3 text-left dark:border-[#22314A]">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#178FC9] dark:text-[#6EC4F8]">Invite code</div>
                <div className="truncate text-sm font-medium">{code}</div>
              </div>
              <button type="button" onClick={copy} className="rounded-xl bg-[#6EC4F8] px-4 py-3 text-sm font-semibold text-[#083048] hover:bg-[#4EB4F3]">
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            {platform === 'ios' && (
              <p className="text-sm text-[#4D7390] dark:text-[#9FB0C8]">Copy your code, then paste it when you sign up.</p>
            )}
          </div>
        )}
        <div className="space-y-3">{buttons}</div>
      </div>
    </main>
  );
}
