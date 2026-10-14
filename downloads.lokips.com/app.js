/*
 * Lokips Downloads — page runtime.
 *
 * Everything the page shows comes from window.LOKIPS_RELEASE (config.js), which
 * stays the single source of truth. This file only binds that data to the DOM
 * and resolves the store short-links (/android and /ios forward here as
 * ?to=android|ios, see netlify.toml).
 *
 * No dependencies, no network calls.
 */
(function () {
  'use strict';

  var R = window.LOKIPS_RELEASE;
  if (!R) return;

  var $ = function (id) { return document.getElementById(id); };

  var setText = function (id, value) {
    var el = $(id);
    if (el && value != null) el.textContent = value;
  };

  var setHref = function (id, url) {
    var el = $(id);
    if (el && url) el.href = url;
  };

  /* ---------------- formatting ----------------------------------------- */

  // Binary megabytes, which is what Android reports in the install sheet.
  function formatBytes(bytes) {
    if (!bytes) return '—';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  // 'YYYY-MM-DD' -> '31 Jul 2025'. Parsed as UTC so the displayed date does not
  // slip a day for visitors west of Greenwich.
  function formatDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso + 'T00:00:00Z');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  }

  /* ---------------- store short-links ----------------------------------- */
  /*
   * Keeping the destination in config.js means a store launch is a one-line
   * edit in one file: set the URL and the short link starts resolving to it.
   * Until then the visitor lands on this page rather than a dead listing.
   */
  var forwardTo = new URLSearchParams(window.location.search).get('to');
  var forwardTargets = {
    android: R.stores.play,
    play: R.stores.play,
    ios: R.stores.appStore,
    appstore: R.stores.appStore,
    apk: R.apk.url,
    web: R.stores.web,
  };

  if (forwardTo) {
    var target = forwardTargets[forwardTo.toLowerCase()];
    if (target) {
      window.location.replace(target);
      return; // Stop binding; we are leaving the page.
    }
  }

  /* ---------------- release data ---------------------------------------- */

  setText('build-chip', [
    'v' + R.version,
    formatBytes(R.apk.bytes),
    R.apk.minAndroid,
  ].join('  ·  '));

  setText('channel', R.channel);
  setText('filename', R.apk.filename);
  setText('released', formatDate(R.releasedOn));
  setText('requires', R.apk.minAndroid);
  setText('abis', R.apk.abis);

  // The download attribute names the saved file after the release rather than
  // the generic 'lokips-latest.apk' path, so a Downloads folder stays readable
  // across versions.
  var apkBtn = $('apk-btn');
  if (apkBtn) {
    apkBtn.href = R.apk.url;
    apkBtn.setAttribute('download', R.apk.filename);
  }

  setHref('nav-site', R.stores.web);
  setHref('web-btn', R.stores.web);

  /* ---------------- platform availability -------------------------------- */
  /*
   * A store stays inert until its URL exists in config.js. Locked rows are
   * plain text with no href and no interactive role, so nothing about them
   * reads as a working button — to a pointer or to a screen reader.
   */
  function openStore(statId, stateId, url, label) {
    var stat = $(statId);
    var state = $(stateId);
    if (!stat || !url) return;

    var link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener';
    link.className = stat.className + ' is-live';
    link.innerHTML = stat.innerHTML;
    stat.parentNode.replaceChild(link, stat);

    var newState = link.querySelector('.stat-state');
    if (newState) newState.textContent = label || 'Available';
  }

  openStore('play-stat', 'play-state', R.stores.play);
  openStore('ios-stat', 'ios-state', R.stores.appStore);
})();
