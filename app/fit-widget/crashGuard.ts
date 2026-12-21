// app/fit-widget/crashGuard.ts
// iOS closes a tab that runs out of memory and reloads it, with no event the page can catch (WebKit bug 300782). A flag
// kept in sessionStorage while the widget is on screen, and cleared when the shopper leaves, hides the page or the
// widget goes away, tells the next load that the last one was closed under her: that load draws lighter
// (crashedBefore) so it does not crash again, and the last actions are kept for the founder's phone test (?debug=1).
// Known gap: a tab duplicated by the browser copies sessionStorage, so it may be read as a crash once (lighter drawing
// for that tab only).
const ALIVE = 'fitah.widget.alive', LAST = 'fitah.widget.lastCrash';
const trail: string[] = [];
let read = false, crashed = false;

const safe = <T,>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };

function init() {
  if (read || typeof window === 'undefined') return;
  read = true;
  const prev = safe(() => sessionStorage.getItem(ALIVE), null);
  crashed = prev !== null;
  if (crashed) safe(() => localStorage.setItem(LAST, JSON.stringify({ at: new Date().toISOString(), trail: JSON.parse(prev!) })), undefined);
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

/** one line in the action trail (kept: the last 30) */
export function note(s: string) {
  trail.push(`${(performance.now() / 1000).toFixed(1)}s ${s}`); if (trail.length > 60) trail.splice(0, 30);
}

/** the last recorded crash on this device, for the debug panel */
export function lastCrash(): { at: string; trail: string[] } | null {
  return safe(() => JSON.parse(localStorage.getItem(LAST) ?? 'null'), null);
}
