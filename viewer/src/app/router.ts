import { useEffect, useState } from 'react';

/**
 * Hash-based routing.
 *
 * Hash rather than History API on purpose: the viewer is a static bundle that
 * should work when opened straight off disk, with no server rewriting unknown
 * paths back to index.html. Cross-links stay instant because navigation never
 * reloads the document — and so never re-fetches and re-parses a world file that
 * can run to tens of megabytes.
 *
 * Routes:
 *   #/                  overview
 *   #/map               map, with ?era=birth, planet or prehistory for a World Orogen world
 *   #/timeline          timeline
 *   #/cosmology         host galaxy, star and system physics
 *   #/formation         how the world formed, to watch
 *   #/knowledge         what people claimed about the world, and what became of it
 *   #/knowledge/fig:203/0                one claim, its evidence and its travels
 *   #/plague  #/disaster                   event-derived histories
 *   #/authored          what the author of a pack wrote and asked for
 *   #/authored/lampfolk/reedmen          what passed between two of them
 *   #/sheets            the form that edits written peoples and their facts
 *   #/schedule          the form that edits its schedule
 *   #/authored/lampfolk one written people, by its id in the pack
 *   #/civ  #/set  #/rte  #/fig  #/reg     entity lists
 *   #/lib                                 libraries and universities
 *   #/ruins                               what nobody lives in or keeps any more
 *   #/nature                              beasts, plants and remedies
 *   #/travel?from=set:4&to=set:7          a journey over the roads of the last year
 *   #/papers  #/papers/12                 letters, treaties and notices of the time, and one of them
 *   #/summary/civ:3                       one-page sheet of a realm, a town or a person
 *   #/civ:3  #/rte:12  #/fig:1204         entity pages (the export's own ids)
 */
export interface Route {
  path: string;
  segments: string[];
  params: URLSearchParams;
}

export function useRoute(): Route {
  const [hash, setHash] = useState(hashRaw);

  useEffect(() => {
    const onChange = () => setHash(hashRaw());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const query = hash.indexOf('?');
  const path = (query === -1 ? hash : hash.slice(0, query)) || '/';
  return { path, segments: path.split('/').filter(Boolean), params: hashParams(hash) };
}

/**
 * Parameters carried inside the hash.
 *
 * The canonical place for a parameter is before the `#`, where it survives
 * navigation. But a deep link is copied as `…/#/civ:3`, and appending `?world=…`
 * to *that* puts the query in the hash instead — a natural enough mistake that
 * reading it there costs less than the confusion of ignoring it.
 */
export function hashParams(raw = hashRaw()): URLSearchParams {
  const query = raw.indexOf('?');
  return new URLSearchParams(query === -1 ? '' : raw.slice(query + 1));
}

/** Move a world from a copied hash link to the query so ordinary links keep it. */
export function canonicalWorldUrl(raw: string): URL | undefined {
  const url = new URL(raw);
  const hash = url.hash.slice(1);
  const params = hashParams(hash);
  const world = params.get('world')?.trim();
  if (!world) return undefined;
  if (!url.searchParams.get('world')?.trim()) url.searchParams.set('world', world);
  params.delete('world');
  const path = hash.slice(0, hash.indexOf('?')) || '/';
  url.hash = params.size ? `${path}?${params}` : path;
  return url;
}

export function linkedYear(
  raw: string | null,
  { startYear, endYear }: { startYear: number; endYear: number },
): number | undefined {
  if (raw === null || !/^-?\d+$/.test(raw)) return undefined;
  const year = Number(raw);
  return Number.isSafeInteger(year) && year >= startYear && year <= endYear ? year : undefined;
}

function hashRaw(): string {
  return window.location.hash.replace(/^#/, '');
}

export function href(path: string): string {
  return `#${path.startsWith('/') ? path : `/${path}`}`;
}

export function yearHref(view: 'map' | 'timeline', year: number, episodeId?: number): string {
  const params = new URLSearchParams({ year: String(year) });
  if (episodeId !== undefined) params.set('episode', String(episodeId));
  const world = hashParams().get('world');
  if (world) params.set('world', world);
  return href(`/${view}?${params}`);
}

export const ERAS = ['birth', 'planet', 'prehistory', 'history'] as const;
export type Era = (typeof ERAS)[number];

export function linkedEra(raw: string | null): Era {
  return ERAS.find(era => era === raw) ?? 'history';
}

/** The map in another era, keeping the year and episode it was opened on. */
export function eraHref(era: Era, params = hashParams()): string {
  const next = new URLSearchParams(params);
  if (era === 'history') next.delete('era');
  else next.set('era', era);
  return href(next.size ? `/map?${next}` : '/map');
}

export function navigate(path: string): void {
  window.location.hash = href(path);
}
