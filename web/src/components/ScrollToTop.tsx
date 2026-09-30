import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export function ScrollToTop(): null {
  const { pathname } = useLocation();

  useEffect(() => {
    // Scroll to top when route changes. `window` is a no-op most of the time
    // — actual page content scrolls inside XLayout's #main-scroll-container,
    // not the window — so reset that too.
    window.scrollTo(0, 0);
    const container = document.getElementById('main-scroll-container');
    if (container) container.scrollTop = 0;

    // Safety net: Radix (Dialog/AlertDialog/DropdownMenu/Select/Popover with
    // modal behavior) locks scrolling by stamping `data-scroll-locked` on
    // <body>, which injects `overflow: hidden !important` + `overscroll-
    // behavior: contain` — this makes EVERY scroll container on the page look
    // completely frozen (no movement, no bounce), not just the modal's own.
    // The lock is reference-counted and normally cleared by Radix's own
    // unmount cleanup, but if a modal closes via an unusual path (e.g. a
    // programmatic `navigate()` fired while it's still animating out) the
    // matching decrement can be skipped, leaving the whole app stuck locked
    // until a full reload. A fresh route should never legitimately inherit a
    // scroll lock from the page you just left, so clear it defensively here.
    if (document.body.hasAttribute('data-scroll-locked')) {
      document.body.removeAttribute('data-scroll-locked');
    }
  }, [pathname]);

  return null;
}