import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import { saveFile } from '../saveText.ts';
import type { World } from '../store.ts';
import type { EntityId } from '../types.ts';

type State = { at: 'idle' } | { at: 'writing'; share: number } | { at: 'made'; files: number; bytes: number } | { at: 'failed'; message: string };

/** How long the page is kept busy before it may draw and answer. */
const BREATH = 30;

/**
 * Hands the reader the world, or one realm of it, as a ZIP of Markdown files. The writing is loaded when it is asked for,
 * and done in short pieces so that the page stays awake on a long history.
 */
export function TextExport({ world, realm }: { world: World; realm?: EntityId }) {
  const { language } = useLanguage();
  const [state, setState] = useState<State>({ at: 'idle' });
  const [chosen, setChosen] = useState<EntityId | ''>('');
  const run = useRef(0);
  useEffect(() => {
    setState({ at: 'idle' });
    setChosen('');
    return () => { run.current++; };
  }, [world, realm]);

  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'textExport', key, values);
  const num = (value: number) => value.toLocaleString(numberLocale(language));

  const write = async () => {
    const own = ++run.current;
    setState({ at: 'writing', share: 0 });
    try {
      const [{ exportName, textExportSteps }, { zipOf }] = await Promise.all([import('../textExport/index.ts'), import('../textExport/zip.ts')]);
      const options = { language, realm: realm ?? (chosen || undefined) };
      const steps = textExportSteps(world, options);
      let since = performance.now(), next = steps.next();
      while (!next.done) {
        if (performance.now() - since > BREATH) {
          setState({ at: 'writing', share: next.value.done / next.value.total });
          await new Promise((resolve) => setTimeout(resolve));
          since = performance.now();
        }
        if (own !== run.current) return;
        next = steps.next();
      }
      if (own !== run.current) return;
      const zip = zipOf(next.value);
      saveFile(`${exportName(world, options)}.zip`, new Blob([zip], { type: 'application/zip' }));
      setState({ at: 'made', files: next.value.length, bytes: zip.length });
    } catch (error) {
      if (own === run.current) setState({ at: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  };
  const stop = () => { run.current++; setState({ at: 'idle' }); };
  const writing = state.at === 'writing';

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {!realm && (
        <select
          className="h-9 min-w-0 px-2"
          aria-label={t('choose')}
          value={chosen}
          disabled={writing}
          onChange={(event) => { setChosen(event.target.value as EntityId | ''); setState({ at: 'idle' }); }}
        >
          <option value="">{t('whole')}</option>
          {world.export.civilizations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      <button type="button" className="he-btn-secondary px-3 py-1.5 text-sm" title={t('hint')} onClick={writing ? stop : write}>
        {t(writing ? 'stop' : 'button')}
      </button>
      <span role="status" className="text-[var(--ink-faint)]">
        {writing && t('writing', { percent: state.share.toLocaleString(numberLocale(language), { style: 'percent' }) })}
        {state.at === 'made' && t('made', { files: num(state.files), size: num(Math.ceil(state.bytes / 1024)) })}
        {state.at === 'failed' && t('failed', { message: state.message })}
      </span>
    </div>
  );
}
