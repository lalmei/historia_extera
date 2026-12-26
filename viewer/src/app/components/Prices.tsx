import { useState } from 'react';
import type { Coin } from '../features/markets';
import { usePageText } from '../i18n/pageText';
import {
  GOOD_LABELS, realmMarketOf, realmPrices, townMarketOf, townPrices, widestGap, type PriceLine, type PriceStory,
} from '../prices';
import type { World } from '../store';
import type { EntityId, TradeRoute } from '../types';
import { EntityLink, Panel } from './common';

const INK = ['var(--accent)', 'var(--ink-soft)'];

/** A realm's prices, one small line a good, with the state of its coin underneath. */
export function RealmPrices({ world, realm }: { world: World; realm: EntityId }) {
  const t = usePageText();
  const market = realmMarketOf(world, realm);
  if (!market || !market.prices[0]?.length) return null;

  return (
    <Panel title="Prices through the years">
      <PriceCharts
        world={world}
        stories={realmPrices(world, market)}
        marks={(market.coin?.changes ?? []).filter((one) => !one.reform).map((one) => one.year)}
      />
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
        {t('In the realm’s own coin, against a usual price of 100.')}
        {(market.shortages?.length ?? 0) > 0 && ` ${t('Shaded: hard to find.')}`}
        {market.coin?.changes?.length ? ` ${t('Dotted: less silver in the coin.')}` : ''}
      </p>
      <CoinHistory world={world} coin={market.coin} />
    </Panel>
  );
}

function CoinHistory({ world, coin }: { world: World; coin?: Coin }) {
  const t = usePageText();
  const changes = coin?.changes ?? [];

  return (
    <div className="mt-4 border-t border-[var(--rule)] pt-3 text-sm">
      <p>
        {!coin
          ? t('It never struck coin of its own.')
          : coin.silver >= 0.995
            ? t('It has struck its own coin since {year}, and the silver in it is good.', { year: coin.since })
            : t('It has struck its own coin since {year}. Only {share} of the first silver is left in it.', {
              year: coin.since, share: t.percent(coin.silver),
            })}
      </p>
      {changes.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[var(--accent)]">
            {t.count(changes.length, 'The coin changed {n} time', 'The coin changed {n} times')}
          </summary>
          <ol className="mt-2 divide-y divide-[var(--rule)]">
            {changes.map((one) => (
              <li key={one.year} className="flex gap-3 py-1.5">
                <span className="w-12 shrink-0 tabular-nums text-[var(--ink-faint)]">{one.year}</span>
                <span>
                  {one.reform
                    ? t('Good silver again')
                    : t('Down to {share} of the first silver', { share: t.percent(one.silver) })}
                  {one.rulerId && (
                    <span className="text-[var(--ink-soft)]"> · <EntityLink world={world} id={one.rulerId} /></span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

/** What a town paid, and the years its market fell apart. */
export function TownPrices({ world, town }: { world: World; town: EntityId }) {
  const t = usePageText();
  const market = townMarketOf(world, town);
  if (!market || market.years.length < 2) return null;

  return (
    <Panel title="Prices at its market">
      <PriceCharts world={world} stories={townPrices(world, [market])} marks={market.ruined} />
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
        {t('Written down every five years, against a usual price of 100.')}
        {market.ruined?.length ? ` ${t('Dotted: the market was ruined.')}` : ''}
      </p>
    </Panel>
  );
}

/** The same goods at both ends of a route, which is what makes it worth the walk. */
export function RoutePrices({ world, route }: { world: World; route: TradeRoute }) {
  const t = usePageText();
  const ends = [route.settlementAId, route.settlementBId];
  const markets = ends.map((id) => townMarketOf(world, id));
  if (!markets[0] || !markets[1]) return null;

  const stories = townPrices(world, [markets[0], markets[1]], route.foundedYear, route.endedYear);
  if (stories[0].lines.some((line) => line.years.length < 2)) return null;
  const gap = widestGap(stories);

  return (
    <Panel title="Prices at both ends">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {ends.map((id, index) => (
          <span key={id} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: INK[index] }} />
            <EntityLink world={world} id={id} />
          </span>
        ))}
      </div>
      <PriceCharts world={world} stories={stories} />
      <p className="mt-3 text-sm text-[var(--ink-soft)]">
        {gap
          ? t.rich(`${GOOD_LABELS[gap.good]} was the widest gap: {percent} dearer at {town} while the route was open.`, {
            percent: t.percent(gap.percent / 100),
            town: <EntityLink world={world} id={ends[gap.dearer]} />,
          })
          : t('The two ends paid much the same for everything.')}
      </p>
    </Panel>
  );
}

function PriceCharts({ world, stories, marks }: { world: World; stories: PriceStory[]; marks?: number[] }) {
  // One scale for every good, so that the worst of them stands out.
  const top = Math.max(150, ...stories.flatMap((story) => story.lines.flatMap((line) => line.values)));
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {stories.map((story) => <PriceChart key={story.good} world={world} story={story} top={top} marks={marks} />)}
    </div>
  );
}

function PriceChart({ world, story, top, marks = [] }: {
  world: World;
  story: PriceStory;
  top: number;
  marks?: number[];
}) {
  const t = usePageText();
  const { startYear, endYear } = world.export.meta;
  const [year, setYear] = useState<number>();
  const width = 300, height = 52;
  const x = (at: number) => ((at - startYear) / Math.max(1, endYear - startYear)) * width;
  const y = (value: number) => height - (value / top) * (height - 4);

  const said = year === undefined
    ? t('dearest {n}', { n: story.lines.map((line) => Math.max(...line.values)).join(' / ') })
    : `${year} · ${story.lines.map((line) => valueAt(line, year) ?? '–').join(' / ')}`;
  const label = t(GOOD_LABELS[story.good]);

  return (
    <figure>
      <figcaption className="mb-1 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-[var(--ink-soft)]">{label}</span>
        <span className="tabular-nums text-[var(--ink-faint)]">{said}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-14 w-full touch-none"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}: ${t('dearest {n}', { n: story.lines.map((line) => Math.max(...line.values)).join(' / ') })}`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setYear(Math.round(startYear + (event.clientX - box.left) / Math.max(1, box.width) * (endYear - startYear)));
        }}
        onPointerLeave={() => setYear(undefined)}
      >
        {story.scarce.map((one) => (
          <rect key={one.from} x={x(one.from)} y={0} width={Math.max(1, x(one.to) - x(one.from))} height={height}
            fill="var(--ink)" fillOpacity={0.12} />
        ))}
        <line x1={0} x2={width} y1={y(100)} y2={y(100)} stroke="var(--rule)" vectorEffect="non-scaling-stroke" />
        {marks.map((one) => (
          <line key={one} x1={x(one)} x2={x(one)} y1={0} y2={height} stroke="var(--ink-faint)"
            strokeDasharray="1 3" vectorEffect="non-scaling-stroke" />
        ))}
        {story.lines.map((line, index) => (
          <path key={index} fill="none" stroke={INK[index]} strokeWidth={1.4} vectorEffect="non-scaling-stroke"
            d={line.years.map((at, one) => `${one === 0 ? 'M' : 'L'}${x(at)} ${y(line.values[one])}`).join('')} />
        ))}
      </svg>
    </figure>
  );
}

/** The last price written down by a year, or nothing outside the years it was kept. */
function valueAt(line: PriceLine, year: number): number | undefined {
  if (line.years.length === 0 || year < line.years[0] || year > line.years[line.years.length - 1] + 4) return undefined;
  let found = line.values[0];
  for (let index = 0; index < line.years.length && line.years[index] <= year; index++) found = line.values[index];
  return found;
}
