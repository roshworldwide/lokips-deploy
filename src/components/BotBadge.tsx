import { cn } from '@/lib/utils';

/**
 * BotBadge — the pill shown after an automated (bot) account's name.
 *
 * The backend only sends isBot / authorIsBot / actorIsBot (plus the label)
 * while bot_settings.show_bot_badge is on, so the badge renders iff that flag
 * is true — never inferred from anything else. Wording comes from
 * bot_settings.badge_label; "Automated" is only the fallback for an empty
 * label. Same pill on iOS (BotBadge.swift) and Android (BotBadge composable).
 *
 * Renders a <span> (not ui/Badge's <div>) so it can sit inside a <p>.
 */
export const BOT_BADGE_FALLBACK_LABEL = 'Automated';

function botBadgeText(label?: string | null): string {
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed || BOT_BADGE_FALLBACK_LABEL;
}

export function BotBadge({
  isBot,
  label,
  size = 'sm',
  tone = 'theme',
  className,
}: {
  isBot?: boolean | null;
  label?: string | null;
  size?: 'sm' | 'lg';
  /** 'light' is for the pages drawn on a fixed white palette (Messages, Settings). */
  tone?: 'theme' | 'light';
  className?: string;
}) {
  if (isBot !== true) return null;
  const text = botBadgeText(label);
  const sizing = size === 'lg' ? 'text-[11px] px-2 py-0.5' : 'text-[10px] px-1.5 py-0';
  const colours = tone === 'light' ? 'bg-[#EFF3F4] text-[#536471]' : 'bg-muted text-muted-foreground';
  return (
    <span
      className={cn(
        'bot-badge inline-flex items-center flex-shrink-0 whitespace-nowrap rounded-full font-semibold leading-4 align-middle',
        colours,
        sizing,
        className,
      )}
      title={`${text} account`}
      data-testid="bot-badge"
    >
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{`${text} account`}</span>
    </span>
  );
}
