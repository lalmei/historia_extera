import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePageText } from '../i18n/pageText';
import { translateIn } from '../i18n/translations.ts';
import { navigate } from '../router';
import type { World } from '../store';
import { CAUSE_LABELS, OUTCOME_LABELS, type Civilization, type EntityId, type War } from '../types';
import {
  arrowBetween,
  circlePlaces,
  graphRealms,
  linkWidth,
  opponentCount,
  warLinks,
  warsByRealm,
  type Arrow,
  type Place,
  type WarLink,
} from '../warGraph';
import { EntityLink, Panel, yearRange } from './common';
import { useYearPlayback, YearScrubber } from './YearScrubber';

/** Above this many realms, names written level would run into each other, so they follow the spokes. */
const MOST_LEVEL_NAMES = 12;
const LONGEST_NAME = 18;
const NAME_SIZE = 13;

/**
 * Who attacked whom, as arrows inside a circle of realms.
 *
 * With `realm`, the picture holds that realm's wars alone and is left out when it faced fewer
 * than two others: a single line says nothing its table does not. Everything drawn here is also
 * in the table that follows, which serves readers who cannot use a picture.
 */
export function WarGraphPanel({ world, wars, realm }: { world: World; wars: War[]; realm?: EntityId }) {
  const t = usePageText();
  if (wars.length === 0 || (realm && opponentCount(wars, realm) < 2)) return null;

  return (
    <Panel title={translateIn(t.language, 'warGraph', 'title')}>
      <WarGraph key={realm ?? 'all'} world={world} wars={wars} realm={realm} />
    </Panel>
  );
}

function useWarGraphText() {
  const t = usePageText();
  return useMemo(() => {
    const plural = new Intl.PluralRules(t.language);
    const text = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
      translateIn(t.language, 'warGraph', key, values);
    const count = (key: 'wars' | 'dead', n: number) =>
      text(`${key}.${plural.select(n) === 'one' ? 'one' : 'other'}`, { count: t.num(n) });
    return { t, text, count };
  }, [t]);
}

function WarGraph({ world, wars, realm }: { world: World; wars: War[]; realm?: EntityId }) {
  const { text, count } = useWarGraphText();
  const { startYear, endYear } = world.export.meta;
  const { year, setYear, playing, setPlaying } = useYearPlayback(endYear, endYear);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [only, setOnly] = useState<EntityId | null>(null);

  const civilizations = world.export.civilizations;
  const realms = useMemo(() => graphRealms(civilizations, wars), [civilizations, wars]);
  const most = useMemo(
    () => Math.max(1, ...warLinks(wars, endYear).map((link) => link.wars.length)),
    [wars, endYear],
  );
  const mostOfOne = useMemo(
    () => Math.max(1, ...warsByRealm(wars, endYear).values()),
    [wars, endYear],
  );
  const links = useMemo(() => warLinks(wars, year), [wars, year]);
  const taken = useMemo(() => warsByRealm(wars, year), [wars, year]);

  const size = realms.circle.length;
  const radial = size > MOST_LEVEL_NAMES;
  const radius = radial ? 200 : 140;
  // Dots shrink on a crowded circle rather than touch.
  const largest = Math.min(11, radius * Math.sin(Math.PI / Math.max(2, size)) * 0.5);
  const smallest = Math.min(4, largest);
  const dots = new Map(
    circlePlaces(size, radius).map((place, index) => {
      const id = realms.circle[index];
      const share = Math.sqrt((taken.get(id) ?? 0) / mostOfOne);
      return [id, { ...place, r: smallest + (largest - smallest) * share }] as const;
    }),
  );

  const visible = links.filter((link) => !only || link.attackerId === only || link.defenderId === only);
  const keys = new Set(links.map((link) => link.key));
  const describe = (link: WarLink) =>
    text('link', {
      attacker: world.nameOf(link.attackerId),
      defender: world.nameOf(link.defenderId),
      wars: count('wars', link.wars.length),
      dead: count('dead', link.dead),
    });
  const find = (key: string | null) => visible.find((link) => link.key === key);
  const open = find(hovered) ?? find(focused) ?? find(pinned);

  const chooseRealm = (id: EntityId) => {
    if (only !== id) setOnly(id);
    else if (id === realm) setOnly(null);
    else navigate(`/${id}`);
  };

  // As wide as the longest name asks, so that short names leave more of a small screen to the circle.
  const longest = Math.max(...realms.circle.map((id) => shortName(world.nameOf(id)).length));
  const width = 2 * (radius + 28 + longest * NAME_SIZE * 0.58);
  const height = radial ? width : 2 * radius + 90;

  return (
    <div
      className="space-y-4"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        setPinned(null);
        setOnly(null);
      }}
    >
      <div className="max-w-sm">
        <YearScrubber
          year={year}
          startYear={startYear}
          endYear={endYear}
          playing={playing}
          onYear={(next) => {
            setPlaying(false);
            setYear(next);
          }}
          onPlay={() => {
            if (year >= endYear) setYear(startYear);
            setPlaying(!playing);
          }}
        />
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
          role="group"
          aria-label={text('summary', { year, wars: count('wars', links.reduce((n, link) => n + link.wars.length, 0)) })}
          className="mx-auto block w-full min-w-[24rem] max-w-[42rem]"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOnly(null);
          }}
        >
          {visible.map((link) => (
            <LinkArrow
              key={link.key}
              link={link}
              arrow={arrowBetween(
                dots.get(link.attackerId)!,
                dots.get(link.defenderId)!,
                linkWidth(link.wars.length, most),
                keys.has(`${link.defenderId}>${link.attackerId}`),
              )}
              width={linkWidth(link.wars.length, most)}
              colour={world.colourOf(link.attackerId)}
              label={describe(link)}
              pinned={pinned === link.key}
              lit={open?.key === link.key}
              onHover={(on) => setHovered(on ? link.key : null)}
              onFocus={(on) => setFocused(on ? link.key : null)}
              onChoose={() => setPinned(pinned === link.key ? null : link.key)}
            />
          ))}
          {[...dots].map(([id, place]) => (
            <RealmMark
              key={id}
              place={place}
              name={world.nameOf(id)}
              civ={world.byId.get(id) as Civilization | undefined}
              year={year}
              colour={world.colourOf(id)}
              wars={count('wars', taken.get(id) ?? 0)}
              radial={radial}
              chosen={only === id}
              leadsToPage={only === id && id !== realm}
              onChoose={() => chooseRealm(id)}
            />
          ))}
        </svg>
      </div>

      {only && (
        <button
          type="button"
          onClick={() => setOnly(null)}
          className="text-xs text-[var(--accent)] underline underline-offset-2"
        >
          {text('showAll')}
        </button>
      )}

      {/* Room is kept for a short list, so the tables below stay put while the pointer wanders. */}
      <div className="min-h-[6rem] border-t border-[var(--rule)] pt-3 text-sm">
        {open ? (
          <LinkWars world={world} link={open} heading={describe(open)} />
        ) : (
          <p className="text-[var(--ink-faint)]">
            {text(links.length === 0 ? 'noneYet' : 'hint', { year })}
          </p>
        )}
      </div>

      {!realm && (
        <>
          <RealmsApart world={world} label={text('alliesOnly')} ids={realms.alliesOnly} />
          <RealmsApart world={world} label={text('neverAtWar')} ids={realms.neverAtWar} />
        </>
      )}

      <p className="text-xs leading-relaxed text-[var(--ink-faint)]">
        {text('caption')} {text('key')}
      </p>
    </div>
  );
}

/** A group that behaves as a button: SVG has none of its own. */
function Choice({
  label,
  pressed,
  link = false,
  onChoose,
  onHover,
  onFocus,
  children,
}: {
  label: string;
  pressed: boolean;
  /** Choosing it leaves for another page. */
  link?: boolean;
  onChoose: () => void;
  onHover: (on: boolean) => void;
  onFocus: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <g
      role={link ? 'link' : 'button'}
      tabIndex={0}
      aria-label={label}
      aria-pressed={link ? undefined : pressed}
      className="cursor-pointer outline-none"
      onClick={onChoose}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Enter' && (link || event.key !== ' ')) return;
        event.preventDefault();
        onChoose();
      }}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      onFocus={() => onFocus(true)}
      onBlur={() => onFocus(false)}
    >
      {children}
    </g>
  );
}

function LinkArrow({
  link,
  arrow,
  width,
  colour,
  label,
  pinned,
  lit,
  onHover,
  onFocus,
  onChoose,
}: {
  link: WarLink;
  arrow: Arrow;
  width: number;
  colour: string;
  label: string;
  pinned: boolean;
  lit: boolean;
  onHover: (on: boolean) => void;
  onFocus: (on: boolean) => void;
  onChoose: () => void;
}) {
  return (
    <Choice label={label} pressed={pinned} onChoose={onChoose} onHover={onHover} onFocus={onFocus}>
      {/* Wider than the line it stands for, so a single war is not a hair to aim at. */}
      <path
        d={arrow.line}
        fill="none"
        stroke={lit || pinned ? 'var(--ink)' : 'transparent'}
        strokeOpacity={0.22}
        strokeWidth={Math.max(14, width + 8)}
        pointerEvents="stroke"
      />
      <g opacity={link.underWay || lit || pinned ? 1 : 0.6}>
        <path
          d={arrow.line}
          fill="none"
          stroke={colour}
          strokeWidth={width}
          strokeDasharray={link.unfinished ? `${width * 2 + 3} ${width + 2}` : undefined}
        />
        <polygon points={arrow.head} fill={colour} />
      </g>
      {link.wars.length > 1 && (
        <text
          x={arrow.label.x}
          y={arrow.label.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={NAME_SIZE}
          fontWeight={600}
          fill="var(--ink)"
          stroke="var(--panel)"
          strokeWidth={4}
          paintOrder="stroke"
          aria-hidden
        >
          {link.wars.length}
        </text>
      )}
    </Choice>
  );
}

function shortName(name: string): string {
  return name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1).trimEnd()}…` : name;
}

/** One realm on the circle. The dot is where its coat of arms will stand once worlds have them. */
function RealmMark({
  place,
  name,
  civ,
  year,
  colour,
  wars,
  radial,
  chosen,
  leadsToPage,
  onChoose,
}: {
  place: Place & { r: number };
  name: string;
  civ: Civilization | undefined;
  year: number;
  colour: string;
  wars: string;
  radial: boolean;
  chosen: boolean;
  leadsToPage: boolean;
  onChoose: () => void;
}) {
  const { text } = useWarGraphText();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const ended = civ?.endedYear !== undefined && civ.endedYear <= year;
  const unborn = civ !== undefined && civ.foundedYear > year;
  const state = ended
    ? text('ended', { year: civ.endedYear })
    : unborn
      ? text('unborn', { year: civ.foundedYear })
      : undefined;
  const action = leadsToPage ? 'openRealm' : chosen ? 'showAll' : 'showRealm';
  const label = `${[name, wars, state].filter(Boolean).join(' · ')}. ${text(action, { realm: name })}`;

  const reach = place.r + 9;
  const away = { x: Math.cos(place.angle), y: Math.sin(place.angle) };
  const upright = !radial && Math.abs(away.x) < 0.2;
  const leftward = away.x < -1e-9;
  const x = place.x + away.x * reach;
  const y = place.y + away.y * (upright ? reach + 4 : reach);
  const degrees = (place.angle * 180) / Math.PI + (leftward ? 180 : 0);

  return (
    <Choice
      label={label}
      pressed={chosen}
      link={leadsToPage}
      onChoose={onChoose}
      onHover={setHovered}
      onFocus={setFocused}
    >
      <title>{label}</title>
      <circle
        cx={place.x}
        cy={place.y}
        r={place.r + 4}
        fill="transparent"
        stroke={hovered || focused || chosen ? 'var(--ink)' : 'none'}
        strokeWidth={1.5}
      />
      <circle
        cx={place.x}
        cy={place.y}
        r={place.r}
        fill={unborn ? 'none' : colour}
        fillOpacity={ended ? 0.35 : 1}
        stroke={colour}
        strokeOpacity={ended || unborn ? 0.6 : 1}
      />
      <text
        x={x}
        y={y}
        textAnchor={upright ? 'middle' : leftward ? 'end' : 'start'}
        dominantBaseline="central"
        transform={radial ? `rotate(${degrees.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})` : undefined}
        fontSize={NAME_SIZE}
        fontWeight={chosen ? 600 : 400}
        fill={ended || unborn ? 'var(--ink-faint)' : 'var(--ink)'}
        aria-hidden
      >
        {shortName(name)}
      </text>
    </Choice>
  );
}

function LinkWars({ world, link, heading }: { world: World; link: WarLink; heading: string }) {
  const { t } = useWarGraphText();
  return (
    <>
      <h3 className="mb-2">{heading}</h3>
      <ul className="space-y-1">
        {link.wars.map((war) => (
          <li key={war.id} className="flex flex-wrap items-baseline gap-x-2">
            <EntityLink world={world} id={war.id} />
            <span className="he-data text-[var(--ink-faint)]">{yearRange(war.startYear, war.endYear)}</span>
            <span className="text-[var(--ink-faint)]">
              {t(CAUSE_LABELS[war.cause] ?? war.cause)} · {t(OUTCOME_LABELS[war.outcome] ?? war.outcome)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function RealmsApart({ world, label, ids }: { world: World; label: string; ids: EntityId[] }) {
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="he-label">{label}</span>
      {ids.map((id) => (
        <EntityLink key={id} world={world} id={id} />
      ))}
    </div>
  );
}
