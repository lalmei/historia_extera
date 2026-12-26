import { drawPlan, type Words } from './frame.ts';
import type { Layout } from './layout.ts';
import type { TownState } from './state.ts';
import { escapeXml, reachOf, type Look } from './svg.ts';

/** The plan as a file of its own: the year, the look and the language on the screen, in light colours. */
export function planFile(layout: Layout, state: TownState, look: Look, title: string, words: Words, language: string): string {
  const reach = reachOf(layout);
  const { ground, shapes } = drawPlan(layout, state, look, 'file', words);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xml:lang="${language}" width="1400" height="1400" viewBox="${[-reach, -reach, reach * 2, reach * 2].map((v) => v.toFixed(2)).join(' ')}">
<title>${escapeXml(title)}</title>
<rect x="${(-reach).toFixed(2)}" y="${(-reach).toFixed(2)}" width="${(reach * 2).toFixed(2)}" height="${(reach * 2).toFixed(2)}" fill="${ground}"/>
${shapes}
</svg>
`;
}

export function fileName(name: string, year: number): string {
  const plain = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${plain || 'town'}-${year}.svg`;
}
