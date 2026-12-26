import { chronicleShare } from '../early.ts';
import { originsOf } from '../ancestry.ts';
import { useEffect, useMemo, useState } from 'react';
import { FormationStory } from '../components/Formation';
import { SharedGlobe } from '../components/globeSession';
import { homesOf } from '../evolution/cradles';
import { Evolution } from '../evolution/Evolution';
import { evolutionText } from '../evolution/labels';
import { archiveParams } from '../evolution/planet';
import { SavedPlanet } from '../evolution/SavedPlanet';
import { systemSky } from '../evolution/systemSky';
import type { StoneInheritance } from '../evolution/stoneInheritance';
import type { PlanetTerrain } from '../evolution/terrain';
import { birthOf } from '../formation';
import { useLanguage } from '../i18n/LanguageProvider';
import { companionName } from '../planetMap';
import { ERAS, eraHref, type Era } from '../router';
import type { World } from '../store';
import { WorldMap } from './WorldMap';

type Props = Omit<React.ComponentProps<typeof WorldMap>, 'active'> & { era: Era };

/** One planet in four eras: its birth, how its land formed, who first lived on it, and what was recorded. */
export function MapPage({ era: asked, ...map }: Props) {
  const { language } = useLanguage(), tr = evolutionText(language);
  const archive = companionName(map.source, location.href);
  const recipe = archive ? archiveParams(archive) : undefined;
  const birth = useMemo(() => birthOf(map.world.export.world), [map.world]);
  const era = recipe && (asked !== 'birth' || birth) ? asked : 'history';
  // An era is loaded when it is first opened and kept from then on. The planet file is over
  // a hundred megabytes, so neither view may fetch it on the other's behalf.
  const [opened, setOpened] = useState({ birth: false, planet: false, history: false });
  const kind = era === 'prehistory' ? 'planet' : era;
  const showing = { ...opened, [kind]: true };
  useEffect(() => setOpened(was => was[kind] ? was : { ...was, [kind]: true }), [kind]);
  const homes = useMemo(() => homesOf(map.world.export), [map.world]);
  const { world, meta } = map.world.export;
  const sky = useMemo(() => {
    // Exports from before the cosmology have no sky to show.
    const c = showing.planet ? world.cosmology : undefined;
    return c && systemSky(c.galaxy, meta.seed, {
      class: c.starClass, radiusSolar: c.starRadiusSolar, luminositySolar: c.luminositySolar,
    }, c.orbitalDistanceAu);
  }, [world, meta, showing.planet]);
  const [start, setStart] = useState<{ snapshot: StoneInheritance; terrain: PlanetTerrain }>();

  if (!archive || !recipe) return <SharedGlobe><WorldMap {...map} active /></SharedGlobe>;
  return (
    <SharedGlobe><div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <nav aria-label={tr('eras')} className="he-eras">
        {ERAS.filter(name => name !== 'birth' || birth).map(name => (
          <a key={name} href={eraHref(name)} aria-current={era === name ? 'page' : undefined}>
            {tr(name)}
          </a>
        ))}
      </nav>
      {era === 'birth' && birth && <div className="he-evolution-stage"><FormationStory seed={meta.seed} world={birth} /></div>}
      {showing.history && (
        <div className={era === 'history' ? 'flex min-h-0 flex-1' : 'hidden'}>
          <WorldMap {...map} active={era === 'history'} />
        </div>
      )}
      {showing.planet && (
        <SavedPlanet
          archive={archive}
          recipe={recipe}
          sky={sky}
          show={era === 'planet' || era === 'prehistory' ? era : undefined}
          note={prehistoryNote(map.world, language)}
          homes={homes}
          share={chronicleShare(originsOf(map.world))}
          paused={Boolean(start)}
          onStartHistory={(snapshot, terrain) => setStart({ snapshot, terrain })}
        />
      )}
      {start && <Evolution params={recipe} archive={archive} {...start} onClose={() => setStart(undefined)} />}
    </div></SharedGlobe>
  );
}

function prehistoryNote(world: World, language: string) {
  const year = world.export.prehistory?.census.year;
  const tr = evolutionText(language);
  return year === undefined ? tr('unrelated') : tr('inherited', { year: year.toLocaleString(language) });
}
