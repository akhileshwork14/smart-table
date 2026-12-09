/** Pure selection logic (no framework imports) so it can be unit-tested on its own. */
export interface Candidate {
  id: string;
  createdAt: number; // stable ordering key, ms since epoch
  load: number;      // active tables right now
}
export interface Cursor {
  id: string;
  createdAt: number;
}

const cmp = (a: { id: string; createdAt: number }, b: { id: string; createdAt: number }) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Lowest active workload wins. Ties use round-robin: among the tied waiters pick the first one
 * AFTER the last-assigned waiter in a stable order, wrapping around, so the same waiter is not
 * picked repeatedly.
 */
export function chooseWaiter(candidates: Candidate[], last: Cursor | null): string | null {
  if (!candidates.length) return null;
  const min = Math.min(...candidates.map((c) => c.load));
  const tied = candidates.filter((c) => c.load === min).sort(cmp);
  if (last) {
    const next = tied.find((c) => cmp(c, last) > 0);
    if (next) return next.id;
  }
  return tied[0].id;
}
