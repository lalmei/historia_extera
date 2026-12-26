import type { ReactNode } from 'react';
import { translateIn } from '../i18n/translations.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { proseText } from '../i18n/prose.ts';
import { isLegend, type Accounts } from '../legends';
import { townsHolding } from '../readers';
import type { World } from '../store';
import type { Artifact, EntityId } from '../types';
import { Badge, EntityLink, Panel } from './common';

/** What later books say of a person, side by side, apart from what the chronicle says they did. */
export function LaterAccounts({ world, figureId, accounts, year }: {
  world: World;
  figureId: EntityId;
  accounts: Accounts;
  year: number;
}) {
  const { language } = useLanguage();
  const t = (key: string) => translateIn(language, 'legends', key);

  return (
    <Panel title={t('title')}>
      <p className="text-sm text-[var(--ink-soft)]">{t('intro')}</p>
      {accounts.onlyRetellings && <p className="mt-2 text-sm font-medium">{t('onlyRetellings')}</p>}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {accounts.books.map((book) => {
          const told = book.tomeContents?.told;
          const say = (text?: string) => text && proseText(world, language, text, { subject: figureId });
          const lines: [string, ReactNode][] = [
            ['turn', say(told?.turn)],
            ['motive', say(told?.motive)],
            ['companion', told?.companionId && <EntityLink world={world} id={told.companionId} />],
            ['ending', say(told?.ending)],
          ];
          return (
            <section key={book.id} className="border-l border-[var(--line)] pl-3 text-sm">
              <h3 className="font-medium"><EntityLink world={world} id={book.id} /></h3>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-faint)]">
                <Badge tone={isLegend(book) ? 'accent' : 'muted'}>{t(isLegend(book) ? 'tale' : 'life')}</Badge>
                <span className="tabular-nums">{book.createdYear}</span>
                {townsHolding(book, year).length === 0 && <span>{t('gone')}</span>}
              </p>
              <dl className="mt-2 space-y-1.5">
                {lines.map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-xs text-[var(--ink-faint)]">{t(key)}</dt>
                    <dd>{value || <span className="text-[var(--ink-faint)]">{t('untold')}</span>}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

/** Says before a tale is read that it is one, and which books it was made from. */
export function LegendNote({ world, artifact }: { world: World; artifact: Artifact }) {
  const { language } = useLanguage();
  return (
    <div className="mb-4 border-l-2 border-[var(--primary)] pl-3 text-sm">
      <p className="font-medium">{translateIn(language, 'legends', 'note')}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[var(--ink-soft)]">
        <span>{translateIn(language, 'legends', 'madeFrom')}</span>
        {(artifact.tomeContents?.sources ?? []).map((id) => <EntityLink key={id} world={world} id={id} />)}
      </p>
    </div>
  );
}
