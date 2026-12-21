import type { Dial } from '../components/common';
import type { Disposition, Values } from '../types';

const VALUE_DIALS: [label: string, key: keyof Values, hint: string][] = [
  ['Aggression', 'aggression', 'How readily it reaches for war'],
  ['Expansionism', 'expansionism', 'How hard it presses at its borders'],
  ['Piety', 'piety', 'How much weight it gives its faith'],
  ['Tradition', 'tradition', 'How tightly it holds to what it has always done'],
  ['Mercantile', 'mercantile', 'How much it lives by trade'],
  ['Learning', 'learning', 'How much it writes, copies and keeps'],
];

/** Dials for one set of values, optionally ticked against another set of the same six. */
export function valueDials(values: Values, against?: Values): Dial[] {
  return VALUE_DIALS.map(([label, key, hint]) => ({
    label,
    value: values[key],
    against: against?.[key],
    hint,
  }));
}

/**
 * A person's own inclinations: the culture's six, plus one their culture has no reading of.
 *
 * Centralism is rolled around what the office itself invites rather than around the people —
 * a chief has few instruments to appoint with and a hierarch has many — so it is shown
 * without a tick rather than against a baseline that does not exist.
 */
export function dispositionDials(disposition: Disposition, against?: Values): Dial[] {
  return [
    ...valueDials(disposition, against),
    {
      label: 'Centralism',
      value: disposition.centralism,
      hint: 'How much they insist on deciding things themselves',
    },
    {
      label: 'Independence',
      value: disposition.independence,
      against: against ? 0.30 - against.tradition * 0.10 : undefined,
      hint: 'Follower at one end, rebel at the other. Followers are the common case',
    },
  ];
}
