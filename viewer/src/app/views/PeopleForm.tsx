import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { dateOf } from '../adoption';
import { Badge, PageTitle, Panel } from '../components/common';
import {
  Amount, BOX, Choice, Entries, FAINT, Faults, Field, FIELD, GRID, LINK, SaveBar, shown, TRAITS, Words, type Option,
} from '../components/formParts';
import { usePageText, type PageText } from '../i18n/pageText';
import {
  asKind, countFaults, dated, datingOf, datingsOf, FACT_KINDS, FATES, KNOWN_FOR, PLACE_KINDS, WAYS, factHas, FAITH_CHOICES, FAMILIES,
  faultsOfFact, faultsOfPeople, faultsOfTrades, firstOf, freshHandle, GOVERNMENTS, historyChanged, historyFile, HOME_BIOMES,
  keepPack, NAME_USES, newPeople, PackError, placed, PROHIBITIONS, pruned, readPack, savedPack, sheetChanged,
  sheetFile, sheetName, SUCCESSIONS, TITLES, townsOf, tradesChanged,
  type Dating, type FaithChoice, type Pack, type PackEra, type PackFact, type PackFaith, type PackHistory,
  type PackPeople, type Sheet,
} from '../pack';
import { href } from '../router';
import { saveText } from '../saveText';
import { CAUSES, TEMPERS, type Fault } from '../schedule';
import type { World } from '../store';
import { TradesForm } from './TradesForm';
import {
  FATE_LABELS, HOLY_SITE_LABELS, SPECIALIZATION_LABELS, AFTERLIFE_LABELS, AUTHORITY_LABELS, CAUSE_LABELS, CLERGY_LABELS, DEITY_LABELS, DIET_LABELS, DOGMA_LABELS,
  DRESS_LABELS, FESTIVAL_LABELS, PRAYER_LABELS, SOUL_LABELS, SUCCESSION_LABELS, WEALTH_LABELS,
} from '../types';

const WAY_LABELS = {
  Settled: 'In towns and villages',
  Herding: 'With its herds, moving with the seasons',
  Caravans: 'In the desert, from well to well and with caravans',
  Ice: 'In the cold, after the reindeer or the beasts of the sea',
} as const;

const FAITH_LABELS: Readonly<Record<FaithChoice, { label: string; words: Readonly<Record<string, string>> }>> = {
  deity: { label: 'Deity', words: DEITY_LABELS },
  afterlife: { label: 'Afterlife', words: AFTERLIFE_LABELS },
  soul: { label: 'Soul', words: SOUL_LABELS },
  authority: { label: 'Authority', words: AUTHORITY_LABELS },
  clergy: { label: 'Clergy', words: CLERGY_LABELS },
  wealth: { label: 'Wealth of the clergy', words: WEALTH_LABELS },
  dogma: { label: 'What it preaches', words: DOGMA_LABELS },
  prayer: { label: 'Prayer', words: PRAYER_LABELS },
  diet: { label: 'Diet', words: DIET_LABELS },
  dress: { label: 'Dress', words: DRESS_LABELS },
  festival: { label: 'Festival', words: FESTIVAL_LABELS },
};
const TITLE_LABELS: Readonly<Record<(typeof TITLES)[number], string>> = {
  ruler: 'Ruler', regent: 'Regent', consort: 'Consort', marshal: 'Marshal', highPriest: 'High priest',
  governor: 'Governor', guildMaster: 'Guild master', recruit: 'Recruit', soldier: 'Soldier [rank]',
  fileLeader: 'File leader', captain: 'Captain', commander: 'Commander',
  copyist: 'Copyist', secretary: 'Secretary', libraryKeeper: 'Library keeper', universityMaster: 'University master',
  rector: 'Rector',
};
const USE_LABELS: Readonly<Record<string, string>> = {
  ListFirst: 'The listed names, then others in the same style',
  StyleOnly: 'Only the style: every name is invented',
  ListOnly: 'Only the listed names',
};
const DATING_LABELS: Readonly<Record<Dating, string>> = {
  at: 'In one year', range: 'From one year to another', always: 'The whole run',
};

/** The form in which an author corrects their peoples and the facts of their history. */
export function PeopleForm({ world }: { world: World }) {
  const t = usePageText();
  const [pack, setPack] = useState<Pack | undefined>(savedPack);
  const [chosen, setChosen] = useState<string>();
  const [inTrades, setInTrades] = useState(false);
  const [trouble, setTrouble] = useState<Fault>();
  const [adding, setAdding] = useState<string>();
  const folder = useRef<HTMLInputElement>(null);
  const { endYear } = world.export.meta;

  const change = (next: Pack | undefined) => { setPack(next); keepPack(next); };
  const open = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    try {
      const files = [...list].map((file) => ({ path: file.webkitRelativePath || file.name, text: () => file.text() }));
      change(await readPack(files));
      setChosen(undefined);
      setInTrades(false);
      setTrouble(undefined);
    } catch (error) {
      setTrouble(error instanceof PackError ? error.fault : { text: 'This folder could not be read.' });
    }
  };

  const people = inTrades ? undefined : pack?.peoples.find((one) => one.sheet.id === chosen) ?? pack?.peoples[0];
  const faults = useMemo(
    () => new Map(pack?.peoples.map((one) => [one.sheet.id, faultsOfPeople(pack, one)])),
    [pack],
  );
  const wrongTrades = useMemo(() => (pack ? faultsOfTrades(pack.trades).length : 0), [pack]);
  const touched = pack !== undefined
    && (tradesChanged(pack) || pack.peoples.some((one) => sheetChanged(one) || historyChanged(one)));
  const put = (next: PackPeople) =>
    change({ ...pack!, peoples: pack!.peoples.map((one) => (one.sheet.id === next.sheet.id ? next : one)) });

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t('Written history')}
        title={t('Edit the peoples')}
        meta={<a href={href('/authored')} className={LINK}>{t('All written peoples')}</a>}
      />
      <Panel>
        <p className="text-sm leading-relaxed">
          {t('Open the folder that holds your pack.json. The page only reads it, and nothing leaves your computer. Your changes come back as files that you put in the folder yourself. What you leave empty is drawn by the engine.')}
        </p>
        <input
          ref={folder}
          type="file"
          multiple
          className="hidden"
          aria-label={t('Open my folder')}
          onChange={(event) => { void open(event.target.files); event.target.value = ''; }}
          {...{ webkitdirectory: '' } as InputHTMLAttributes<HTMLInputElement>}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => folder.current?.click()}
            className={`${pack ? 'he-btn-secondary' : 'he-btn-primary'} px-4 py-2 text-sm`}
          >
            {t(pack ? 'Open the folder again' : 'Open my folder')}
          </button>
          {pack && (
            <span className={FAINT}>
              {t(touched
                ? 'Your draft is kept in this browser. Opening the folder again replaces it.'
                : 'Nothing changed yet.')}
            </span>
          )}
        </div>
        {trouble && <Faults faults={[trouble]} />}
      </Panel>

      {pack && (
        <nav className="flex flex-wrap items-center gap-2" aria-label={t('Peoples')}>
          {pack.peoples.map((one) => {
            const wrong = countFaults(faults.get(one.sheet.id)!);
            return (
              <button
                key={one.sheet.id}
                type="button"
                aria-pressed={one === people}
                onClick={() => { setChosen(one.sheet.id); setInTrades(false); }}
                className={`${one === people ? 'he-btn-primary' : 'he-btn-secondary'} px-3 py-1.5 text-sm`}
              >
                {one.sheet.name || one.sheet.id}{(sheetChanged(one) || historyChanged(one)) && ' *'}{wrong > 0 && ` (${wrong})`}
              </button>
            );
          })}
          {adding === undefined ? (
            <button type="button" onClick={() => setAdding('')} className={`${LINK} ml-2 text-sm`}>{t('Add a people')}</button>
          ) : (
            <form
              className="flex items-center gap-2 text-sm"
              onSubmit={(event) => {
                event.preventDefault();
                if (!adding.trim()) return;
                const next = newPeople(adding, pack.peoples);
                change({ ...pack, peoples: [...pack.peoples, next] });
                setChosen(next.sheet.id);
                setInTrades(false);
                setAdding(undefined);
              }}
            >
              <input autoFocus className={FIELD} placeholder={t('Name')} aria-label={t('Name')} value={adding} onChange={(event) => setAdding(event.target.value)} />
              <button type="submit" className="he-btn-primary px-3 py-1.5">{t('Add')}</button>
              <button type="button" onClick={() => setAdding(undefined)} className={LINK}>{t('Cancel')}</button>
            </form>
          )}
          <button
            type="button"
            aria-pressed={inTrades}
            onClick={() => setInTrades(true)}
            className={`${inTrades ? 'he-btn-primary' : 'he-btn-secondary'} ml-auto px-3 py-1.5 text-sm`}
          >
            {t('Trades')}{tradesChanged(pack) && ' *'}{wrongTrades > 0 && ` (${wrongTrades})`}
          </button>
        </nav>
      )}

      {pack && inTrades && <TradesForm pack={pack} onChange={(trades) => change({ ...pack, trades })} />}

      {pack && people && (
        <PeopleEditor
          key={people.sheet.id}
          pack={pack}
          people={people}
          endYear={endYear}
          faults={faults.get(people.sheet.id)!}
          onChange={put}
          onDiscard={people.before.sheet === undefined
            ? () => { change({ ...pack, peoples: pack.peoples.filter((one) => one !== people) }); setChosen(undefined); }
            : undefined}
        />
      )}
    </div>
  );
}

function PeopleEditor({ pack, people, endYear, faults, onChange, onDiscard }: {
  pack: Pack;
  people: PackPeople;
  endYear: number;
  faults: ReturnType<typeof faultsOfPeople>;
  onChange: (next: PackPeople) => void;
  /** Only for a people added here. */
  onDiscard?: () => void;
}) {
  const t = usePageText();
  const { sheet, history } = people;
  const [busy, setBusy] = useState(false);
  const inHistory = [...faults.eras, ...faults.facts].filter((all) => all.length > 0).length;
  const setSheet = (next: Sheet) => onChange({ ...people, sheet: next });
  const setHistory = (values: Partial<PackHistory>) => onChange({ ...people, history: { ...history, ...values } });

  return (
    <>
      <SheetEditor pack={pack} people={people} endYear={endYear} onChange={setSheet} />
      <SaveBar
        name={sheetName(sheet.id)}
        where={t('Put it beside pack.json. It takes the place of what pack.json says of this people, and pack.json does not change.')}
        changed={sheetChanged(people)}
        wrong={faults.sheet.length}
        onSave={() => saveText(sheetName(sheet.id), sheetFile(sheet), 'application/json')}
        onBack={people.before.sheet === undefined ? undefined : () => setSheet(JSON.parse(people.before.sheet!) as Sheet)}
      >
        <Faults faults={faults.sheet} />
        {onDiscard && <button type="button" onClick={onDiscard} className={`${LINK} mt-3 text-sm`}>{t('Remove this people')}</button>}
      </SaveBar>

      <ErasEditor people={people} endYear={endYear} faults={faults.eras} onChange={(eras) => setHistory({ eras })} />
      <FactsEditor
        pack={pack}
        people={people}
        endYear={endYear}
        faults={faults.facts}
        onChange={(facts) => setHistory({ facts })}
        onBusy={setBusy}
      />
      <SaveBar
        name={`${sheet.id}.json`}
        where={t('Put it in the history folder, in place of the old one. Keep a copy of the old one.')}
        changed={historyChanged(people)}
        wrong={inHistory}
        busy={busy}
        onSave={() => saveText(`${sheet.id}.json`, historyFile(history), 'application/json')}
        onBack={() => onChange({ ...people, history: JSON.parse(people.before.history) as PackHistory })}
      >
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className={BOX} checked={history.renounce ?? false} onChange={(event) => setHistory({ renounce: event.target.checked || undefined })} />
          {t('Rulers step down when their written reign is over, rather than dying')}
        </label>
        {people.comments && <p className={`mt-2 ${FAINT}`}>{t('The comments of the old file are not in the new one.')}</p>}
      </SaveBar>
    </>
  );
}

// ---- The sheet. ----

function SheetEditor({ pack, people, endYear, onChange }: {
  pack: Pack; people: PackPeople; endYear: number; onChange: (next: Sheet) => void;
}) {
  const t = usePageText();
  const { sheet } = people;
  const { language, homeland, faith } = sheet;
  /** Changes one field. An empty one is left out of the file. */
  const set = <K extends keyof Sheet>(key: K, value: Sheet[K] | undefined) => {
    const next = { ...sheet, [key]: typeof value === 'object' && value !== null && !Array.isArray(value) ? pruned(value) : value };
    if (key !== 'name' && (next[key] === undefined || next[key] === '')) delete next[key];
    onChange(next);
  };
  const setHome = (values: Partial<NonNullable<Sheet['homeland']>>) => set('homeland', { ...homeland, ...values });
  const setFaith = (values: Partial<PackFaith>) => set('faith', { ...faith, ...values });
  const mode = language === undefined ? '' : language.blend !== undefined ? 'blend' : 'names';
  const lists = [...new Set([...pack.lists, ...(language?.names ? [language.names] : [])])];

  return (
    <Panel title="The people">
      <div className={GRID}>
        <Words label={t('Name')} value={sheet.name} onChange={(name) => set('name', name ?? '')} />
        <When
          label={t('Year it appears')}
          hint={sheet.appears === undefined ? t('empty: the first year') : undefined}
          endYear={endYear}
          date={sheet.appears === undefined ? undefined : -sheet.appears}
          onChange={(date) => set('appears', date === undefined ? undefined : Math.max(1, -date))}
        />
        <Words label={t('Capital')} value={sheet.capital} onChange={(capital) => set('capital', capital)} />
        <Choice
          label={t('What the capital is known for')}
          value={sheet.capitalKnownFor}
          options={KNOWN_FOR.map((one) => [one, t(SPECIALIZATION_LABELS[one])])}
          onChange={(one) => set('capitalKnownFor', one)}
        />
        <Choice
          label={t('How it lives')}
          value={sheet.way}
          options={WAYS.map((one) => [one, t(WAY_LABELS[one])])}
          onChange={(one) => set('way', one)}
        />
        <Choice label={t('Government')} value={sheet.government} options={GOVERNMENTS.map((one) => [one, t(one)])} onChange={(one) => set('government', one)} />
        <Choice label={t('Succession')} value={sheet.succession} options={SUCCESSIONS.map((one) => [one, t(SUCCESSION_LABELS[one])])} onChange={(one) => set('succession', one)} />
        <Amount label={t('Years a ruler serves, 0 for life')} value={sheet.termYears} onChange={(years) => set('termYears', years)} />
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className={BOX} checked={sheet.provisional ?? false} onChange={(event) => set('provisional', event.target.checked || undefined)} />
        {t('The text of this people is not final')}
      </label>

      <Part title={t('Temper')} count={Object.keys(sheet.values ?? {}).length}>
        <div className={GRID}>
          {TEMPERS.map((trait) => (
            <Share key={trait} label={t(TRAITS[trait])} value={sheet.values?.[trait]} onChange={(value) => set('values', { ...sheet.values, [trait]: value })} />
          ))}
        </div>
      </Part>

      <Part title={t('Homeland')} count={Object.keys(homeland ?? {}).length}>
        <p className={`mt-2 ${FAINT}`}>{t('Climates, the best first: click them in order.')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {HOME_BIOMES.map((biome) => {
            const all = homeland?.biomes ?? [];
            const place = all.indexOf(biome);
            return (
              <button
                key={biome}
                type="button"
                aria-pressed={place >= 0}
                onClick={() => setHome({ biomes: place >= 0 ? all.filter((one) => one !== biome) : [...all, biome] })}
                className={`${place >= 0 ? 'he-btn-primary' : 'he-btn-secondary'} px-2.5 py-1 text-xs`}
              >
                {place >= 0 && `${place + 1}. `}{t(biome)}
              </button>
            );
          })}
        </div>
        <div className={GRID}>
          <YesNo label={t('By the sea')} value={homeland?.coastal} onChange={(coastal) => setHome({ coastal })} />
          <YesNo label={t('On a river')} value={homeland?.river} onChange={(river) => setHome({ river })} />
          <div>
            <label className="flex items-center gap-2 text-[var(--ink-faint)]">
              <input type="checkbox" className={BOX} checked={homeland?.latitude !== undefined} onChange={(event) => setHome({ latitude: event.target.checked ? [0, 0.5] : undefined })} />
              {t('Latitude, 0 north to 1 south')}
            </label>
            {homeland?.latitude && (
              <span className="mt-1 flex gap-2">
                {([0, 1] as const).map((end) => (
                  <input
                    key={end} type="number" min={0} max={1} step={0.05} className={FIELD}
                    aria-label={t(end === 0 ? 'Latitude, from' : 'Latitude, to')}
                    value={shown(homeland.latitude![end])}
                    onChange={(event) => {
                      const next: [number, number] = [...homeland.latitude!];
                      next[end] = event.target.valueAsNumber;
                      setHome({ latitude: next });
                    }}
                  />
                ))}
              </span>
            )}
          </div>
          <Amount label={t('Exact place, x')} value={homeland?.x} onChange={(x) => setHome({ x })} />
          <Amount label={t('Exact place, z')} value={homeland?.z} onChange={(z) => setHome({ z })} />
        </div>
      </Part>

      <Part title={t('Names')} count={(language ? 1 : 0) + (sheet.houses?.length ? 1 : 0)}>
        <div className={GRID}>
          <Choice
            label={t('Names of people and places')}
            value={mode || undefined}
            options={[['names', t('A list of my own')], ['blend', t('Families of languages')]]}
            onChange={(next) => set('language', next === 'names' ? { names: lists[0] ?? '' } : next === 'blend' ? { blend: ['latin'] } : undefined)}
          />
          {mode === 'names' && (
            <>
              <Choice label={t('List')} value={language?.names} options={lists.map((one) => [one, one])} onChange={(names) => onChange({ ...sheet, language: { ...language, names } })} />
              <Choice label={t('How it is used')} value={language?.use ?? 'ListFirst'} required options={NAME_USES.map((one) => [one, t(USE_LABELS[one]!)])} onChange={(use) => set('language', { ...language, use })} />
            </>
          )}
        </div>
        {mode === 'blend' && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {FAMILIES.map((family) => {
              const all = language?.blend ?? [];
              return (
                <label key={family} className="flex items-center gap-2">
                  <input
                    type="checkbox" className={BOX} checked={all.includes(family)}
                    onChange={(event) => onChange({ ...sheet, language: { blend: event.target.checked ? [...all, family] : all.filter((one) => one !== family) } })}
                  />
                  {t(`family:${family}`)}
                </label>
              );
            })}
          </div>
        )}
        <div className="mt-3 text-sm">
          <Field label={t('Houses, one on each line, the first being the first to reign')}>
            <Lines value={sheet.houses ?? []} onChange={(houses) => set('houses', houses.length > 0 ? houses : undefined)} />
          </Field>
        </div>
      </Part>

      <Part title={t('Titles')} count={Object.keys(sheet.titles ?? {}).length}>
        <div className={GRID}>
          {TITLES.map((title) => (
            <Words key={title} label={t(TITLE_LABELS[title])} value={sheet.titles?.[title]} onChange={(word) => set('titles', { ...sheet.titles, [title]: word })} />
          ))}
        </div>
      </Part>

      <Part title={t('First faith')} count={Object.keys(faith ?? {}).length}>
        <div className={GRID}>
          <Words label={t('Name')} value={faith?.name} onChange={(name) => setFaith({ name })} />
          {(Object.keys(FAITH_CHOICES) as FaithChoice[]).map((key) => (
            <Choice
              key={key}
              label={t(FAITH_LABELS[key].label)}
              value={faith?.[key]}
              options={FAITH_CHOICES[key].map((one) => [one, t(FAITH_LABELS[key].words[one]!)])}
              onChange={(one) => setFaith({ [key]: one })}
            />
          ))}
          <YesNo label={t('Celibate clergy')} value={faith?.celibateClergy} onChange={(celibateClergy) => setFaith({ celibateClergy })} />
          <Share label={t('Fervour')} value={faith?.fervour} onChange={(fervour) => setFaith({ fervour })} />
          <Share label={t('Zealotry')} value={faith?.zealotry} onChange={(zealotry) => setFaith({ zealotry })} />
          <Share label={t('Tolerance')} value={faith?.tolerance} onChange={(tolerance) => setFaith({ tolerance })} />
          <YesNo label={t('The only faith of this people, for good, and nobody else’s')} value={faith?.only} onChange={(only) => setFaith({ only })} />
          <YesNo label={t('It has priests')} value={faith?.priests} onChange={(priests) => setFaith({ priests })} />
          <YesNo label={t('The ruler is its high priest')} value={faith?.rulerLeads} onChange={(rulerLeads) => setFaith({ rulerLeads })} />
        </div>
        <Entries
          title={t('Gods')} add={t('Add a god')} items={faith?.gods ?? []} fresh={{ name: '' }}
          onChange={(gods) => setFaith({ gods })}
          render={(god, put) => (
            <>
              <Words label={t('Name')} value={god.name} onChange={(name) => put({ ...god, name: name ?? '' })} />
              <Words label={t('Title or byname')} value={god.title} onChange={(title) => put({ ...god, title })} />
              <Prose label={t('In your words')} value={god.text} onChange={(text) => put({ ...god, text })} />
            </>
          )}
        />
        <Entries
          title={t('Beliefs and rites')} add={t('Add a belief')} items={faith?.beliefs ?? []} fresh={{ title: '', text: '' }}
          onChange={(beliefs) => setFaith({ beliefs })}
          render={(belief, put) => (
            <>
              <Words label={t('Title')} value={belief.title} onChange={(title) => put({ ...belief, title: title ?? '' })} />
              <Prose label={t('In your words')} value={belief.text} onChange={(text) => put({ ...belief, text: text ?? '' })} />
            </>
          )}
        />
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" className={BOX} checked={faith?.places !== undefined} onChange={(event) => setFaith({ places: event.target.checked ? [] : undefined })} />
          {t('Only the holy places listed here, or none')}
        </label>
        {faith?.places && (
          <Entries
            title={t('Holy places')} add={t('Add a holy place')} items={faith.places} fresh={{ kind: 'Sanctuary', name: '' }}
            onChange={(places) => setFaith({ places })}
            render={(place, put) => (
              <>
                <Words label={t('Name; {town} stands for the town', { town: '{town}' })} value={place.name} onChange={(name) => put({ ...place, name: name ?? '' })} />
                <Choice
                  required label={t('Kind')} value={place.kind}
                  options={PLACE_KINDS.map((one) => [one, t(HOLY_SITE_LABELS[one])])}
                  onChange={(kind) => put({ ...place, kind: kind! })}
                />
                <Words label={t('Its town; empty: every town has one')} value={place.at} onChange={(at) => put({ ...place, at })} />
                <When label={t('Year it was made; empty: as old as its town')} endYear={endYear} date={place.since} onChange={(since) => put({ ...place, since })} />
                <YesNo label={t('Outside the town')} value={place.outside} onChange={(outside) => put({ ...place, outside })} />
                <Prose label={t('In your words')} value={place.text} onChange={(text) => put({ ...place, text })} />
              </>
            )}
          />
        )}
      </Part>

      <div className="mt-4 text-sm">
        <Field label={t('Note for yourself')}>
          <textarea className={FIELD} rows={2} value={sheet.note ?? ''} onChange={(event) => set('note', event.target.value)} />
        </Field>
      </div>
    </Panel>
  );
}

// ---- The history. ----

function ErasEditor({ people, endYear, faults, onChange }: {
  people: PackPeople; endYear: number; faults: readonly Fault[][]; onChange: (eras: PackEra[]) => void;
}) {
  const t = usePageText();
  const { eras } = people.history;
  const put = (index: number, values: Partial<PackEra>) =>
    onChange(eras.map((era, at) => {
      if (at !== index) return era;
      const next = { ...era, ...values };
      if (next.invent === undefined) delete next.invent;
      return next;
    }));
  const add = () => {
    const from = eras.length > 0 ? Math.max(...eras.map((era) => era.to)) : -(people.sheet.appears ?? endYear);
    // No room after the last one: the author moves whichever of the two they meant to.
    const start = from >= 0 ? -1 : from;
    onChange([...eras, { id: freshHandle('era', eras.map((era) => era.id)), title: '', from: start, to: Math.min(0, start + 100) }]);
  };
  return (
    <Panel title="Eras" actions={<button type="button" onClick={add} className={`${LINK} text-sm`}>{t('Add an era')}</button>}>
      {eras.length === 0 && <p className={FAINT}>{t('No era is written.')}</p>}
      <ul className="space-y-4">
        {eras.map((era, index) => (
          <li key={index} className="border-t border-[var(--rule)] pt-3 first:border-0 first:pt-0">
            <div className="grid items-start gap-3 text-sm sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr_auto]">
              <Words label={t('Title')} value={era.title} onChange={(title) => put(index, { title: title ?? '' })} />
              <When label={t('First year')} endYear={endYear} date={era.from} onChange={(from) => put(index, { from: from ?? Number.NaN })} />
              <When label={t('Last year')} endYear={endYear} date={era.to} onChange={(to) => put(index, { to: to ?? Number.NaN })} />
              <Choice
                label={t('What the engine may add')}
                value={era.invent ?? 'Free'}
                required
                options={[['Free', t('Anything that fits')], ['Minor', t('No war of its own')]]}
                onChange={(invent) => put(index, { invent: invent === 'Free' ? undefined : invent })}
              />
              <button type="button" onClick={() => onChange(eras.filter((_, at) => at !== index))} className={`${LINK} text-xs sm:mt-7`}>{t('Remove')}</button>
            </div>
            <Faults faults={faults[index] ?? []} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function FactsEditor({ pack, people, endYear, faults, onChange, onBusy }: {
  pack: Pack;
  people: PackPeople;
  endYear: number;
  faults: readonly Fault[][];
  onChange: (facts: PackFact[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const t = usePageText();
  const { facts } = people.history;
  const [open, setOpen] = useState<number | 'new'>();
  useEffect(() => { onBusy(open !== undefined); }, [open, onBusy]);
  const nameOf = (id: string | undefined) => pack.peoples.find((one) => one.sheet.id === id)?.sheet.name ?? id;

  const keep = (fact: PackFact) => {
    if (open === 'new') {
      const words = [fact.kind, fact.name].filter(Boolean).join(' ');
      const id = freshHandle(words, [...facts, ...people.adopted].map((one) => one.id));
      onChange(placed(facts, { ...fact, id }, (one) => firstOf(one) ?? -Infinity));
    } else onChange(facts.map((one, index) => (index === open ? fact : one)));
    setOpen(undefined);
  };
  const editor = (fact: PackFact) => (
    <FactForm
      pack={pack} people={people} endYear={endYear} fact={fact} fresh={open === 'new'}
      others={[...facts.filter((one) => one !== fact), ...people.adopted]}
      onKeep={keep} onCancel={() => setOpen(undefined)}
    />
  );

  return (
    <Panel
      title="Facts"
      actions={open === undefined && (
        <button type="button" onClick={() => setOpen('new')} className={`${LINK} text-sm`}>{t('Add a fact')}</button>
      )}
    >
      {open === 'new' && editor({ id: '', kind: 'Text', at: -Math.min(100, people.sheet.appears ?? 100) })}
      {facts.length === 0 && open === undefined && <p className={FAINT}>{t('No fact is written.')}</p>}
      <ul className="space-y-3">
        {facts.map((fact, index) => (
          <li key={fact.id || index} className="border-t border-[var(--rule)] pt-3 text-sm first:border-0 first:pt-0">
            {open === index ? editor(fact) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="he-data shrink-0 text-[var(--ink-faint)]">{yearsText(t, fact, endYear)}</span>
                  <span className="text-[var(--ink-faint)]">{t(`fact:${fact.kind}`)}</span>
                  {fact.name && <strong className="font-medium">{fact.name}</strong>}
                  {fact.what && <span>{fact.what.map((what) => t(`never:${what}`)).join(', ')}</span>}
                  {fact.with && <span>{t('with {name}', { name: nameOf(fact.with) })}</span>}
                  <span className="text-xs text-[var(--ink-faint)]">{fact.id}</span>
                  {open === undefined && (
                    <span className="ml-auto flex gap-3 text-xs">
                      <button type="button" onClick={() => setOpen(index)} className={LINK}>{t('Change')}</button>
                      <button type="button" onClick={() => onChange(facts.filter((_, at) => at !== index))} className={LINK}>{t('Remove')}</button>
                    </span>
                  )}
                </div>
                {fact.text && <p className="mt-1 leading-relaxed">{fact.text}</p>}
                <Faults faults={faults[index] ?? []} />
              </>
            )}
          </li>
        ))}
      </ul>
      {people.adopted.length > 0 && (
        <p className={`mt-4 ${FAINT}`}>
          {t.count(people.adopted.length, '{n} adopted fact is not shown: it stays in its own file.', '{n} adopted facts are not shown: they stay in their own files.')}
        </p>
      )}
    </Panel>
  );
}

function FactForm({ pack, people, endYear, fact, fresh, others, onKeep, onCancel }: {
  pack: Pack;
  people: PackPeople;
  endYear: number;
  fact: PackFact;
  fresh: boolean;
  others: readonly PackFact[];
  onKeep: (fact: PackFact) => void;
  onCancel: () => void;
}) {
  const t = usePageText();
  const [draft, setDraft] = useState(fact);
  const [tried, setTried] = useState(false);
  const set = (values: Partial<PackFact>) => setDraft((now) => {
    const next = { ...now, ...values };
    for (const key of Object.keys(values) as (keyof PackFact)[]) {
      const value = next[key];
      if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete next[key];
    }
    return next;
  });
  const { kind } = draft;
  const dating = datingOf(draft);
  const datings = datingsOf(kind);
  // A new fact gets its id once kept; until then any free one stands for it.
  const faults = faultsOfFact(pack, people, fresh ? { ...draft, id: '\u0000' } : draft, others);
  const apart = kind === 'Never' && draft.what?.length === 1 && draft.what[0] === 'Contact';
  const foreign = pack.peoples.filter((one) => one.sheet.id !== people.sheet.id).map((one): Option => [one.sheet.id, one.sheet.name]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (faults.length === 0) onKeep(draft);
      }}
      className="mb-4 rounded-lg border border-[var(--primary)] p-4 text-sm"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Choice
          label={t('Kind of fact')} value={kind} required
          options={FACT_KINDS.map((one) => [one, t(`fact:${one}`)])}
          onChange={(next) => setDraft(asKind(draft, next as PackFact['kind']))}
        />
        {datings.length > 1 && (
          <Choice
            label={t('When')} value={dating} required
            options={datings.map((one) => [one, t(DATING_LABELS[one])])}
            onChange={(next) => setDraft(dated(draft, next as Dating))}
          />
        )}
        {dating === 'at' && <When label={t('Year')} endYear={endYear} date={draft.at} onChange={(at) => setDraft({ ...draft, at: at ?? Number.NaN })} />}
        {dating === 'range' && (
          <>
            <When label={t('First year')} endYear={endYear} date={draft.from} onChange={(from) => setDraft({ ...draft, from: from ?? Number.NaN })} />
            <When label={t('Last year')} endYear={endYear} date={draft.to} onChange={(to) => setDraft({ ...draft, to: to ?? Number.NaN })} />
          </>
        )}
        {factHas.name(kind) && (
          <Words
            label={t(factHas.town(kind) && kind !== 'TownLost' ? 'Town, or empty for the whole people'
              : kind === 'TownLost' || kind === 'TownFounded' ? 'Name of the town' : 'Name')}
            value={draft.name}
            suggestions={factHas.town(kind) ? townsOf(people) : undefined}
            onChange={(name) => set({ name })}
          />
        )}
        {factHas.with(kind) && <Choice label={t('With')} value={draft.with} blank={t('Choose')} options={foreign} onChange={(other) => set({ with: other })} />}
        {(apart || (kind === 'Never' && draft.with !== undefined)) && (
          <Choice label={t('With')} value={draft.with} blank={t('Every other people')} options={foreign} onChange={(other) => set({ with: other })} />
        )}
        {factHas.over(kind) && (
          <Choice label={t('What it is over')} value={draft.over} options={CAUSES.map((one) => [one, t(CAUSE_LABELS[one])])} onChange={(over) => set({ over })} />
        )}
        {factHas.loss(kind) && (
          <Amount
            label={t('People lost over the whole time, in %')} placeholder="10"
            value={draft.loss === undefined ? undefined : Math.round(draft.loss * 1000) / 10} step="any"
            onChange={(loss) => set({ loss: loss === undefined ? undefined : loss / 100 })}
          />
        )}
        {factHas.factor(kind) && (
          <Amount label={t('People each place can feed: 1 is as usual, 1.6 a golden age')} value={draft.factor} step="any" onChange={(factor) => set({ factor })} />
        )}
        {factHas.place(kind) && (
          <>
            <Amount label={t('Exact place, x')} value={draft.x} onChange={(x) => set({ x })} />
            <Amount label={t('Exact place, z')} value={draft.z} onChange={(z) => set({ z })} />
          </>
        )}
        {factHas.person(kind) && (
          <>
            <Choice label={t('Sex')} value={draft.sex} options={[['Female', t('Female')], ['Male', t('Male')]]} onChange={(sex) => set({ sex })} />
            <Amount label={t('Age at that date')} value={draft.age} onChange={(age) => set({ age })} />
            <When label={t('Year of death')} endYear={endYear} date={draft.dies} onChange={(dies) => set({ dies })} />
            {(pack.ending || draft.fate) && (
              <Choice
                label={t('Fate in {name}', { name: pack.ending ?? t('the end of the world') })}
                value={draft.fate}
                options={FATES.map((one) => [one, t(FATE_LABELS[one])])}
                onChange={(fate) => set({ fate })}
              />
            )}
          </>
        )}
        {kind === 'Ruler' && <Amount label={t('Which ruler of the people, 1 being the first')} value={draft.rank} onChange={(rank) => set({ rank })} />}
      </div>
      {kind === 'Figure' && (
        <label className="mt-3 flex items-center gap-2">
          <input type="checkbox" className={BOX} checked={draft.office === 'Governor'} onChange={(event) => set({ office: event.target.checked ? 'Governor' : undefined })} />
          {t('Governs a town at that date')}
        </label>
      )}
      {factHas.what(kind) && (
        <fieldset className="mt-3">
          <legend className="text-[var(--ink-faint)]">{t('What never happens')}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {PROHIBITIONS.map((one) => (
              <label key={one} className="flex items-center gap-2">
                <input
                  type="checkbox" className={BOX} checked={draft.what?.includes(one) ?? false}
                  onChange={(event) => set({ what: event.target.checked ? [...draft.what ?? [], one] : draft.what?.filter((what) => what !== one) })}
                />
                {t(`never:${one}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <Field label={t('Your words, printed in the chronicle')}>
          <textarea className={FIELD} rows={3} value={draft.text ?? ''} onChange={(event) => set({ text: event.target.value })} />
        </Field>
        <Field label={t('Where it comes from, for yourself')}>
          <textarea className={FIELD} rows={3} value={draft.source ?? ''} onChange={(event) => set({ source: event.target.value })} />
        </Field>
      </div>
      {(tried || !fresh) && <Faults faults={faults} />}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className="he-btn-primary px-4 py-2 text-sm">{t(fresh ? 'Add' : 'Keep the change')}</button>
        <button type="button" onClick={onCancel} className="he-btn-secondary px-3 py-2 text-sm">{t('Cancel')}</button>
      </div>
    </form>
  );
}

// ---- Pieces. ----

/** The year of a date counted back from the end. Dates older than the run fall before its first year. */
const yearOf = (endYear: number, date: number) => Math.min(endYear, endYear + date + 1);

function yearsText(t: PageText, fact: PackFact, endYear: number): string {
  if (fact.at !== undefined) return String(yearOf(endYear, fact.at));
  if (fact.from === undefined || fact.to === undefined) return t(DATING_LABELS.always);
  return `${yearOf(endYear, fact.from)} → ${yearOf(endYear, fact.to)}`;
}

/** Shows a year of the world, and holds the date of the file. */
function When({ label, hint, endYear, date, onChange }: {
  label: string; hint?: string; endYear: number; date: number | undefined; onChange: (date: number | undefined) => void;
}) {
  const t = usePageText();
  const known = date !== undefined && !Number.isNaN(date);
  return (
    <Field label={label}>
      <input
        type="number" step={1} max={endYear} className={FIELD}
        value={known ? yearOf(endYear, date) : ''}
        onChange={(event) => onChange(Number.isNaN(event.target.valueAsNumber) ? undefined : dateOf(endYear, event.target.valueAsNumber))}
      />
      <span className="mt-0.5 block text-xs text-[var(--ink-faint)]">
        {hint ?? (!known ? '' : date === 0 ? t('the last year')
          : t.count(-date, '{n} year before the end', '{n} years before the end'))}
      </span>
    </Field>
  );
}

function YesNo({ label, value, onChange }: { label: string; value: boolean | undefined; onChange: (value: boolean | undefined) => void }) {
  const t = usePageText();
  return (
    <Choice
      label={label} value={value === undefined ? undefined : value ? 'yes' : 'no'}
      options={[['yes', t('Yes')], ['no', t('No')]]}
      onChange={(one) => onChange(one === undefined ? undefined : one === 'yes')}
    />
  );
}

function Prose({ label, value, onChange }: { label: string; value: string | undefined; onChange: (value: string | undefined) => void }) {
  return (
    <div className="sm:col-span-2 lg:col-span-3">
      <Field label={label}>
        <textarea className={FIELD} rows={3} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)} />
      </Field>
    </div>
  );
}

/** A dial from 0 to 1 that can also be left to the engine. */
function Share({ label, value, onChange }: { label: string; value: number | undefined; onChange: (value: number | undefined) => void }) {
  const t = usePageText();
  return (
    <div>
      <label className="flex items-center gap-2">
        <input type="checkbox" className={BOX} checked={value !== undefined} onChange={(event) => onChange(event.target.checked ? 0.5 : undefined)} />
        {label}{value !== undefined && ` · ${t.decimal(value)}`}
      </label>
      {value !== undefined && (
        <input type="range" min={0} max={1} step={0.05} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} className={`w-full ${BOX}`} />
      )}
    </div>
  );
}

/** A list written one item to a line. Its own text, so that a line can be empty while it is typed. */
function Lines({ value, onChange }: { value: readonly string[]; onChange: (value: string[]) => void }) {
  const [text, setText] = useState(value.join('\n'));
  const read = (words: string) => words.split('\n').map((one) => one.trim()).filter(Boolean);
  const current = read(text).join('\n') === value.join('\n') ? text : value.join('\n');
  return (
    <textarea
      className={FIELD} rows={Math.min(8, value.length + 2)} value={current}
      onChange={(event) => { setText(event.target.value); onChange(read(event.target.value)); }}
    />
  );
}

function Part({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details className="mt-4 border-t border-[var(--rule)] pt-3">
      <summary className="cursor-pointer text-sm font-medium">
        {title}{count > 0 && <span className="ml-2"><Badge tone="muted">{count}</Badge></span>}
      </summary>
      {children}
    </details>
  );
}
