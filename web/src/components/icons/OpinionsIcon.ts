import { createLucideIcon } from 'lucide-react';

/**
 * Opinions: an up arrow and a down arrow inside a circle (client design
 * 2026-09-30, same as the Android nav). Built as a lucide icon so it takes the
 * same `className` / `size` / `strokeWidth` props as the rest of the nav.
 */
export const OpinionsIcon = createLucideIcon('Opinions', [
  ['circle', { cx: '12', cy: '12', r: '10', key: 'opinions-ring' }],
  ['path', { d: 'M9.5 17V7', key: 'opinions-up-stem' }],
  ['path', { d: 'm6.5 10 3-3 3 3', key: 'opinions-up-head' }],
  ['path', { d: 'M14.5 7v10', key: 'opinions-down-stem' }],
  ['path', { d: 'm11.5 14 3 3 3-3', key: 'opinions-down-head' }],
]);
