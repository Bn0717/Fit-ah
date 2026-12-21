// app/fit-widget/crashGuard.ts
// iOS closes a tab that runs out of memory and reloads it, with no event the page can catch (WebKit bug 300782). A flag
// kept in sessionStorage while the page is open, and cleared when the shopper leaves or hides it, tells the next load
// that the last one was closed under her: that load draws lighter (crashedBefore) so it does not crash again, and the
// last actions are kept for the founder's phone test (?debug=1 shows them).
const ALIVE = 'fitah.widget.alive', LAST = 'fitah.widget.lastCrash';
const trail: string[] = [];
let started = false, crashed = false;

const safe = <T,>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };

/** true when the previous load in this tab was closed without the shopper leaving (an out-of-memory kill) */
export function crashedBefore() { start(); return crashed; }

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const prev = safe(() => sessionStorage.getItem(ALIVE), null);
  crashed = prev !== null;
  if (crashed) safe(() => localStorage.setItem(LAST, JSON.stringify({ at: new Date().toISOString(), trail: JSON.parse(prev!) })), undefined);
  const mark = () => safe(() => sessionStorage.setItem(ALIVE, JSON.stringify(trail.slice(-30))), undefined);
  const clear = () => safe(() => sessionStorage.removeItem(ALIVE), undefined);
  mark();
  addEventListener('pagehide', clear);
  // a hidden tab may be closed by the system for good reasons: only a kill while she is looking counts
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? clear() : mark()));
  setInterval(() => { if (document.visibilityState === 'visible') mark(); }, 2000);
}

/** one line in the action trail (kept: the last 30) */
export function note(s: string) {
  start(); trail.push(`${(performance.now() / 1000).toFixed(1)}s ${s}`); if (trail.length > 60) trail.splice(0, 30);
}

/** the last recorded crash on this device, for the debug panel */
export function lastCrash(): { at: string; trail: string[] } | null {
  return safe(() => JSON.parse(localStorage.getItem(LAST) ?? 'null'), null);
}
