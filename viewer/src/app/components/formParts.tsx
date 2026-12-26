import type { ReactNode } from 'react';
import { Badge, Panel } from './common';
import { usePageText } from '../i18n/pageText';
import type { Fault } from '../schedule';
import type { Temper } from '../types';

/** What the forms that edit a pack are made of. */
export const FIELD = 'w-full rounded border border-[var(--rule)] bg-[var(--input)] px-2 py-1.5';
export const LINK = 'text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';
export const BOX = 'accent-[var(--primary)]';
export const FAINT = 'text-sm text-[var(--ink-faint)]';
export const GRID = 'mt-3 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3';

export const TRAITS: Readonly<Record<Temper, string>> = {
  aggression: 'Aggression', expansionism: 'Expansionism', piety: 'Piety',
  tradition: 'Tradition', mercantile: 'Mercantile', learning: 'Learning',
};

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[var(--ink-faint)]">{label}</span>
      {children}
    </label>
  );
}

export function Year({ label, value, range, onChange }: {
  label: string; value: number; range: [number, number]; onChange: (year: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number" min={range[0]} max={range[1]} step={1}
        value={Number.isNaN(value) ? '' : value}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className={FIELD}
      />
    </Field>
  );
}

export function Faults({ faults }: { faults: readonly Fault[] }) {
  const t = usePageText();
  if (faults.length === 0) return null;
  return (
    <ul role="alert" className="mt-2 space-y-1 text-sm">
      {faults.map(({ text, values }) => (
        <li key={`${text} ${values?.name ?? ''}`} className="flex items-baseline gap-2">
          <Badge tone="accent">{t('To correct')}</Badge>
          <span>{t(text, values && { ...values, name: t(String(values.name ?? '')) })}</span>
        </li>
      ))}
    </ul>
  );
}

export type Option = readonly [value: string, label: string];

export const shown = (value: number | undefined) => (value === undefined || Number.isNaN(value) ? '' : value);

export function Words({ label, value, suggestions, onChange }: {
  label: string; value: string | undefined; suggestions?: readonly string[]; onChange: (value: string | undefined) => void;
}) {
  const list = suggestions && `words-${suggestions.join('|')}`;
  return (
    <Field label={label}>
      <input type="text" className={FIELD} list={list} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)} />
      {suggestions && <datalist id={list}>{suggestions.map((one) => <option key={one} value={one} />)}</datalist>}
    </Field>
  );
}

export function Amount({ label, value, step, placeholder, onChange }: {
  label: string; value: number | undefined; step?: 'any'; placeholder?: string; onChange: (value: number | undefined) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number" step={step ?? 1} className={FIELD} placeholder={placeholder} value={shown(value)}
        onChange={(event) => onChange(Number.isNaN(event.target.valueAsNumber) ? undefined : event.target.valueAsNumber)}
      />
    </Field>
  );
}

export function Choice({ label, value, options, blank, required, onChange }: {
  label: string;
  value: string | undefined;
  options: readonly Option[];
  /** Words for no choice. Left out, the engine decides. */
  blank?: string;
  required?: boolean;
  onChange: (value: string | undefined) => void;
}) {
  const t = usePageText();
  return (
    <Field label={label}>
      <select className={FIELD} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
        {!required && <option value="">{blank ?? t('Let the engine decide')}</option>}
        {options.map(([one, words]) => <option key={one} value={one}>{words}</option>)}
      </select>
    </Field>
  );
}

/** A list of entries, each with several fields. What is emptied is left out of the file. */
export function Entries<T extends object>({ title, add, items, fresh, render, onChange }: {
  title: string;
  add: string;
  items: readonly T[];
  fresh: T;
  render: (item: T, put: (next: T) => void) => ReactNode;
  onChange: (items: T[]) => void;
}) {
  const t = usePageText();
  return (
    <section className="mt-4">
      <h4 className="text-sm font-medium">{title}</h4>
      {items.map((item, index) => (
        <div key={index} className="mt-2 border-t border-[var(--rule)] pb-2">
          <div className={GRID}>
            {render(item, (next) => onChange(items.map((one, at) => (at === index
              ? Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)) as T
              : one))))}
          </div>
          <button type="button" onClick={() => onChange(items.filter((_, at) => at !== index))} className={`${LINK} mt-2 text-sm`}>{t('Remove')}</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, fresh])} className={`${LINK} mt-2 text-sm`}>{add}</button>
    </section>
  );
}

export function SaveBar({ name, where, changed, wrong, busy, onSave, onBack, children }: {
  name: string;
  where: string;
  changed: boolean;
  wrong: number;
  busy?: boolean;
  onSave: () => void;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const t = usePageText();
  return (
    <Panel>
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onSave} disabled={!changed || wrong > 0 || busy} className="he-btn-primary px-4 py-2 text-sm disabled:opacity-40">
          {t('Save {file}', { file: name })}
        </button>
        {changed && onBack && !busy && (
          <button type="button" onClick={onBack} className="he-btn-secondary px-3 py-2 text-sm">{t('Undo these changes')}</button>
        )}
        <span className={FAINT}>
          {wrong > 0
            ? t.count(wrong, '{n} thing must be corrected first.', '{n} things must be corrected first.')
            : busy ? t('Finish the open entry first.')
            : changed ? where : t('Nothing changed yet.')}
        </span>
      </div>
    </Panel>
  );
}
