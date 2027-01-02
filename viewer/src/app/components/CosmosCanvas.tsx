import { useMemo } from 'react';
import { COSMOS_PACE } from '../cosmicStages';
import type { Cosmic } from '../cosmos';
import { SceneCanvas, type Placed } from './SceneCanvas';

const START = { pace: COSMOS_PACE };

/** The universe behind the words, up to our star. It can start before `cosmic` is known. */
export function CosmosCanvas({ cosmic, ...placed }: Placed & { cosmic?: Cosmic }) {
  const galaxy = cosmic?.galaxy, star = cosmic?.star;
  const news = useMemo(() => galaxy && star && { type: 'galaxy', cosmic: { galaxy, star } }, [galaxy, star]);
  return (
    <SceneCanvas
      {...placed}
      open={() => new Worker(new URL('./cosmosWorker.ts', import.meta.url), { type: 'module' })}
      start={START}
      news={news}
    />
  );
}
