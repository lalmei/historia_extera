import { createElement, type ReactElement } from 'react';
import type { Arms, Band, Bearing, Tincture } from './arms.ts';
import { figures, type FigurePart } from './charges.ts';
import { band, division, patterns, shields, type BandName, type PatternShape, type Shape } from './shapes.ts';

/** Paint rather than theme colours: a shield is an object on the page, the same in the light and the dark. */
const paint: Record<Tincture, string> = {
  argent: '#f4f2ea',
  or: '#f2c230',
  gules: '#c8323f',
  sable: '#34343a',
  azure: '#2f6bc4',
  vert: '#2c8f4e',
  purpure: '#7a3a94',
};
const ink = '#17171a';

type Place = readonly [x: number, y: number, scale: number];

const under = {
  chief: { 1: [[100, 130, 1.05]], 2: [[66, 116, 0.68], [134, 116, 0.68]], 3: [[64, 105, 0.56], [136, 105, 0.56], [100, 152, 0.56]] },
  base: { 1: [[100, 86, 1.05]] },
} as const;

/** Where the figures on the field stand, by the band they share it with. */
const onField: Partial<Record<BandName, readonly Place[]>> = {
  fess: [[62, 51, 0.5], [138, 51, 0.5], [100, 155, 0.6]],
  chevron: [[58, 60, 0.56], [142, 60, 0.56], [100, 152, 0.6]],
  bend: [[136, 66, 0.72], [66, 134, 0.72]],
  bendSinister: [[64, 66, 0.72], [134, 134, 0.72]],
  pale: [[51, 96, 0.52], [149, 96, 0.52]],
  cross: [[55, 55, 0.54], [145, 55, 0.54], [61, 139, 0.46], [139, 139, 0.46]],
  saltire: [[100, 49, 0.5], [49, 100, 0.5], [151, 100, 0.5], [100, 154, 0.5]],
  pall: [[100, 45, 0.5], [51, 117, 0.54], [149, 117, 0.54]],
};
const alone: Record<number, readonly Place[]> = {
  1: [[100, 104, 1.45]],
  2: [[64, 100, 0.72], [136, 100, 0.72]],
  3: [[64, 72, 0.78], [136, 72, 0.78], [100, 144, 0.78]],
};

/** Where figures stand on a band that carries them. */
const onBand: Partial<Record<BandName, { 1: readonly Place[]; 3: readonly Place[] }>> = {
  chief: { 1: [[100, 50, 0.55]], 3: [[53, 50, 0.5], [100, 50, 0.5], [147, 50, 0.5]] },
  fess: { 1: [[100, 100, 0.55]], 3: [[53, 100, 0.5], [100, 100, 0.5], [147, 100, 0.5]] },
  pale: { 1: [[100, 104, 0.58]], 3: [[100, 51, 0.5], [100, 100, 0.5], [100, 149, 0.5]] },
  bend: { 1: [[100, 100, 0.5]], 3: [[57, 57, 0.46], [100, 100, 0.46], [143, 143, 0.46]] },
  pile: { 1: [[100, 64, 0.66]], 3: [[100, 64, 0.66]] },
};

function placesOf(arms: Arms, bearing: Bearing): readonly Place[] {
  for (const { name } of arms.bands) {
    if (name === 'chief' || name === 'base') {
      const places: Partial<Record<number, readonly Place[]>> = under[name];
      if (places[bearing.count]) return places[bearing.count]!;
    }
    if (onField[name]) return onField[name];
  }
  return alone[bearing.count] ?? alone[3];
}

const path = (shape: Shape, props: Record<string, unknown>, key: string): ReactElement =>
  createElement('path', { key, d: shape.d, transform: shape.transform, ...props });

/** The outline goes under the colour, so that a stroke has one too and parts that touch read as one. */
function figure(parts: readonly FigurePart[], places: readonly Place[], fill: string, key: string): ReactElement {
  return createElement('g', { key }, places.map(([x, y, scale], index) => {
    const rim = 2.2 / scale;
    return createElement('g', { key: index, transform: `translate(${x} ${y}) scale(${scale}) translate(-100 -100)` }, [
      ...parts.filter((part) => !part.line && !part.shade).map((part, at) => path(part, {
        fill: part.stroke ? 'none' : ink,
        fillRule: 'evenodd',
        stroke: ink,
        strokeWidth: (part.stroke ?? 0) + rim,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }, `rim${at}`)),
      ...parts.filter((part) => !part.line && !part.shade).map((part, at) => path(part, {
        fill: part.stroke ? 'none' : fill,
        fillRule: 'evenodd',
        ...(part.stroke ? { stroke: fill, strokeWidth: part.stroke, strokeLinecap: 'round', strokeLinejoin: 'round' } : {}),
      }, `body${at}`)),
      ...parts.filter((part) => part.line || part.shade).map((part, at) => path(part, part.shade
        ? { fill: ink, fillOpacity: part.shade }
        : { fill: 'none', stroke: ink, strokeWidth: part.line, strokeLinecap: 'round', strokeLinejoin: 'round' }, `fold${at}`)),
    ]);
  }));
}

/**
 * The shield as SVG elements.
 *
 * `id` must differ for every shield on a page: patterns and clips are found by name, and two
 * shields under one name would wear each other's colours. `title` is what a screen reader says.
 */
export function drawArms(arms: Arms, id: string, options: { size: number; title?: string }): ReactElement {
  const outline = shields[arms.shield];
  const clip = `${id}-c`;
  const other = `${id}-o`;
  const fur = `${id}-p`;
  const { field, bearing } = arms;
  const [first, second = first] = field.of;
  const defs: ReactElement[] = [
    createElement('clipPath', { key: clip, id: clip }, createElement('path', { d: outline })),
  ];
  const inside: ReactElement[] = [
    createElement('rect', { key: 'field', width: 200, height: 200, fill: paint[first] }),
  ];

  if (field.kind === 'patterned') {
    const pattern: PatternShape = patterns[field.by];
    defs.push(createElement('pattern', {
      key: fur, id: fur, width: pattern.width, height: pattern.height,
      viewBox: pattern.viewBox, patternUnits: 'userSpaceOnUse',
    }, pattern.parts.map((part, index) => path(part, part.line
      ? { fill: 'none', stroke: paint[second], strokeWidth: part.line }
      : { fill: paint[second] }, String(index)))));
    inside.push(createElement('rect', { key: 'pattern', width: 200, height: 200, fill: `url(#${fur})` }));
  }
  const halves = field.kind === 'divided' ? division(field.by, field.edge) : [];
  inside.push(...halves.map((shape, index) => path(shape, { fill: paint[second] }, `division${index}`)));

  const bordure = arms.bands.find((one) => one.name === 'bordure');
  // A border eats into the field, so what stands inside it draws back a little.
  const drawn: ReactElement[] = [];
  const paintBand = (one: Band) => {
    drawn.push(...band(one.name, one.edge).map((shape, index) => path(shape, { fill: paint[one.tincture] }, `${one.name}${index}`)));
    if (one.bearing) {
      const places = onBand[one.name]?.[one.bearing.count === 1 ? 1 : 3] ?? alone[1];
      drawn.push(figure(figures[one.bearing.figure].parts, places, paint[one.bearing.tincture as Tincture], `${one.name}-on`));
    }
  };
  arms.bands.filter((one) => one.name !== 'bordure' && one.name !== 'label').forEach(paintBand);

  if (bearing) {
    const { parts } = figures[bearing.figure];
    const places = placesOf(arms, bearing);
    if (bearing.tincture === 'counterchanged') {
      defs.push(createElement('clipPath', { key: other, id: other },
        halves.map((shape, index) => path(shape, {}, String(index)))));
      drawn.push(figure(parts, places, paint[second], 'on-first'));
      drawn.push(createElement('g', { key: 'on-second', clipPath: `url(#${other})` },
        figure(parts, places, paint[first], 'figure')));
    } else {
      drawn.push(figure(parts, places, paint[bearing.tincture], 'bearing'));
    }
  }
  arms.bands.filter((one) => one.name === 'label').forEach(paintBand);

  inside.push(createElement('g', {
    key: 'drawn',
    ...(bordure ? { transform: 'translate(100 104) scale(.84) translate(-100 -100)' } : {}),
  }, drawn));
  if (bordure) {
    inside.push(path({ d: outline }, { fill: 'none', stroke: paint[bordure.tincture], strokeWidth: 34 }, 'bordure'));
  }

  return createElement('svg', {
    viewBox: '20 2 160 202',
    width: options.size,
    height: Math.round(options.size * 202 / 160),
    // A capital's crown stands above the shield, and the shields stay the same size in a list.
    style: { overflow: 'visible', flexShrink: 0 },
    ...(options.title ? { role: 'img', 'aria-label': options.title } : { 'aria-hidden': true }),
  }, [
    ...(options.title ? [createElement('title', { key: 'title' }, options.title)] : []),
    createElement('defs', { key: 'defs' }, defs),
    createElement('g', { key: 'shield', clipPath: `url(#${clip})` }, inside),
    // Two lines around it, so a black shield keeps its edge on a dark page and a white one on a light page.
    path({ d: outline }, { fill: 'none', stroke: 'var(--ink-faint)', strokeWidth: 5, strokeLinejoin: 'round' }, 'edge'),
    path({ d: outline }, { fill: 'none', stroke: ink, strokeWidth: 2.4, strokeLinejoin: 'round' }, 'rim'),
    ...(arms.crowned ? [figure(figures.crown.parts, [[100, 0, 0.72]], paint.or, 'crown')] : []),
  ]);
}
