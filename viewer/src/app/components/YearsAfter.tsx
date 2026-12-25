import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';

/** How many years after the end of the history to look. */
export function YearsAfter({ after, most, onAfter }: { after: number; most: number; onAfter: (after: number) => void }) {
  const { language } = useLanguage();
  const label = translateIn(language, 'reclaim', 'yearsAfter');
  return (
    <label className="mt-2 block" title={translateIn(language, 'reclaim', 'note')}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="he-label">{label}</span>
        <span className="he-data text-xs">{after > 0 ? `+${after}` : 0}</span>
      </span>
      <input
        type="range" min={0} max={most} step={5} value={after}
        onChange={(event) => onAfter(Number(event.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </label>
  );
}
