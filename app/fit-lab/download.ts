// app/fit-lab/download.ts
// Small JSON downloads that survive a network blip (fitting room and shop widget).
/** A download asked again after 1, 3 and 9 seconds before it counts as failed. A missing file (404) is an answer, not a failure. */
export async function again<T>(ask: () => Promise<T>, waits = [1000, 3000, 9000]): Promise<T> {
  for (const ms of waits) { try { return await ask(); } catch (e) { if (e instanceof Missing) throw e; await new Promise(r => setTimeout(r, ms)); } }
  return ask();
}
export class Missing extends Error {}
export const json = (u: string) => again(() => fetch(u).then(r => { if (r.status === 404) throw new Missing(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); }));
/** A size without a file was not simulated: null. */
export const fit = (u: string) => json(u).catch(e => { if (e instanceof Missing) return null; throw e; });
