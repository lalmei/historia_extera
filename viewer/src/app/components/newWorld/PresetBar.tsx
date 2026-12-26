import { useEffect, useRef, useState } from 'react';
import { presetFile, readPresetFile, readPresets, withPreset, writePresets, type Preset, type Settings } from '../../newWorld/presets.ts';
import { FIELD } from '../formParts';
import { useCreationText } from './text';

/** Settings kept under a name on this computer, and given to others as a file. */
export function PresetBar({ settings, disabled, onLoad }: {
  /** Undefined while the form holds something that cannot be kept. */
  settings: Settings | undefined;
  disabled: boolean;
  onLoad: (preset: Preset) => void;
}) {
  const { tr } = useCreationText();
  // Read after mounting: the page is prerendered, where there is nothing to read.
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setPresets(readPresets()), []);

  function keep(next: Preset[], words: string) {
    // Another window may have saved something since: it is read again before each change.
    setPresets(next);
    setSaid(writePresets(next) ? words : tr('preset.unsaved'));
  }

  function save() {
    if (!settings || !name.trim()) return;
    const known = readPresets();
    const preset = { ...settings, name: name.trim() };
    keep(withPreset(known, preset), tr(known.some((one) => one.name === preset.name) ? 'preset.replaced' : 'preset.saved', { name: preset.name }));
    setName('');
  }

  function rename(preset: Preset) {
    const next = window.prompt(tr('preset.renamePrompt'), preset.name)?.trim().slice(0, 60);
    if (!next || next === preset.name) return;
    const known = readPresets();
    if (known.some((one) => one.name === next)) return setSaid(tr('preset.taken'));
    keep(withPreset(known.filter((one) => one.name !== preset.name), { ...preset, name: next }), tr('preset.saved', { name: next }));
  }

  function share(preset: Preset) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([presetFile(preset)], { type: 'application/json' }));
    link.download = `${preset.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'historia'}.settings.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    setSaid(tr('preset.shareInfo'));
  }

  async function take(chosen: File | undefined) {
    const preset = chosen && chosen.size < 64 * 1024 ? readPresetFile(await chosen.text()) : null;
    if (!preset) return setSaid(tr('preset.bad'));
    // One of that name is the reader's already, and a file must not take its place unasked.
    const known = readPresets();
    let free = preset.name;
    for (let n = 2; known.some((one) => one.name === free); n++) free = `${preset.name} (${n})`;
    keep(withPreset(known, { ...preset, name: free }), tr('preset.saved', { name: free }));
  }

  const small = 'text-xs text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--primary)] disabled:opacity-40';
  return (
    <section className="text-sm">
      <div className="he-label">{tr('preset.label')}</div>
      {presets.length === 0 ? <p className="mt-2 text-[var(--ink-faint)]">{tr('preset.none')}</p> : (
        <ul className="mt-2 divide-y divide-[var(--rule)]">
          {presets.map((preset) => (
            <li key={preset.name} className="py-2">
              <div className="font-medium wrap-anywhere">{preset.name}</div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                <button type="button" className={small} disabled={disabled} onClick={() => { onLoad(preset); setSaid(tr('preset.loaded', { name: preset.name })); }}>{tr('preset.load')}</button>
                <button type="button" className={small} onClick={() => rename(preset)}>{tr('preset.rename')}</button>
                <button type="button" className={small} onClick={() => share(preset)}>{tr('preset.share')}</button>
                <button
                  type="button" className={small}
                  onClick={() => window.confirm(tr('preset.removeConfirm', { name: preset.name })) && keep(readPresets().filter((one) => one.name !== preset.name), '')}
                >{tr('preset.remove')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex gap-2">
        <input
          type="text" className={`${FIELD} min-w-0`} aria-label={tr('preset.name')} placeholder={tr('preset.namePlaceholder')} maxLength={60}
          value={name} onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } }}
        />
        <button type="button" className="he-btn-secondary px-3 disabled:opacity-40" disabled={!settings || !name.trim()} onClick={save}>{tr('preset.save')}</button>
      </div>
      <button type="button" className={`${small} mt-2`} onClick={() => file.current!.click()}>{tr('preset.import')}</button>
      <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
      <p role="status" className="mt-1 text-xs text-[var(--ink-soft)] empty:hidden">{said}</p>
    </section>
  );
}
