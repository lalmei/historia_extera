/** How much the globe and the relief ask of a computer. `public/orogen/historia-quality.js` says what each means. */
export const QUALITIES = ['auto', 'high', 'medium', 'low'] as const;
export type Quality = (typeof QUALITIES)[number];

const KEY = 'historia-extera.quality';

export function savedQuality(): Quality {
  try {
    const kept = localStorage.getItem(KEY) as Quality | null;
    return kept && QUALITIES.includes(kept) ? kept : 'auto';
  } catch {
    return 'auto';
  }
}

export function keepQuality(quality: Quality) {
  try { localStorage.setItem(KEY, quality); } catch { /* only for this visit */ }
}

/** What a globe says of the pictures it draws. */
export interface Drawing {
  level: Exclude<Quality, 'auto'>;
  card: string;
  /** Whether the card is one built into the processor. */
  weak: boolean;
}
