import { Panel } from '../components/common';
import { readCraftSupplyHistory } from '../craftSupplyHistory';
import { useLanguage } from '../i18n/LanguageProvider';
import type { Settlement } from '../types';

export function CraftSupplyHistory({ settlement }: { settlement: Settlement }) {
  const { language } = useLanguage();
  if (!settlement.craftSupplyChanges?.length) return null;

  const { title, intro, earlier, rows } = readCraftSupplyHistory(settlement, language);
  return (
    <Panel title={title}>
      <p className="mb-3 text-sm text-[var(--ink-soft)]">{intro}</p>
      <Changes rows={rows.slice(0, 6)} />
      {rows.length > 6 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-[var(--accent)]">{earlier} ({rows.length - 6})</summary>
          <div className="mt-2">
            <Changes rows={rows.slice(6)} />
          </div>
        </details>
      )}
    </Panel>
  );
}

function Changes({ rows }: { rows: ReturnType<typeof readCraftSupplyHistory>['rows'] }) {
  return (
    <ol className="divide-y divide-[var(--rule)] text-sm">
      {rows.map(row => (
        <li key={row.year} className="grid gap-1 py-2 sm:grid-cols-[1fr_auto] sm:gap-x-4">
          <div>
            <p className="font-medium">{row.label}</p>
            {row.notes.map(note => <p key={note} className="text-[var(--ink-soft)]">{note}</p>)}
          </div>
          <div className="tabular-nums sm:text-right">
            <p>{row.support}</p>
            <p className="text-[var(--ink-soft)]">{row.comparison}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
