import {
  CATEGORIES, MODES, aboutYours, changesHistory, choose, chosenBy, countIn, isChosen, modeOf, needs, needsEnding,
  type Chosen,
} from '../../newWorld/options.ts';
import { USUAL_GROWTH, USUAL_HARSHNESS } from '../../rerun.mjs';
import { useCreationText } from './text';

/** How hard bad seasons can be made here. The command line takes any number from 0 to 300. */
const HARSHNESS = [50, 100, 150, 200, 300];

/** How fast villages can be made to grow here, in thousandths a year. The command line takes any number from 2 to 40. */
const GROWTH = [5, 10, 20, 30];

/** The ready-made choices, and the reader's own once a box has been ticked by hand. */
export function ModePicker({ chosen, disabled, onChange }: {
  chosen: Chosen;
  disabled: boolean;
  onChange: (chosen: Chosen) => void;
}) {
  const { tr } = useCreationText();
  const mode = modeOf(chosen);
  return (
    <div>
      <div className="he-label">{tr('mode.label')}</div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {MODES.map((one) => (
          <button
            key={one}
            type="button"
            disabled={disabled}
            aria-pressed={mode === one}
            onClick={() => onChange(chosenBy(one))}
            className={`rounded border p-3 text-left disabled:opacity-40 ${
              mode === one ? 'border-[var(--primary)] bg-[var(--input)]' : 'border-[var(--hairline)] hover:border-[var(--primary)]'
            }`}
          >
            <span className="block text-sm font-semibold">{tr(`mode.${one}`)}</span>
            <span className="mt-1 block text-xs leading-relaxed text-[var(--ink-soft)]">{tr(`mode.${one}Info`)}</span>
          </button>
        ))}
      </div>
      {!mode && (
        <p role="status" className="mt-2 text-xs text-[var(--ink-soft)]">
          <strong className="font-semibold text-[var(--ink)]">{tr('mode.custom')}.</strong> {tr('mode.customInfo')}
        </p>
      )}
    </div>
  );
}

export type CategoryName = (typeof CATEGORIES)[number][0];

/** The options of one category, each saying what it does and where it shows. */
export function OptionList({ category, chosen, own, disabled, onChange }: {
  category: CategoryName;
  chosen: Chosen;
  /** What the reader brings: some options say nothing without it. */
  own: { peoples: boolean; ending: boolean };
  disabled: boolean;
  onChange: (chosen: Chosen) => void;
}) {
  const { tr, feature, count } = useCreationText();
  const names: readonly string[] = CATEGORIES.find(([name]) => name === category)![1];
  // "All" leaves the reader's own peoples alone, as the ready-made choices do.
  const everything = names.filter((name) => !aboutYours(name));
  return (
    <div>
      <div className="flex gap-2 text-xs">
        <button type="button" className="he-btn-secondary px-2.5 py-1 disabled:opacity-40" disabled={disabled} onClick={() => onChange(choose(chosen, everything, true))}>
          {tr('option.all')}
        </button>
        <button type="button" className="he-btn-secondary px-2.5 py-1 disabled:opacity-40" disabled={disabled} onClick={() => onChange(choose(chosen, names, false))}>
          {tr('option.none')}
        </button>
      </div>
      <ul className="mt-3 divide-y divide-[var(--rule)]">
        {names.map((name) => {
          const on = isChosen(chosen, name);
          const whole = needs(name);
          const missing = aboutYours(name) && !own.peoples ? tr('option.yours')
            : needsEnding(name) && !own.ending ? tr('option.ending') : undefined;
          return (
            <li key={name} className={whole ? 'pl-6' : ''}>
              <label className="flex cursor-pointer items-start gap-3 py-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 accent-[var(--primary)]"
                  checked={on}
                  disabled={disabled}
                  onChange={(event) => onChange(choose(chosen, [name], event.target.checked))}
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="font-medium">{feature(name, 'label')}</span>
                    <span className={`text-xs ${changesHistory(name) ? 'text-[var(--accent)]' : 'text-[var(--ink-faint)]'}`}>
                      {tr(changesHistory(name) ? 'option.changes' : 'option.adds')}
                    </span>
                  </span>
                  <span className="mt-1 block leading-relaxed text-[var(--ink-soft)]">{feature(name, 'description')}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-[var(--ink-soft)]">
                    <span className="text-[var(--ink-faint)]">{tr('option.example')}</span> {feature(name, 'example')}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--ink-faint)]">
                    {tr('option.where')} {feature(name, 'where')}
                    {whole && <> {tr('option.needs', { name: feature(whole, 'label') })}</>}
                  </span>
                  {missing && <span className={`mt-0.5 block text-xs ${on ? 'text-[var(--accent)]' : 'text-[var(--ink-faint)]'}`}>{missing}</span>}
                </span>
              </label>
              {name === 'hard-seasons' && on && (
                <Strength label={tr('harshness.label')} value={chosen.harshness ?? USUAL_HARSHNESS} steps={HARSHNESS} disabled={disabled}
                  say={(one) => (HARSHNESS.includes(one) ? tr(`harshness.${one}`) : `${one} %`)}
                  onChange={(harshness) => onChange({ ...chosen, harshness })} />
              )}
              {name === 'births-and-deaths' && on && (
                <Strength label={tr('growth.label')} value={chosen.growth ?? USUAL_GROWTH} steps={GROWTH} disabled={disabled}
                  say={(one) => (GROWTH.includes(one) ? tr(`growth.${one}`) : tr('growth.other', { n: count(one / 10, 1) }))}
                  onChange={(growth) => onChange({ ...chosen, growth })} />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** How many of a category's options are on, for its heading. */
export function useCategoryCount() {
  const { tr } = useCreationText();
  return (category: CategoryName, chosen: Chosen) => {
    const names = CATEGORIES.find(([name]) => name === category)![1];
    return tr('option.on', { n: countIn(chosen, names), total: names.length });
  };
}

/** How strong a chosen option is. A number that is not one of the steps, from the command line, is offered as well. */
function Strength({ label, value, steps, disabled, say, onChange }: {
  label: string; value: number; steps: number[]; disabled?: boolean; say: (one: number) => string; onChange: (one: number) => void;
}) {
  return (
    <label className="mb-3 ml-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>{label}</span>
      <select
        className="rounded border border-[var(--rule)] bg-[var(--input)] px-2 py-1 text-sm"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {[...new Set([...steps, value])].sort((a, b) => a - b).map((one) => <option key={one} value={one}>{say(one)}</option>)}
      </select>
    </label>
  );
}
