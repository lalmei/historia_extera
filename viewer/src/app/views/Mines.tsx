import { EntityLink, Panel } from '../components/common';
import { halfGone, type ExportSeam } from '../features/mines.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { EntityId } from '../types';

/** The seams known in one region, on its page and on the page of the town that mines them. */
export function MinesPanel({ world, regionId, townId }: { world: World; regionId: EntityId; townId?: EntityId }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'mines', key, data);
  const deposit = world.export.features?.mines?.deposits.find(one => one.regionId === regionId);
  if (!deposit || (townId && deposit.townId !== townId && !deposit.seams.some(seam => seam.foundBy === townId))) return null;

  const open = deposit.seams.filter(seam => seam.gaveOutYear === undefined).length;
  return (
    <Panel title={tr('title')}>
      <p className="mb-2 text-sm text-[var(--ink-soft)]">
        {deposit.workedOutYear !== undefined ? tr('workedOut', { year: deposit.workedOutYear })
          : tr(open === 1 ? 'open.one' : 'open.other', { count: open })}
      </p>
      <ol className="divide-y divide-[var(--rule)] text-sm">
        {deposit.seams.map((seam, i) => (
          <li key={i} className="grid gap-1 py-2 sm:grid-cols-[1fr_9rem] sm:gap-x-4">
            <div>
              <p className="font-medium">{tr(`metal.${seam.metal}`)}</p>
              <p className="text-xs text-[var(--ink-soft)]">
                {tr(`grade.${seam.grade}`)}{seam.deep && `, ${tr('deep')}`}
                {!townId && <> · {tr('foundBy')} <EntityLink world={world} id={seam.foundBy} /></>}
              </p>
              <p className="text-xs text-[var(--ink-soft)]">{story(seam, tr)}</p>
            </div>
            <Left seam={seam} text={seam.gaveOutYear !== undefined ? tr('nothingLeft') : tr('left', {
              share: Math.max(0.01, seam.left).toLocaleString(numberLocale(language), { style: 'percent' }),
            })} />
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}

function story(seam: ExportSeam, tr: (key: string, data?: Record<string, string | number>) => string) {
  if (seam.workedFrom === undefined) return tr('neverWorked', { found: seam.foundYear });
  const parts = [seam.gaveOutYear === undefined
    ? tr('workedSince', { from: seam.workedFrom })
    : tr('workedUntil', { from: seam.workedFrom, to: seam.gaveOutYear })];
  const half = halfGone(seam);
  if (half !== undefined && seam.gaveOutYear === undefined) parts.push(tr('halfGone', { year: half }));
  return parts.join(' · ');
}

function Left({ seam, text }: { seam: ExportSeam; text: string }) {
  return (
    <div className="self-center">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--rule)]" aria-hidden="true">
        <div className="h-full bg-[var(--accent)]" style={{ width: `${seam.left * 100}%` }} />
      </div>
      <p className="mt-1 text-xs tabular-nums text-[var(--ink-faint)]">{text}</p>
    </div>
  );
}
