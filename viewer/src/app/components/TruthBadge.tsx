import { usePageText } from '../i18n/pageText';
import { TRUTH_HINTS, TRUTH_LABELS, type Truth } from '../truth.ts';
import { Badge } from './common';

const TONES = {
  written: 'accent', scheduled: 'neutral', generated: 'muted', rumour: 'neutral', legend: 'neutral',
} as const;

/** One word on how far to rely on something, explained in one line under the pointer. */
export function TruthBadge({ truth }: { truth: Truth }) {
  const t = usePageText();
  return (
    <span title={t(TRUTH_HINTS[truth])} className="he-truth whitespace-nowrap">
      <Badge tone={TONES[truth]}>{t(TRUTH_LABELS[truth])}</Badge>
    </span>
  );
}
