import { useEffect, useId, useRef, useState } from 'react';
import { BOUNDS, suggestedContinueYears } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';

export interface ContinueChoice {
  years: number;
  /** Keep the shorter world as a file of its own as well. */
  keep: boolean;
}

/** Asks how far to carry a finished history on. */
export function ContinueForm({
  years,
  resumable,
  disabled = false,
  onContinue,
}: {
  /** How long the history is now. */
  years: number;
  /** Whether its saved state is on disk. Undefined where the page cannot know. */
  resumable?: boolean;
  disabled?: boolean;
  onContinue: (choice: ContinueChoice) => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'generator', `continue.${key}`, values);
  const [target, setTarget] = useState(() => String(suggestedContinueYears(years)));
  const [keep, setKeep] = useState(false);
  const id = useId();

  useEffect(() => setTarget(String(suggestedContinueYears(years))), [years]);

  const wanted = Number(target);
  const ready = Number.isSafeInteger(wanted) && wanted > years && wanted <= BOUNDS.years.max;
  const shown = years.toLocaleString(language === 'fr' ? 'fr-FR' : 'en');

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onContinue({ years: wanted, keep });
      }}
    >
      <label htmlFor={id} className="he-label">{tr('label')}</label>
      <div className="mt-2 flex gap-3">
        <input
          id={id}
          type="number"
          required
          min={years + 1}
          max={BOUNDS.years.max}
          step={1}
          value={target}
          disabled={disabled}
          onChange={(event) => setTarget(event.target.value)}
          className="he-data w-32 rounded-md border border-[var(--rule)] bg-[var(--input)] px-3 py-2.5 outline-none focus:border-[var(--primary)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !ready}
          className="he-btn-primary px-4 py-2.5 text-sm font-semibold disabled:opacity-40"
        >
          {tr('button')}
        </button>
      </div>
      <p className="mt-3 text-sm text-[var(--ink-soft)]">
        {tr(resumable === undefined ? 'description' : resumable ? 'resumes' : 'restarts', { years: shown })}
      </p>
      {resumable !== false && (
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={keep}
            disabled={disabled}
            onChange={(event) => setKeep(event.target.checked)}
            className="accent-[var(--primary)]"
          />
          {tr('keep', { years: shown })}
        </label>
      )}
    </form>
  );
}

/** The same question, asked over the library. */
export function ContinueDialog({
  name,
  years,
  resumable,
  onContinue,
  onClose,
}: {
  name: string;
  years: number;
  resumable: boolean;
  onContinue: (choice: ContinueChoice) => void;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(100%-1.5rem,28rem)] rounded-lg border border-[var(--rule)] bg-[var(--background)] p-5 text-[var(--ink)] backdrop:bg-black/75 sm:p-6"
    >
      <h2 id={heading} className="he-headline-md mb-4 wrap-anywhere">
        {translateIn(language, 'generator', 'continue.title', { name })}
      </h2>
      <ContinueForm years={years} resumable={resumable} onContinue={onContinue} />
      <div className="mt-5 text-right">
        <button type="button" onClick={onClose} className="he-btn-secondary px-3 py-2 text-sm">
          {translateIn(language, 'generator', 'continue.cancel')}
        </button>
      </div>
    </dialog>
  );
}
