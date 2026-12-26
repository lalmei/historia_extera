import { useEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage, faultMessage } from '../../i18n/french.ts';
import { NO_DATA, TRIES, listFolders, skySeed, type FolderList, type FoundPack, type FoundTerrain, type OwnChoice } from '../../newWorld/ownData.ts';
import { FIELD } from '../formParts';
import type { OwnDataState } from './useOwnData';
import { useCreationText } from './text';

/** Choosing a folder of one's own, and what of it to use. Nothing in it is ever written to. */
export function OwnDataForm({ choice, state, years, disabled, onYears, onChange }: {
  choice: OwnChoice;
  state: OwnDataState;
  /** How long the history will be, which a written one may need longer. */
  years: number;
  disabled: boolean;
  onYears: (years: number) => void;
  onChange: (choice: OwnChoice) => void;
}) {
  const { tr, count, language } = useCreationText();
  const [typed, setTyped] = useState(choice.folder);
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => setTyped(choice.folder), [choice.folder]);
  const { found, looking, error, pack } = state;

  return (
    <div className="space-y-5 text-sm">
      <p className="leading-relaxed text-[var(--ink-soft)]">{tr('data.intro')}</p>
      <div>
        <label htmlFor="own-folder" className="he-label">{tr('data.folder')}</label>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            id="own-folder"
            type="text"
            spellCheck={false}
            className={`${FIELD} he-data min-w-0 flex-1 basis-72`}
            placeholder={tr('data.placeholder')}
            value={typed}
            disabled={disabled || looking}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault(); // Enter would start the world.
              if (typed.trim()) void state.look(typed);
            }}
          />
          <button type="button" className="he-btn-secondary px-3 py-1.5 disabled:opacity-40" disabled={disabled || looking} onClick={() => setBrowsing(true)}>
            {tr('data.browse')}
          </button>
          <button type="button" className="he-btn-primary px-3 py-1.5 disabled:opacity-40" disabled={disabled || looking || !typed.trim()} onClick={() => state.look(typed)}>
            {tr('data.look')}
          </button>
        </div>
        {looking && <p role="status" className="mt-2 text-[var(--ink-soft)]">{tr('data.looking')}</p>}
        {error && !looking && <p role="alert" className="mt-2 text-[var(--error)]">{errorMessage(language, error)}</p>}
      </div>

      {found && !looking && (
        <>
          {found.packs.length + found.terrains.length === 0 && <p>{tr('data.empty')}</p>}
          {found.cut && <p className="text-[var(--ink-soft)]">{tr('data.cut')}</p>}
          <Picker
            title={tr('data.peoples')}
            nothing={tr('data.nothing')}
            items={found.packs}
            used={choice.peoples}
            disabled={disabled}
            where={(one) => below(found.folder, one.path)}
            details={(one) => <PackFacts pack={one} />}
            onUse={(peoples) => state.change({ ...choice, peoples })}
          />
          <Picker
            title={tr('data.terrain')}
            nothing={tr('data.nothing')}
            items={found.terrains}
            used={choice.terrain}
            disabled={disabled}
            where={() => ''}
            details={(one) => <TerrainFacts terrain={one} />}
            onUse={(terrain) => state.change({ ...choice, terrain })}
          />
          {choice.terrain && (
            <Picker
              title={tr('data.planet')}
              nothing={tr('data.nothing')}
              items={found.planets}
              used={choice.planet}
              disabled={disabled}
              where={(one) => (below(found.folder, one.path) === one.name ? '' : below(found.folder, one.path))}
              details={(one) => tr('sum.megabytes', { n: count(one.bytes / 1e6) })}
              onUse={(planet) => state.change({ ...choice, planet })}
            />
          )}
        </>
      )}

      {pack && (
        <div className="space-y-4 border-t border-[var(--rule)] pt-4">
          <div className="he-label">{tr('data.more')}</div>
          {pack.oldest !== undefined && pack.oldest > years && (
            <div role="status" className="rounded border border-[var(--accent)] p-3">
              <p>{tr('data.short', { oldest: count(pack.oldest), years: count(years) })}</p>
              <button type="button" className="he-btn-secondary mt-2 px-3 py-1.5" disabled={disabled} onClick={() => onYears(pack.oldest!)}>
                {tr('data.lengthen', { n: count(pack.oldest) })}
              </button>
            </div>
          )}
          {pack.origins && (
            <label className="flex items-start gap-3">
              <input
                type="checkbox" className="mt-1 accent-[var(--primary)]" checked={choice.earlyCenturies} disabled={disabled}
                onChange={(event) => onChange({ ...choice, earlyCenturies: event.target.checked })}
              />
              <span>
                {tr('data.early')}
                <span className="block text-xs text-[var(--ink-faint)]">{tr('data.earlyInfo')}</span>
              </span>
            </label>
          )}
          <label className="block">
            <span className="block">{tr('data.tries')}</span>
            <select className={`${FIELD} mt-1 max-w-32`} value={choice.tries} disabled={disabled} onChange={(event) => onChange({ ...choice, tries: Number(event.target.value) })}>
              {TRIES.map((one) => <option key={one} value={one}>{one}</option>)}
            </select>
            <span className="mt-1 block text-xs text-[var(--ink-faint)]">{tr('data.triesInfo')}</span>
          </label>
        </div>
      )}

      <label className="block border-t border-[var(--rule)] pt-4">
        <span className="block">{tr('data.sky')}</span>
        <input
          type="text" inputMode="numeric" className={`${FIELD} he-data mt-1 max-w-64`} value={choice.astraSeed} disabled={disabled}
          aria-invalid={choice.astraSeed.trim() !== '' && skySeed(choice) === undefined}
          onChange={(event) => onChange({ ...choice, astraSeed: event.target.value })}
        />
        <span className="mt-1 block text-xs text-[var(--ink-faint)]">{tr('data.skyInfo')}</span>
        {choice.astraSeed.trim() !== '' && skySeed(choice) === undefined && <span className="mt-1 block text-xs text-[var(--error)]">{tr('data.skyWrong')}</span>}
      </label>

      {(choice.folder || choice.astraSeed) && (
        <button type="button" className="he-btn-secondary px-3 py-1.5 text-xs disabled:opacity-40" disabled={disabled} onClick={() => { state.forget(); onChange(NO_DATA); }}>
          {tr('data.forget')}
        </button>
      )}
      {browsing && (
        <FolderBrowser
          from={typed}
          onClose={() => setBrowsing(false)}
          onUse={(folder) => { setBrowsing(false); setTyped(folder); void state.look(folder); }}
        />
      )}
    </div>
  );
}

/** The part of a path below the folder looked at: enough to tell two packs of one name apart. */
const below = (folder: string, path: string) => path.slice(folder.length).replace(/^[\\/]+/, '').replaceAll('\\', '/');

/** The things of one kind that were found, of which one may be used. Those with a fault say which. */
function Picker<T extends { path: string; name: string; error?: string; line?: number }>({ title, nothing, items, used, disabled, where, details, onUse }: {
  title: string;
  nothing: string;
  items: T[];
  used?: string;
  disabled: boolean;
  where: (item: T) => string;
  details: (item: T) => ReactNode;
  onUse: (path: string | undefined) => void;
}) {
  const { tr, language } = useCreationText();
  if (items.length === 0) return null;
  const sound = items.some((one) => !one.error);
  return (
    <fieldset>
      <legend className="he-label">{title}</legend>
      <div className="mt-2 space-y-2.5">
        {items.map((one) => (
          <label key={one.path} className={`flex items-start gap-3 ${one.error ? '' : 'cursor-pointer'}`}>
            <input
              type="radio" name={title} className="mt-1 accent-[var(--primary)]" checked={used === one.path}
              disabled={disabled || Boolean(one.error)} onChange={() => onUse(one.path)}
            />
            <span className="min-w-0 wrap-anywhere">
              <span className="font-medium">{one.name}</span>
              {where(one) && <span className="he-data ml-2 text-xs text-[var(--ink-faint)]">{where(one)}</span>}
              {one.error ? (
                <span className="mt-0.5 block text-[var(--error)]">
                  {tr('data.fault')} · {faultMessage(language, one.error)}{one.line ? ` (${tr('data.line', { n: one.line })})` : ''}
                </span>
              ) : (
                <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-soft)]">{details(one)}</span>
              )}
            </span>
          </label>
        ))}
        {sound && (
          <label className="flex cursor-pointer items-start gap-3 text-[var(--ink-soft)]">
            <input type="radio" name={title} className="mt-1 accent-[var(--primary)]" checked={!used} disabled={disabled} onChange={() => onUse(undefined)} />
            {nothing}
          </label>
        )}
      </div>
    </fieldset>
  );
}

function PackFacts({ pack }: { pack: FoundPack }) {
  const { tr } = useCreationText();
  const extras = [
    pack.trades && tr('data.trades'),
    pack.origins && tr('data.origins'),
    pack.schedule ? tr('data.schedule', { n: pack.schedule }) : undefined,
    pack.ending && tr('data.ending', { name: pack.ending }),
  ].filter(Boolean);
  return (
    <>
      {(pack.peoples ?? []).map((people) => (
        <span key={people.name} className="block">
          {people.name} : {[
            people.facts > 0 && tr(people.facts === 1 ? 'data.fact' : 'data.facts', { n: people.facts }),
            people.eras > 0 && tr(people.eras === 1 ? 'data.era' : 'data.eras', { n: people.eras }),
            people.faith && tr('data.faith'),
          ].filter(Boolean).join(', ') || tr('data.bare')}
        </span>
      ))}
      {extras.length > 0 && <span className="block">{extras.join(' · ')}</span>}
    </>
  );
}

function TerrainFacts({ terrain }: { terrain: FoundTerrain }) {
  const { tr, count } = useCreationText();
  return [
    tr('data.size', { n: count(terrain.size ?? 0) }),
    (terrain.layers ?? []).map((layer) => tr(`data.layer.${layer}`)).join(', '),
    terrain.eastWestPeriodic && tr('data.joined'),
  ].filter(Boolean).join(' · ');
}

/** Walks the folders of this computer, which a browser's own file window would not name to the page. */
function FolderBrowser({ from, onUse, onClose }: { from: string; onUse: (folder: string) => void; onClose: () => void }) {
  const { tr, language } = useCreationText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<FolderList>();
  const [error, setError] = useState<string>();

  async function go(path?: string) {
    try {
      setAt(await listFolders(path));
      setError(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => {
    dialog.current!.showModal();
    // A folder that has moved since is no reason to show nothing.
    listFolders(from.trim() || undefined).catch(() => listFolders()).then(setAt, (cause) => setError(String(cause.message ?? cause)));
  }, []);

  const row = 'w-full rounded px-3 py-2 text-left hover:bg-[var(--input)] wrap-anywhere';
  return (
    <dialog
      ref={dialog}
      aria-label={tr('browse.title')}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(100%-1.5rem,38rem)] flex-col overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--background)] text-sm text-[var(--ink)] backdrop:bg-black/75 open:flex"
    >
      <div className="border-b border-[var(--rule)] p-4">
        <h2 className="he-headline-md">{tr('browse.title')}</h2>
        <p className="he-data mt-1 text-xs wrap-anywhere text-[var(--ink-soft)]">{at?.path}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs" aria-label={tr('browse.places')}>
          {at?.places.map((place) => (
            <button key={place.path} type="button" className="he-btn-secondary px-2.5 py-1" onClick={() => go(place.path)}>{place.name}</button>
          ))}
        </div>
        {error && <p role="alert" className="mt-2 text-[var(--error)]">{errorMessage(language, error)}</p>}
      </div>
      <div className="h-80 min-h-0 overflow-y-auto p-2">
        {at?.parent && <button type="button" className={`${row} text-[var(--ink-soft)]`} onClick={() => go(at.parent!)}>↑ {tr('browse.up')}</button>}
        {at?.folders.map((folder) => (
          <button key={folder.path} type="button" className={row} onClick={() => go(folder.path)}>{folder.name}</button>
        ))}
        {at && at.folders.length === 0 && <p className="px-3 py-2 text-[var(--ink-faint)]">{tr('browse.empty')}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-[var(--rule)] p-3">
        <button type="button" className="he-btn-secondary px-3 py-2" onClick={() => dialog.current!.close()}>{tr('browse.cancel')}</button>
        <button type="button" className="he-btn-primary px-3 py-2 disabled:opacity-40" disabled={!at} onClick={() => onUse(at!.path)}>{tr('browse.use')}</button>
      </div>
    </dialog>
  );
}
