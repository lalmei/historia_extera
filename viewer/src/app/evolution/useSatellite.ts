import { useEffect, useMemo, useState } from 'react';
import type { Surface } from '../planetMap';
import { iceField, paintIce, type IceField } from './satellite.ts';
import type { PlanetTerrain, SpaceView } from './terrain.ts';

type Loaded = { terrain: PlanetTerrain; view: SpaceView; field: IceField };

function canvas(width: number, height: number) {
  const made = document.createElement('canvas');
  made.width = width;
  made.height = height;
  return made;
}

/** The planet from space under the ice of the moment. Drawn only once it is wanted. */
export function useSatellite(
  terrain: PlanetTerrain, wanted: boolean, depth: number, clouds: boolean, round: boolean,
): { surface?: Surface; failed: boolean } {
  const [loaded, setLoaded] = useState<Loaded>();
  const [failed, setFailed] = useState(false);
  const ready = loaded?.terrain === terrain ? loaded : undefined;

  useEffect(() => {
    if (!wanted || ready) return;
    let live = true;
    setFailed(false);
    Promise.resolve(terrain.space?.()).then((view) => {
      if (!live) return;
      if (!view) throw new Error('No picture from space');
      setLoaded({ terrain, view, field: iceField(terrain, view) });
    }).catch((cause) => {
      console.error(cause);
      if (live) setFailed(true);
    });
    return () => { live = false; };
  }, [terrain, wanted, ready]);

  const painted = useMemo(() => {
    if (!ready || !wanted) return;
    const { view: { w, h, pixels }, field } = ready;
    const surface = canvas(w, h), sea = canvas(w, h);
    const image = new ImageData(w, h), glint = new ImageData(w, h);
    paintIce(pixels, field, depth, image.data);
    // The sun glints on open water, not on ice.
    for (let i = 0; i < w * h; i++) {
      glint.data[4 * i + 3] = 255;
      if (field.ocean[i] && field.onset[i] + 0.05 > depth) glint.data.fill(255, 4 * i, 4 * i + 3);
    }
    surface.getContext('2d')!.putImageData(image, 0, 0);
    sea.getContext('2d')!.putImageData(glint, 0, 0);
    return { surface, sea };
  }, [ready, wanted, depth]);

  const surface = useMemo(() => {
    const cover = clouds ? ready?.view.clouds : undefined;
    if (!painted || !cover) return painted;
    // The globe draws clouds that drift. The flat map has one still picture of them.
    if (round) return { ...painted, clouds: cover };
    const { width, height } = painted.surface;
    const over = canvas(width, height), ctx = over.getContext('2d')!;
    ctx.drawImage(painted.surface, 0, 0);
    ctx.drawImage(cover.picture(), 0, 0, width, height);
    return { surface: over };
  }, [painted, ready, clouds, round]);

  return { surface, failed };
}
