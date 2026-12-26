/**
 * Shield outlines, divisions, bands, edges and patterns, as path data on a 200 by 200 canvas.
 *
 * Adapted from Fantasy Map Generator (https://github.com/Azgaar/Fantasy-Map-Generator),
 * `src/renderers/emblems`, itself ported from Armoria. Markup strings became data, and only the
 * shapes used here were kept.
 *
 * MIT License. Copyright 2017-2024 Max Haniyeu (Azgaar), azgaar.fmg@yandex.com
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 * OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

export interface Shape {
  d: string;
  transform?: string;
}

/** What each outline covers of the canvas is about the same: 25 to 175 across, 25 to 200 down. */
export const shields = {
  heater: 'm25,25 h150 v50 a150,150,0,0,1,-75,125 a150,150,0,0,1,-75,-125 v-50 z',
  french: 'm 25,25 h 150 v 139.15 c 0,41.745 -66,18.15 -75,36.3 -9,-18.15 -75,5.445 -75,-36.3 v-139.15 z',
  spanish: 'm25,25 h150 v100 a75,75,0,0,1,-150,0 v-100 z',
  oldFrench: 'm25,25 h150 v75 a100,100,0,0,1,-75,100 a100,100,0,0,1,-75,-100 v-75 z',
  swiss: 'm 25,20 c 0.1,0 25.2,8.5 37.6,8.5 C 75.1,28.5 99.1,20 100,20 c 0.6,0 24.9,8.5 37.3,8.5 C 149.8,28.5 174.4,20 175,20 l -0.3,22.6 C 173.2,160.3 100,200 100,200 100,200 26.5,160.9 25.2,42.6 l -0.2,-22.6 Z',
  wedged: 'm 51.2,19 h 96.4 c 3.1,12.7 10.7,20.9 26.5,20.8 C 175.7,94.5 165.3,144.3 100,200 43.5,154.2 22.8,102.8 25.1,39.7 37,38.9 47.1,34.7 51.2,19 Z',
  hessen: 'M170 20c4 5 8 13 15 20 0 0-10 0-10 15 0 100-15 140-75 145-65-5-75-45-75-145 0-15-10-15-10-15l15-20c0 15 10-5 70-5s70 20 70 5z',
  renaissance: 'M 25,33.9 C 33.4,50.3 36.2,72.9 36.2,81.7 36.2,109.9 25,122.6 25,141 c 0,29.4 24.9,44.1 40.2,47.7 15.3,3.7 29.3,0 34.8,11.3 5.5,-11.3 19.6,-7.6 34.8,-11.3 C 150.1,185 175,170.3 175,141 c 0,-18.4 -11.2,-31.1 -11.2,-59.3 0,-8.8 2.8,-31.3 11.2,-47.7 L 155.7,14.4 C 138.2,21.8 119.3,25.7 100,25.7 c -19.3,0 -38.2,-3.9 -55.7,-11.3 z',
  embowed: 'm 25,25 a 170,170,0,0,1,150,0 v 50 a 150,150,0,0,1,-75,125 a 150,150,0,0,1,-75,-125 v -50 z',
  round: 'm 185,100 a 85,85 0 0 1 -85,85 85,85 0 0 1 -85,-85 85,85 0 0 1 85,-85 85,85 0 0 1 85,85 z',
} as const;

export type ShieldName = keyof typeof shields;
export const shieldNames = Object.keys(shields) as ShieldName[];

/** The edge of a band or a division. Each is a strip, straight below and shaped above. */
const edges = {
  engrailed: `m0 115v-20${'a6.25 6.25 0 0 0 12.5 0'.repeat(16)}v20`,
  invected: `m0 115v-12.5${'a6.25 6.25 0 0 1 12.5 0'.repeat(16)}v12.5`,
  embattled: `m0 115v-10h2.5${'v-10h15v10h15'.repeat(6)}v-10h15v10h2.5v10`,
  wavy: `m0 115v-15${'c8.9-3.5 16-3.1 25 0 8.9 3.5 16 3.1 25 0 8.9-3.5 16-3.2 25 0 8.9 3.5 16 3.2 25 0'.repeat(2)}v15`,
  indented: `m0 115v-20${'l5 10 5-10'.repeat(20)}v20`,
  nebuly: `m0 115v-10.1h2.35${'c4 0 7.3-2 7.3-4.5 0-1.2-.7-2.3-1.9-3-1.2-.8-1.8-1.9-1.8-3.1 0-2.5 3.2-4.5 7.2-4.5 4.1 0 7.3 2 7.3 4.5 0 1.2-.7 2.3-1.8 3.1-1.2.7-1.9 1.8-1.9 3 0 2.5 3.3 4.5 7.3 4.5'.repeat(9)}h2.35v10.1`,
} as const;

export type EdgeName = keyof typeof edges;
export const edgeNames = Object.keys(edges) as EdgeName[];

interface Template {
  plain: string;
  /** The same shape with a shaped edge, for the few that take one. */
  edged?: (edge: string) => Shape[];
}

/** The part of the field that takes the second colour. The first stays under it. */
const divisionShapes = {
  perPale: {
    plain: 'M100 0h100v200H100z',
    edged: (edge) => [{ d: `${edge}V200H0Z`, transform: 'rotate(-90 100 100)' }],
  },
  perFess: { plain: 'M0 100h200v100H0z', edged: (edge) => [{ d: `${edge}V200H0Z` }] },
  perBend: {
    plain: 'M0 0 200 200H0z',
    edged: (edge) => [{ d: `${edge}V200H0Z`, transform: 'translate(-10 -10) rotate(45 110 110) scale(1.1)' }],
  },
  perBendSinister: {
    plain: 'M200 0 0 200h200z',
    edged: (edge) => [{ d: `${edge}V200H0Z`, transform: 'translate(-10 -10) rotate(-45 110 110) scale(1.1)' }],
  },
  perCross: { plain: 'M100 0h100v100H100zM0 100h100v100H0z' },
  perSaltire: { plain: 'M0 0V200L200 0V200z' },
  perChevron: { plain: 'M0 200 100 90 200 200z' },
  perChevronReversed: { plain: 'M0 0 100 110 200 0V200H0z' },
  chevronny: { plain: 'M0 80 100-15 200 80V120L100 25 0 120zM0 160 100 65 200 160V200L100 105 0 200zM0 240 100 145 200 240z' },
  gyronny: { plain: 'M0 0 200 200V100H0zM200 0 0 200H100V0z' },
  gyronnyOfTwelve: { plain: 'M100 0V200H157.7L42.3 0zM0 100H200V157.7L0 42.3zM0 157.7V200H42.3L157.7 0H200V42.3z' },
} satisfies Record<string, Template>;

export type DivisionName = keyof typeof divisionShapes;
export const divisionNames = Object.keys(divisionShapes) as DivisionName[];

const bandShapes = {
  fess: {
    plain: 'M0 75h200v50H0z',
    edged: (edge) => [
      { d: edge, transform: 'translate(0 -25)' },
      { d: edge, transform: 'translate(0 25) rotate(180 100 100)' },
      { d: 'M0 86h200v28H0z' },
    ],
  },
  pale: {
    plain: 'M75 0h50v200H75z',
    edged: (edge) => [
      { d: edge, transform: 'rotate(-90 100 100) translate(0 -25)' },
      { d: edge, transform: 'rotate(90 100 100) translate(0 -25)' },
      { d: 'M86 0h28v200H86z' },
    ],
  },
  bend: {
    plain: 'M35 0 200 165V200H165L0 35V0z',
    edged: (edge) => [
      { d: edge, transform: 'translate(8 -18) rotate(45 110 100) scale(1.1 1)' },
      { d: edge, transform: 'translate(-28 18) rotate(225 110 100) scale(1.1 1)' },
      { d: 'M0 86h200v28H0z', transform: 'translate(-10 0) rotate(45 110 100) scale(1.1 1)' },
    ],
  },
  bendSinister: {
    plain: 'M0 165 165 0H200V35L35 200H0z',
    edged: (edge) => [
      { d: edge, transform: 'translate(-28 -18) rotate(-45 110 100) scale(1.1 1)' },
      { d: edge, transform: 'translate(8 18) rotate(-225 110 100) scale(1.1 1)' },
      { d: 'M0 86h200v28H0z', transform: 'translate(-10 0) rotate(-45 110 100) scale(1.1 1)' },
    ],
  },
  chevron: { plain: 'M0 150 100 65 200 150V190L100 105 0 190z' },
  chief: {
    plain: 'M0 0h200v75H0z',
    edged: (edge) => [
      { d: edge, transform: 'translate(0 -25) rotate(180 100 100)' },
      { d: 'M0 0h200v64H0z' },
    ],
  },
  base: {
    plain: 'M0 145h200v55H0z',
    edged: (edge) => [{ d: edge, transform: 'translate(0 50)' }, { d: 'M0 162h200v38H0z' }],
  },
  cross: { plain: 'M85 0V85H0V115H85V200H115V115H200V85H115V0z' },
  saltire: { plain: 'M0 21 79 100 0 179V200H21L100 121 179 200H200V179L121 100 200 21V0H179L100 79 21 0H0z' },
  pall: { plain: 'M0 0H30L100 70 170 0H200V30L122 109V200H78V109L0 30z' },
  pile: { plain: 'M50 0 100 180 150 0z' },
  label: { plain: 'M20 40H180V51H161L166 74H146L151 51H107L112 74H88L93 51H49L54 74H34L39 51H20z' },
  /** Follows the outline, so the drawing makes it from the shield itself. */
  bordure: { plain: '' },
} satisfies Record<string, Template>;

export type BandName = keyof typeof bandShapes;
export const bandNames = Object.keys(bandShapes) as BandName[];

const shaped = (template: Template, edge: EdgeName | undefined): Shape[] =>
  edge && template.edged ? template.edged(edges[edge]) : [{ d: template.plain }];

export const division = (name: DivisionName, edge?: EdgeName): Shape[] => shaped(divisionShapes[name], edge);
export const band = (name: BandName, edge?: EdgeName): Shape[] => shaped(bandShapes[name], edge);

/** Whether a shape can take a shaped edge at all. */
export function takesEdge(name: DivisionName | BandName): boolean {
  const template: Template = name in divisionShapes
    ? divisionShapes[name as DivisionName]
    : bandShapes[name as BandName];
  return template.edged !== undefined;
}

export interface PatternShape {
  width: number;
  height: number;
  viewBox: string;
  /** Drawn over the first colour. `line` is a stroke in the second colour and not a fill. */
  parts: readonly { d: string; line?: number; transform?: string }[];
}

const spot = 'm100 81.1c-4.25 17.6-12.7 29.8-21.2 38.9 3.65-0.607 7.9-3.04 11.5-5.47-2.42 4.86-4.86 8.51-7.3 12.7 1.82-0.607 6.07-4.86 12.7-10.9 1.21 8.51 2.42 17.6 4.25 23.6 1.82-5.47 3.04-15.2 4.25-23.6 3.65 3.65 7.3 7.9 12.7 10.9l-7.9-13.3c3.65 1.82 7.9 4.86 11.5 6.07-9.11-9.11-17-21.2-20.6-38.9z m82.4 81.7c-0.607-0.607-6.07 2.42-9.72-4.25 7.9 6.68 15.2-7.3 21.8 1.82 1.82 4.25-6.68 10.9-12.1 2.42z m117 81.7c0.607-1.21 6.07 2.42 9.11-4.86-7.3 7.3-15.2-7.3-21.2 2.42-1.82 4.25 6.68 10.9 12.1 2.42z m101 66.5c-1.02-0.607 3.58-4.25-3.07-8.51 5.63 7.9-10.2 10.9-1.54 17.6 3.58 2.42 12.2-2.42 4.6-9.11z';

export const patterns = {
  barry: { width: 25, height: 50, viewBox: '0 0 25 50', parts: [{ d: 'M0 25h25v25H0z' }] },
  paly: { width: 50, height: 25, viewBox: '0 0 50 25', parts: [{ d: 'M25 0h25v25H25z' }] },
  bendy: { width: 100, height: 100, viewBox: '0 0 100 100', parts: [{ d: 'M0 25 75 100H25L0 75zM25 0H75L100 25V75z' }] },
  bendySinister: { width: 100, height: 100, viewBox: '0 0 100 100', parts: [{ d: 'M0 25 25 0H75L0 75zM25 100 100 25V75L75 100z' }] },
  chequy: { width: 50, height: 50, viewBox: '0 0 50 50', parts: [{ d: 'M25 0h25v25H25zM0 25h25v25H0z' }] },
  lozengy: { width: 37.5, height: 37.5, viewBox: '0 0 50 50', parts: [{ d: 'M25 0 50 25 25 50 0 25z' }] },
  fusily: { width: 30, height: 60, viewBox: '0 0 50 100', parts: [{ d: 'M25 0 50 50 25 100 0 50z' }] },
  papellony: {
    width: 37.5, height: 37.5, viewBox: '0 0 100 100',
    parts: [{ d: 'M-45 51a45 45 0 0 0 90 0M55 51a45 45 0 0 0 90 0M5 1a45 45 0 0 0 90 0', line: 10 }],
  },
  masoned: {
    width: 37.5, height: 37.5, viewBox: '0 0 100 100',
    parts: [{ d: 'M0 2h100M0 52h100M50 52v48M0 0v52M100 0v52', line: 6 }],
  },
  fretty: {
    width: 50, height: 50, viewBox: '0 0 140 140',
    parts: [{ d: 'M-15 5 135 155 155 135 5-15zM10 150 150 10 130-10-10 130z' }],
  },
  vair: {
    width: 37.5, height: 75, viewBox: '0 0 25 50',
    parts: [{ d: 'M12.5 0l6.25 6.25v12.5L25 25H0l6.25-6.25V6.25zM0 25h25v25H0zM0 25l6.25 6.25v12.5L12.5 50l6.25-6.25v-12.5L25 25z' }],
  },
  ermine: {
    width: 60, height: 60, viewBox: '0 0 200 200',
    parts: [
      { d: spot, transform: 'translate(-100 -50)' },
      { d: spot, transform: 'translate(100 -50)' },
      { d: spot, transform: 'translate(0 50)' },
    ],
  },
} as const satisfies Record<string, PatternShape>;

export type PatternName = keyof typeof patterns;
export const patternNames = Object.keys(patterns) as PatternName[];
