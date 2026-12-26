import { layoutSent, type SentFacts } from './layout.ts';

/** Plans towns away from the page, which stands still for as long as a large one takes. */
self.onmessage = ({ data: { id, facts } }: MessageEvent<{ id: number; facts: SentFacts }>) => {
  try {
    self.postMessage({ id, layout: layoutSent(facts) });
  } catch (cause) {
    self.postMessage({ id, error: String(cause) });
  }
};
