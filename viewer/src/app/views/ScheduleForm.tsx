import { useMemo, useState } from 'react';
import { PageTitle, Panel } from '../components/common';
import { Faults, Field, FIELD, LINK, TRAITS, Year } from '../components/formParts';
import { usePageText, type PageText } from '../i18n/pageText';
import { href } from '../router';
import { saveText } from '../saveText';
import {
  CAUSES, entriesOf, faultsOf, freshId, has, keepDraft, KINDS, savedDraft, scheduleFile, sorted, TEMPERS, tidy,
  type Entry, type Kind,
} from '../schedule';
import type { World } from '../store';
import { CAUSE_LABELS, type Authored, type CasusBelli } from '../types';


const HINTS: Readonly<Record<Kind, string>> = {
  Contact: 'From this year on the two know of each other, however far apart they live.',
  Tension: 'Each thinks ill of the other until the last year. War becomes likely, never certain.',
  War: 'The first attacks the second, at the best moment of these years. Who wins is simulated.',
  Truce: 'A war between them ends, and none begins until the last year.',
  Alliance: 'They are allies for these years, whatever they think of each other.',
  Opinion: 'What the first thinks of the second becomes this, then changes freely.',
  Values: 'The temper of the realm changes, then drifts as usual.',
  RulerDies: 'Whoever reigns that year dies.',
};

/** The form in which an author writes what should happen between their peoples, and when. */
export function ScheduleForm({ world, authored }: { world: World; authored: Authored }) {
  const t = usePageText();
  const { startYear, endYear } = world.export.meta;
  const original = useMemo(() => entriesOf(authored), [authored]);
  const [entries, setEntries] = useState<Entry[]>(() => savedDraft(world) ?? original);
  const [open, setOpen] = useState<Entry>();
  const changed = JSON.stringify(entries) !== JSON.stringify(original);
  const faults = useMemo(
    () => new Map(entries.map((entry) => [entry.id, faultsOf(world, entry, entries)])),
    [world, entries],
  );
  const wrong = [...faults.values()].filter((all) => all.length > 0).length;
  const adopted = authored.schedule.filter((one) => one.adopted).length;

  const change = (next: Entry[]) => {
    const now = sorted(next);
    setEntries(now);
    keepDraft(world, JSON.stringify(now) === JSON.stringify(original) ? undefined : now);
  };
  const begin = () => setOpen({
    id: '', do: 'Contact', people: authored.peoples[0]?.id ?? '', with: authored.peoples[1]?.id,
    fromYear: Math.round((startYear + endYear) / 2), toYear: Math.round((startYear + endYear) / 2) + 20,
  });
  const keep = (entry: Entry) => {
    const kept = tidy(entry);
    change(entry.id
      ? entries.map((one) => (one.id === entry.id ? kept : one))
      : [...entries, { ...kept, id: freshId(kept, [...entries, ...authored.schedule as Entry[]]) }]);
    setOpen(undefined);
  };
  const save = () => saveText('schedule.json', `${JSON.stringify(scheduleFile(entries, endYear), null, 2)}\n`, 'application/json');

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t('Written history')}
        title={t('Edit the schedule')}
        meta={<a href={href('/authored')} className={LINK}>{t('All written peoples')}</a>}
      />
      <Panel>
        <p className="text-sm leading-relaxed">
          {t('Write what should happen between your peoples, and when. Your written facts always win over it. This world does not change: save the file, put it beside pack.json and make a new world.')}
        </p>
      </Panel>

      {open ? (
        <EntryForm
          key={open.id || 'new'}
          world={world}
          authored={authored}
          entry={open}
          others={entries}
          onKeep={keep}
          onCancel={() => setOpen(undefined)}
        />
      ) : (
        <button type="button" onClick={begin} className="he-btn-primary px-4 py-2 text-sm">{t('Add an entry')}</button>
      )}

      <Panel title="Schedule">
        {entries.length === 0 ? (
          <p className="text-sm text-[var(--ink-faint)]">{t('Nothing was scheduled.')}</p>
        ) : (
          <ul className="space-y-3">
            {entries.map((entry) => (
              <li key={entry.id} className="border-t border-[var(--rule)] pt-3 text-sm first:border-0 first:pt-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="he-data shrink-0 text-[var(--ink-faint)]">
                    {entry.fromYear === entry.toYear ? entry.fromYear : `${entry.fromYear} → ${entry.toYear}`}
                  </span>
                  <strong className="font-medium">{t(`do:${entry.do}`)}</strong>
                  <span>{sides(authored, entry)}</span>
                  <span className="text-[var(--ink-faint)]">{details(t, entry)}</span>
                  <span className="ml-auto flex gap-3 text-xs">
                    <button type="button" onClick={() => setOpen(entry)} className={LINK}>{t('Change')}</button>
                    <button
                      type="button"
                      onClick={() => {
                        change(entries.filter((one) => one.id !== entry.id));
                        if (open?.id === entry.id) setOpen(undefined);
                      }}
                      className={LINK}
                    >
                      {t('Remove')}
                    </button>
                  </span>
                </div>
                {entry.text && <p className="mt-1 leading-relaxed">{entry.text}</p>}
                {entry.note && <p className="mt-1 text-[var(--ink-faint)]">{t('Note: {note}', { note: entry.note })}</p>}
                <Faults faults={faults.get(entry.id) ?? []} />
              </li>
            ))}
          </ul>
        )}
        {adopted > 0 && (
          <p className="mt-4 text-sm text-[var(--ink-faint)]">
            {t.count(adopted, '{n} adopted entry is not shown: it stays in its own file.', '{n} adopted entries are not shown: they stay in their own files.')}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--rule)] pt-4">
          <button
            type="button"
            onClick={save}
            disabled={wrong > 0 || open !== undefined}
            className="he-btn-primary px-4 py-2 text-sm disabled:opacity-40"
          >
            {t('Save the file')}
          </button>
          {changed && (
            <button
              type="button"
              onClick={() => { change(original); setOpen(undefined); }}
              className="he-btn-secondary px-3 py-2 text-sm"
            >
              {t('Go back to this world’s schedule')}
            </button>
          )}
          <span className="text-sm text-[var(--ink-faint)]">
            {wrong > 0
              ? t.count(wrong, '{n} entry must be corrected first.', '{n} entries must be corrected first.')
              : open !== undefined ? t('Finish the open entry first.')
              : t(changed ? 'Your draft is kept in this browser.' : 'Nothing changed yet.')}
          </span>
        </div>
      </Panel>
    </div>
  );
}

function EntryForm({ world, authored, entry, others, onKeep, onCancel }: {
  world: World;
  authored: Authored;
  entry: Entry;
  others: readonly Entry[];
  onKeep: (entry: Entry) => void;
  onCancel: () => void;
}) {
  const t = usePageText();
  const [draft, setDraft] = useState(entry);
  const [tried, setTried] = useState(false);
  const set = (values: Partial<Entry>) => setDraft((now) => ({ ...now, ...values }));
  const single = !has.window(draft.do);
  const faults = faultsOf(world, tidy(draft), others);
  const { startYear, endYear } = world.export.meta;
  const peoples = authored.peoples.map((people) => <option key={people.id} value={people.id}>{people.name}</option>);

  const choose = (kind: Kind) => set({
    do: kind,
    // A usual value to start from, when what was there means nothing for this kind.
    level: kind === 'Tension' ? 0.6 : kind === 'Opinion' ? 0 : undefined,
    values: kind === 'Values' ? draft.values ?? {} : undefined,
    with: has.other(kind) ? draft.with ?? authored.peoples.find((people) => people.id !== draft.people)?.id : undefined,
    toYear: has.window(kind) && draft.toYear <= draft.fromYear ? Math.min(endYear, draft.fromYear + 20) : draft.toYear,
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (faults.length === 0) onKeep(draft);
      }}
      className="rounded-lg border border-[var(--primary)] bg-[var(--panel)] p-4"
    >
      <h2 className="he-label">{t(entry.id ? 'Change an entry' : 'New entry')}</h2>
      <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('What happens')}>
          <select className={FIELD} value={draft.do} onChange={(event) => choose(event.target.value as Kind)}>
            {KINDS.map((kind) => <option key={kind} value={kind}>{t(`do:${kind}`)}</option>)}
          </select>
        </Field>
        <Field label={t(draft.do === 'War' ? 'Who attacks' : draft.do === 'Opinion' ? 'Who thinks so' : 'People')}>
          <select className={FIELD} value={draft.people} onChange={(event) => set({ people: event.target.value })}>{peoples}</select>
        </Field>
        {has.other(draft.do) && (
          <Field label={t(draft.do === 'War' ? 'Who is attacked' : draft.do === 'Opinion' ? 'Of whom' : 'With')}>
            <select className={FIELD} value={draft.with ?? ''} onChange={(event) => set({ with: event.target.value })}>{peoples}</select>
          </Field>
        )}
        <Year label={t(single ? 'Year' : draft.do === 'War' ? 'Not before' : 'First year')} value={draft.fromYear} range={[startYear, endYear]} onChange={(fromYear) => set({ fromYear })} />
        {!single && (
          <Year label={t(draft.do === 'War' ? 'Not after' : 'Last year')} value={draft.toYear} range={[startYear, endYear]} onChange={(toYear) => set({ toYear })} />
        )}
        {has.level(draft.do) && (
          <Field label={draft.do === 'Tension'
            ? t('How strong: {level}', { level: t.decimal(draft.level ?? 0) })
            : t('Opinion: {level}', { level: t.decimal(draft.level ?? 0) })}
          >
            <input
              type="range"
              min={draft.do === 'Tension' ? 0.05 : -1}
              max={1}
              step={0.05}
              value={draft.level ?? 0}
              onChange={(event) => set({ level: Number(event.target.value) })}
              className="w-full accent-[var(--primary)]"
            />
            <span className="flex justify-between text-xs text-[var(--ink-faint)]">
              <span>{t(draft.do === 'Tension' ? 'slight' : 'hatred')}</span>
              <span>{t(draft.do === 'Tension' ? 'extreme' : 'friendship')}</span>
            </span>
          </Field>
        )}
        {has.cause(draft.do) && (
          <Field label={t(draft.do === 'War' ? 'What it is over' : 'What a war would be over')}>
            <select
              className={FIELD}
              value={draft.over ?? ''}
              onChange={(event) => set({ over: (event.target.value || undefined) as CasusBelli | undefined })}
            >
              <option value="">{t('Let the engine decide')}</option>
              {CAUSES.map((cause) => <option key={cause} value={cause}>{t(CAUSE_LABELS[cause])}</option>)}
            </select>
          </Field>
        )}
      </div>
      {draft.do === 'Values' && (
        <fieldset className="mt-4 text-sm">
          <legend className="text-[var(--ink-faint)]">{t('Tick the traits that change')}</legend>
          <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPERS.map((trait) => {
              const value = draft.values?.[trait];
              const put = (next: number | undefined) => {
                const { [trait]: _, ...rest } = draft.values ?? {};
                set({ values: next === undefined ? rest : { ...rest, [trait]: next } });
              };
              return (
                <div key={trait}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={value !== undefined} onChange={(event) => put(event.target.checked ? 0.5 : undefined)} className="accent-[var(--primary)]" />
                    {t(TRAITS[trait])}{value !== undefined && ` · ${t.decimal(value)}`}
                  </label>
                  {value !== undefined && (
                    <input
                      type="range" min={0} max={1} step={0.05} value={value} aria-label={t(TRAITS[trait])}
                      onChange={(event) => put(Number(event.target.value))}
                      className="w-full accent-[var(--primary)]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <Field label={t('Your words, printed in the chronicle')}>
          <textarea className={FIELD} rows={2} value={draft.text ?? ''} onChange={(event) => set({ text: event.target.value })} />
        </Field>
        <Field label={t('Note for yourself')}>
          <textarea className={FIELD} rows={2} value={draft.note ?? ''} onChange={(event) => set({ note: event.target.value })} />
        </Field>
      </div>
      <p className="mt-3 text-sm text-[var(--ink-faint)]">{t(HINTS[draft.do])}</p>
      {(tried || entry.id !== '') && <Faults faults={faults} />}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className="he-btn-primary px-4 py-2 text-sm">{t(entry.id ? 'Keep the change' : 'Add')}</button>
        <button type="button" onClick={onCancel} className="he-btn-secondary px-3 py-2 text-sm">{t('Cancel')}</button>
      </div>
    </form>
  );
}

function sides(authored: Authored, entry: Entry): string {
  const name = (id: string | undefined) => authored.peoples.find((people) => people.id === id)?.name ?? id ?? '';
  return entry.with
    ? `${name(entry.people)} ${has.direction(entry.do) ? '→' : '–'} ${name(entry.with)}`
    : name(entry.people);
}

function details(t: PageText, entry: Entry): string {
  return [
    entry.level === undefined ? undefined : t('level {level}', { level: t.decimal(entry.level) }),
    entry.over && t(CAUSE_LABELS[entry.over]),
    entry.values && TEMPERS.filter((trait) => entry.values?.[trait] !== undefined)
      .map((trait) => `${t(TRAITS[trait])} ${t.decimal(entry.values![trait]!)}`).join(', '),
  ].filter(Boolean).join(' · ');
}
