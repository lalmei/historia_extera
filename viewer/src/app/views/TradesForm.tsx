import { useMemo } from 'react';
import { Panel } from '../components/common';
import { Amount, BOX, Choice, Entries, FAINT, Faults, GRID, SaveBar, Words, type Option } from '../components/formParts';
import { usePageText } from '../i18n/pageText';
import { translateIn } from '../i18n/translations';
import {
  CRAFTS, faultsOfTrades, TIERS, TRADE_NEEDS, TRADES_FILE, tradesChanged, tradesFile, tradesOf,
  type Pack, type PackRename, type PackTrade, type PackTrades,
} from '../pack';
import { saveText } from '../saveText';
import { FAMILIES, TRADE_NAMES, tradeName } from '../trades';
import { CRAFT_LABELS, type Craft } from '../types';

/** The form in which an author renames, removes and adds trades of the towns. */
export function TradesForm({ pack, onChange }: { pack: Pack; onChange: (next: PackTrades) => void }) {
  const t = usePageText();
  const { language } = t;
  const trades = tradesOf(pack);
  const faults = faultsOfTrades(trades);
  const set = (values: Partial<PackTrades>) => onChange({ ...trades, ...values });

  const [all, removable] = useMemo(() => {
    const options = Object.keys(TRADE_NAMES)
      .map((id): Option => [id, tradeName(id, language)])
      .sort((a, b) => a[1].localeCompare(b[1], language));
    const crafts = new Set(CRAFTS.map((craft) => craft.toLowerCase()));
    return [options, options.filter(([id]) => !crafts.has(id))];
  }, [language]);
  // A trade the file names and the list does not have stays in sight, to be corrected.
  const which = (options: readonly Option[], id: string, put: (id: string) => void) => (
    <Choice
      label={t('Which trade')} value={id} blank={t('Choose')}
      options={id && !options.some(([one]) => one === id) ? [...options, [id, id]] : options}
      onChange={(one) => put(one ?? '')}
    />
  );
  const names = <T extends PackRename>(one: T, put: (next: T) => void) => (
    <>
      <Words label={t('Name in English')} value={one.en} onChange={(en) => put({ ...one, en })} />
      <Words label={t('Name in French')} value={one.fr} onChange={(fr) => put({ ...one, fr })} />
    </>
  );

  return (
    <>
      <Panel title="Trades">
        <p className={FAINT}>
          {t('What the people of the towns live by, in the whole world. These changes touch no event: the same seed tells the same history. Write names in the plural. A language left empty keeps the usual word.')}
        </p>
        <Entries
          title={t('Trades under another name')} add={t('Rename a trade')} items={trades.rename} fresh={{ id: '' } as PackRename}
          onChange={(rename) => set({ rename })}
          render={(one, put) => <>{which(all, one.id, (id) => put({ ...one, id }))}{names(one, put)}</>}
        />
        <Entries
          title={t('Trades that do not exist')} add={t('Remove a trade')} items={trades.forbid.map((id) => ({ id }))} fresh={{ id: '' }}
          onChange={(gone) => set({ forbid: gone.map(({ id }) => id) })}
          render={(one, put) => which(removable, one.id, (id) => put({ id }))}
        />
        <Entries
          title={t('Trades of your own')} add={t('Add a trade')} items={trades.add}
          fresh={{ id: '', family: 'Metal', tier: 'Town', weight: 0.1 } as PackTrade}
          onChange={(add) => set({ add })}
          render={(one, put) => (
            <>
              <Words label={t('Id, a short word for the file')} value={one.id} onChange={(id) => put({ ...one, id: id ?? '' })} />
              {names(one, put)}
              <Choice
                required label={t('Kind of work')} value={one.family}
                options={FAMILIES.map((family) => [family, translateIn(language, 'trades', `family.${family}`)])}
                onChange={(family) => put({ ...one, family })}
              />
              <Choice
                required label={t('Smallest place that has it')} value={one.tier}
                options={TIERS.map((tier) => [tier, t(tier)])}
                onChange={(tier) => put({ ...one, tier })}
              />
              <Amount
                label={t('How common it is: a smith is 1, a tailor 0.55, a hatter 0.12')} step="any"
                value={one.weight} onChange={(weight) => put({ ...one, weight })}
              />
              <Choice
                label={t('Specialty of a craft')} value={one.craft} blank={t('Of none')}
                options={CRAFTS.map((craft) => [craft, t(CRAFT_LABELS[craft as Craft])])}
                onChange={(craft) => put({ ...one, craft })}
              />
              <label className="flex items-center gap-2 sm:mt-7">
                <input type="checkbox" className={BOX} checked={one.onTheLand ?? false} onChange={(event) => put({ ...one, onTheLand: event.target.checked || undefined })} />
                {t('A living off the land, not a shop')}
              </label>
              <fieldset className="sm:col-span-2 lg:col-span-3">
                <legend className="text-[var(--ink-faint)]">{t('What the place must have, all of it')}</legend>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  {TRADE_NEEDS.map((need) => (
                    <label key={need} className="flex items-center gap-2">
                      <input
                        type="checkbox" className={BOX} checked={one.needs?.includes(need) ?? false}
                        onChange={(event) => {
                          const needs = event.target.checked ? [...one.needs ?? [], need] : (one.needs ?? []).filter((other) => other !== need);
                          put({ ...one, needs: needs.length > 0 ? needs : undefined });
                        }}
                      />
                      {t(`need:${need}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
        />
      </Panel>
      <SaveBar
        name={TRADES_FILE}
        where={t('Put it beside pack.json. It takes the place of the trades written there, and pack.json does not change.')}
        changed={tradesChanged(pack)}
        wrong={faults.length}
        onSave={() => saveText(TRADES_FILE, tradesFile(trades), 'application/json')}
        onBack={() => onChange(pack.tradesBefore ? JSON.parse(pack.tradesBefore) as PackTrades : { rename: [], forbid: [], add: [] })}
      >
        <Faults faults={faults} />
      </SaveBar>
    </>
  );
}
