import type { ReactNode } from 'react';

/**
 * Facts on the left, the chronicle beside them.
 *
 * <b>A chronicle stacked underneath the panels is unreadable in practice:</b> the reader has
 * scrolled past every fact by the time they reach the events that explain them, and has to
 * scroll back to check a name. Side by side, the year in the chronicle and the panel it refers
 * to are on screen together. Below xl there is no room for two columns, so it falls back to the
 * old stacked order — which is why the chronicle is still last in the DOM.
 */
export function EntityColumns({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  // Nothing to put beside the facts (a culture with no events of its own): don't narrow the
  // column for an empty gutter.
  if (!aside) {
    return <div className="space-y-5">{children}</div>;
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.28fr)_minmax(24rem,0.92fr)] xl:items-start">
      <div className="min-w-0 space-y-5">{children}</div>
      <div className="min-w-0">{aside}</div>
    </div>
  );
}
