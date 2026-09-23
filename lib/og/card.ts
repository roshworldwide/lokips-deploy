import * as React from 'react';
import type { OgEntity } from './api.js';
import { LOKIPS_LOGO_DATA_URI } from './logo.js';

// No JSX here on purpose: files under /api are built by Vercel's zero-config
// Node/Edge function bundler, which — unlike a Next.js project — isn't
// guaranteed to have a JSX/TSX transform configured. React.createElement
// needs no transform at all, so this works regardless of that config.
const h = React.createElement;

const BRAND = {
  bgFrom: '#0B1020',
  bgTo: '#171B3A',
  primary: '#6C63FF', // approximates the app's oklch(0.55 0.18 260) indigo primary in sRGB
  primaryText: '#FFFFFF',
  text: '#F4F5FA',
  subtext: '#A7ACC7',
  chipBg: 'rgba(255,255,255,0.08)',
  chipBorder: 'rgba(255,255,255,0.16)',
};

const CARD_W = 1200;
const CARD_H = 630;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

function Chip(text: string) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        padding: '8px 18px',
        borderRadius: 999,
        background: BRAND.chipBg,
        border: `1px solid ${BRAND.chipBorder}`,
        color: BRAND.subtext,
        fontSize: 22,
      },
    },
    text,
  );
}

/**
 * Small brand watermark pinned to the bottom-left of every generated card
 * (real entity or fallback) — the app logo, so a shared preview always reads
 * as "this is Lokips" even when the crawler/chat client hides the site name
 * or link URL next to the image (client requirement 2026-08-15).
 */
function Watermark() {
  return h(
    'div',
    {
      style: {
        position: 'absolute',
        left: 72,
        bottom: 56,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      },
    },
    h('img', {
      src: LOKIPS_LOGO_DATA_URI,
      width: 40,
      height: 40,
      style: { width: 40, height: 40, borderRadius: 10, objectFit: 'cover' },
    }),
    h(
      'div',
      { style: { display: 'flex', fontSize: 24, fontWeight: 700, color: BRAND.text } },
      'Lokips',
    ),
  );
}

function Avatar(entity: OgEntity, rounded: boolean) {
  const size = 220;
  const shape = { width: size, height: size, borderRadius: rounded ? size : 28 };
  if (entity.image) {
    return h('img', {
      src: entity.image,
      width: size,
      height: size,
      style: {
        ...shape,
        objectFit: 'cover',
        border: `4px solid ${BRAND.chipBorder}`,
      },
    });
  }
  return h(
    'div',
    {
      style: {
        ...shape,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: BRAND.primary,
        color: BRAND.primaryText,
        fontSize: 84,
        fontWeight: 700,
        border: `4px solid ${BRAND.chipBorder}`,
      },
    },
    initials(entity.title),
  );
}

/** The 1200×630 preview card for a real entity (profile/post/tool/club). */
export function buildEntityCard(entity: OgEntity) {
  const rounded = entity.kind === 'profile';
  return h(
    'div',
    {
      style: {
        position: 'relative',
        width: CARD_W,
        height: CARD_H,
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 72,
        background: `linear-gradient(135deg, ${BRAND.bgFrom} 0%, ${BRAND.bgTo} 100%)`,
        fontFamily: 'sans-serif',
      },
    },
    // Left: text content
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', maxWidth: 700 } },
      entity.badge
        ? h(
            'div',
            { style: { display: 'flex', marginBottom: 24 } },
            Chip(entity.badge),
          )
        : null,
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: 60,
            fontWeight: 800,
            color: BRAND.text,
            lineHeight: 1.15,
            marginBottom: 20,
            maxHeight: 220,
            overflow: 'hidden',
          },
        },
        entity.title,
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: 28,
            color: BRAND.subtext,
            lineHeight: 1.45,
            maxHeight: 130,
            overflow: 'hidden',
          },
        },
        entity.description,
      ),
      entity.stats && entity.stats.length > 0
        ? h(
            'div',
            { style: { display: 'flex', gap: 16, marginTop: 36 } },
            ...entity.stats.map((s) => Chip(`${s.value} ${s.label}`)),
          )
        : null,
    ),
    // Right: avatar/thumbnail
    Avatar(entity, rounded),
    Watermark(),
  );
}

/** Generic branded card used when the entity can't be found or fetch fails. */
export function buildFallbackCard() {
  return h(
    'div',
    {
      style: {
        width: CARD_W,
        height: CARD_H,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: `linear-gradient(135deg, ${BRAND.bgFrom} 0%, ${BRAND.bgTo} 100%)`,
        fontFamily: 'sans-serif',
      },
    },
    h('img', {
      src: LOKIPS_LOGO_DATA_URI,
      width: 120,
      height: 120,
      style: { width: 120, height: 120, borderRadius: 28, objectFit: 'cover', marginBottom: 28 },
    }),
    h(
      'div',
      {
        style: {
          display: 'flex',
          fontSize: 88,
          fontWeight: 800,
          color: BRAND.text,
          marginBottom: 16,
        },
      },
      'Lokips',
    ),
    h(
      'div',
      { style: { display: 'flex', fontSize: 30, color: BRAND.subtext } },
      'The web network for builders',
    ),
  );
}

export const OG_IMAGE_SIZE = { width: CARD_W, height: CARD_H };
