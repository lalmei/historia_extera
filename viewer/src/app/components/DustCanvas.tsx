import { PLATE_START } from '../evolution/planet';
import type { DustSystem } from './dustScene';
import { SceneCanvas, type Placed } from './SceneCanvas';

/** The dust behind the words, settling where `slot` is. Before its first stage it is only a star. */
export function DustCanvas({ seed, system, ...placed }: Placed & {
  /** Which plates its land comes from. */
  seed: number;
  system: DustSystem;
}) {
  return (
    <SceneCanvas
      {...placed}
      open={() => new Worker(new URL('./dustWorker.ts', import.meta.url), { type: 'module' })}
      start={{ system }}
      onStart={(send) => {
        const laying = new Worker(import.meta.env.BASE_URL + 'orogen/historia-start.js', { type: 'module' });
        laying.onerror = placed.onFail;
        laying.onmessage = ({ data }) => {
          send({ type: 'land', land: data }, [data.level.buffer]);
          laying.terminate();
        };
        laying.postMessage({ seed, ...PLATE_START });
        return () => laying.terminate();
      }}
    />
  );
}
