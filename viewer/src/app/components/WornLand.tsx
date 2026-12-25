import { useMemo } from 'react';
import { realmShapes, type Borders } from '../borders.ts';
import { LAND_MARKS, landMarks, type ExportLand, type LandMark } from '../features/land.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { buildRealms, type RegionGrid } from '../territory.ts';

const COLOURS: Record<LandMark, string> = {
  tired: 'rgb(214 142 86)',
  wornOut: 'rgb(158 62 26)',
  bare: 'rgb(238 206 104)',
  both: 'rgb(84 42 30)',
};

/** Country whose fields are tired or whose woods are cut, in the shapes the realms are drawn with. */
export function WornLand({ land, year, grid, borders }: {
  land: ExportLand; year: number; grid: RegionGrid; borders: Borders | null | undefined;
}) {
  const shapes = useMemo(() => {
    const marks = landMarks(land, year), order = [...LAND_MARKS];
    return borders ? realmShapes(borders, grid, marks, order) : borders === null ? buildRealms(grid, marks, order) : [];
  }, [land, year, grid, borders]);
  return shapes.map(({ civilizationId: mark, fill }) => (
    <path key={mark} d={fill} fillRule="evenodd" fill={COLOURS[mark as LandMark]} fillOpacity={0.65} className="pointer-events-none" />
  ));
}

export function WornLandKey() {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'land', key);
  return (
    <div className="mt-2 text-xs text-[var(--ink-soft)]">
      <p className="flex flex-wrap gap-x-4">
        {LAND_MARKS.map(mark => (
          <span key={mark}>
            <i className="mr-1.5 inline-block h-2.5 w-3.5" style={{ background: COLOURS[mark] }} />{tr(`mark.${mark}`)}
          </span>
        ))}
      </p>
      <p className="mt-1 text-[var(--ink-faint)]">{tr('layerNote')}</p>
    </div>
  );
}
