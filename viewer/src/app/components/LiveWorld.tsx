import { useEffect, useMemo, useState } from 'react';
import { PlanetGlobe } from '../evolution/PlanetGlobe';
import type { PlanetTerrain } from '../evolution/terrain';
import { readLand, type Run } from '../generate';
import { translateIn } from '../i18n/translations.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { landTerrain, townMarkers } from '../runProgress';

/** The world a run has made so far, on the globe the reader will find it on afterwards. */
export function LiveWorld({ run, terrain }: { run: Run; terrain?: PlanetTerrain }) {
  const { language } = useLanguage();
  const [land, setLand] = useState<PlanetTerrain>();
  const wanted = !terrain && Boolean(run.hasLand);

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    // Without it the figures still tell the story, so failing to draw is not worth an error.
    readLand(run.id)
      .then((raster) => live && setLand(landTerrain(raster)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, run.id]);

  const markers = useMemo(() => townMarkers(run.towns ?? []), [run.towns]);
  const ground = terrain ?? land;
  // Turned towards the first people once, and after that left where the reader puts it.
  const [first, setFirst] = useState<{ x: number; y: number }>();
  useEffect(() => {
    if (!first && markers.length > 0) setFirst(markers.find((town) => town.ring) ?? markers[0]);
  }, [first, markers]);

  return (
    <div className="flex h-72 min-w-0 flex-col sm:h-96 lg:h-auto lg:min-h-96">
      {ground ? (
        <>
          <PlanetGlobe terrain={ground} markers={markers} focus={first} />
          <p className="pt-2 text-center text-xs text-[var(--ink-faint)]">
            {translateIn(language, 'runProgress', 'world.hint')}
          </p>
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-4 text-sm text-[var(--ink-faint)]">
          <div className="aspect-square h-3/5 rounded-full bg-[var(--surface-container)] motion-safe:animate-pulse" />
          {translateIn(language, 'runProgress', 'world.forming')}
        </div>
      )}
    </div>
  );
}
