const REST = 160;
const PATIENCE = 2500;
let stirredAt = -Infinity;

/** The view is moving. */
export const stirred = () => { stirredAt = performance.now(); };

/** Heavy work waits until the view has come to rest, though not for ever. Gives back what calls it off. */
export function whenCalm(work: () => void, least = 15): () => void {
  const since = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  const ask = () => {
    const now = performance.now(), left = Math.min(stirredAt + REST - now, since + PATIENCE - now);
    if (left > 0) timer = setTimeout(ask, left + 1);
    else work();
  };
  timer = setTimeout(ask, least);
  return () => clearTimeout(timer);
}
