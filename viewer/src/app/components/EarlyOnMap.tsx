import { memo } from 'react';
import type { GroupAt, MeetingAt } from '../early.ts';
import { tribesAt } from '../firstPeoples.ts';
import type { Point } from '../mapView';
import type { WayOfLife } from '../types';
import type { OverlayScale } from './MapViewport';

/** How the land was peopled, as soft patches in the colour of each culture. */
export const EarlyPatches = memo(function EarlyPatches({ groups, wide, high, colourOf, strength }: {
  groups: readonly GroupAt[];
  colourOf: (culture: number) => string;
  /** From 0 to 1. From near, the ground itself is to be seen. */
  strength: number;
  /** Of a patch, in hundredths of the map. */
  wide: number;
  high: number;
}) {
  const cultures = [...new Set(groups.map(({ group }) => group.culture))];
  return (
    <g opacity={strength}>
      <defs>
        {cultures.map((id) => (
          <radialGradient key={id} id={`early-${id}`}>
            <stop offset="0" stopColor={colourOf(id)} stopOpacity="0.5" />
            <stop offset="0.45" stopColor={colourOf(id)} stopOpacity="0.27" />
            <stop offset="1" stopColor={colourOf(id)} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {groups.map(({ group, x, y, people }) => {
        const size = 0.45 + 0.1 * Math.sqrt(people);
        const narrow = Math.max(0.15, Math.sin((Math.PI * y) / 100));
        return <ellipse key={group.id} cx={x} cy={y} rx={(wide * size) / narrow} ry={high * size} fill={`url(#early-${group.culture})`} />;
      })}
    </g>
  );
});

const glyphs: Record<WayOfLife, string> = {
  // A tent, a pair of horns over a head, and a hut.
  Gathering: 'M-.62 .5L0 -.58L.62 .5Z',
  Herding: 'M-.62 -.5C-.62 -.12 -.4 -.08 -.24 -.06L-.2 .3L0 .56L.2 .3L.24 -.06C.4 -.08 .62 -.12 .62 -.5C.4 -.3 .2 -.3 0 -.3C-.2 -.3 -.4 -.3 -.62 -.5Z',
  Farming: 'M-.44 .5L-.44 .02L-.66 .02L0 -.58L.66 .02L.44 .02L.44 .5Z',
};
const lintel = 'M-.6 .55L-.6 -.2L-.72 -.2L-.72 -.5L.72 -.5L.72 -.2L.6 -.2L.6 .55L.3 .55L.3 -.2L-.3 -.2L-.3 .55Z';

/** A mark for each group and each meeting place, as many as have the room. */
export function EarlyMarks({ groups, meetings, scale, hidden, colourOf }: {
  groups: readonly GroupAt[];
  colourOf: (culture: number) => string;
  meetings: readonly MeetingAt[];
  scale: OverlayScale;
  /** Those that stand on the ground already. */
  hidden: ReadonlySet<string>;
}) {
  const at = (point: Point) => (scale.projection ? scale.projection.project(point) : point);
  const { symbols } = scale;
  const taken = new Set<string>();
  const cell = 1.9 * symbols;
  const free = ({ x, y }: Point) => {
    const [c, r] = [Math.floor(x / cell), Math.floor(y / cell)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (taken.has(`${c + i}:${r + j}`)) return false;
    taken.add(`${c}:${r}`);
    return true;
  };
  const places = meetings.flatMap((one) => {
    const p = !hidden.has(`meeting-${one.meeting.id}`) && at(one);
    return p && free(p) ? [{ one, p }] : [];
  });
  const marks = groups.flatMap((one) => {
    const p = !hidden.has(`group-${one.group.id}`) && at(one);
    return p && free(p) ? [{ one, p }] : [];
  });
  return (
    <g className="pointer-events-none" strokeLinejoin="round">
      {marks.map(({ one: { group, life, tribe }, p }) => (
        <path key={group.id} d={glyphs[life]} transform={`translate(${p.x} ${p.y}) scale(${0.9 * symbols})`}
          fill={colourOf(group.culture)} stroke={tribe ? '#fff3d6' : '#14110d'} strokeWidth={tribe ? 0.2 : 0.14} />
      ))}
      {places.map(({ one: { meeting, held, monument }, p }) => (
        <g key={meeting.id} transform={`translate(${p.x} ${p.y}) scale(${0.8 * symbols})`} opacity={held ? 1 : 0.65}>
          {held && <circle r={1.15} fill="none" stroke="#ffd27a" strokeWidth={0.2} strokeDasharray=".5 .32" />}
          {monument
            ? <path d={lintel} fill={held ? '#ece6da' : '#aaa49a'} stroke="#14110d" strokeWidth={0.16} />
            : <circle r={0.42} fill="#ffb347" stroke="#14110d" strokeWidth={0.16} />}
        </g>
      ))}
      {tribesAt(groups).map((one) => {
        const p = at(one);
        return p && (
          <text key={one.tribe.id} x={p.x} y={p.y - 1.1 * symbols} fontSize={1.5 * symbols} textAnchor="middle" fontStyle="italic"
            fill="#fff3d6" stroke="#14110d" strokeWidth={0.3 * symbols} paintOrder="stroke">{one.tribe.name}</text>
        );
      })}
    </g>
  );
}
