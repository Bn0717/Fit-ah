// app/fit-widget/crashGuard.ts
// iOS closes a tab that runs out of memory and reloads it, with no event the page can catch (WebKit bug 300782). A flag
// kept in sessionStorage while the widget is on screen, and cleared when the shopper leaves, hides the page or the
// widget goes away, tells the next load that the last one was closed under her: that load draws lighter
// (crashedBefore) so it does not crash again, and the last actions are kept for the founder's phone test (?debug=1).
// Known gap: a tab duplicated by the browser copies sessionStorage, so it may be read as a crash once (lighter drawing
// for that tab only).
const ALIVE = 'fitah.widget.alive', LAST = 'fitah.widget.lastCrash', LITE = 'fitah.widget.lite';
const trail: string[] = [];
let read = false, crashed = false;

const safe = <T,>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };

function init() {
  if (read || typeof window === 'undefined') return;
  read = true;
  const prev = safe(() => sessionStorage.getItem(ALIVE), null);
  // a reload asked by a "paused" card counts too: that load draws lighter as well
  const lite = safe(() => sessionStorage.getItem(LITE), null); safe(() => sessionStorage.removeItem(LITE), undefined);
  crashed = prev !== null || lite !== null;
  const was = prev ?? lite;   // the actions before the kill, or before the paused card's reload
  if (crashed) safe(() => localStorage.setItem(LAST, JSON.stringify({ at: new Date().toISOString(),
    trail: was !== null ? safe(() => JSON.parse(was), []) : [] })), undefined);
}

/** true when the previous load in this tab was closed while the widget was on screen (an out-of-memory kill) */
export function crashedBefore() { init(); return crashed; }

/** watch while the widget is mounted; returns the stop for unmount */
export function startGuard(): () => void {
  init();
  const mark = () => safe(() => sessionStorage.setItem(ALIVE, JSON.stringify(trail.slice(-30))), undefined);
  const clear = () => safe(() => sessionStorage.removeItem(ALIVE), undefined);
  // a hidden page may be closed by the system for good reasons: only a kill while she is looking counts
  const vis = () => (document.visibilityState === 'hidden' ? clear() : mark());
  vis();   // armed only while the page is seen (a page loaded or reloaded in the background is not watched)
  addEventListener('pagehide', clear); addEventListener('pageshow', vis); document.addEventListener('visibilitychange', vis);
  const id = setInterval(() => { if (document.visibilityState === 'visible') mark(); }, 2000);
  return () => { clearInterval(id); removeEventListener('pagehide', clear); removeEventListener('pageshow', vis); document.removeEventListener('visibilitychange', vis); clear(); };
}

/** reload this page drawing lighter (the phone took the 3D drawing away: do not go back to the same load) */
export function reloadLighter() {
  note('reload asked (paused card)'); safe(() => sessionStorage.setItem(LITE, JSON.stringify(trail.slice(-30))), undefined);
  dispatchEvent(new Event('fitah-before-reload'));   // the page saves what the shopper typed
  location.reload();
}

/** one line in the action trail (kept: the last 30) */
export function note(s: string) {
  trail.push(`${(performance.now() / 1000).toFixed(1)}s ${s}`); if (trail.length > 60) trail.splice(0, 30);
}

/** the last recorded crash on this device, for the debug panel */
export function lastCrash(): { at: string; trail: string[] } | null {
  const v = safe(() => JSON.parse(localStorage.getItem(LAST) ?? 'null'), null);
  return v && typeof v.at === 'string' ? { at: v.at, trail: Array.isArray(v.trail) ? v.trail.map(String) : [] } : null;
}
