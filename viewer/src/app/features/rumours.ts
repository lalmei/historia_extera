import type { EntityId, HistoryEvent } from '../types.ts';

/** What the engine writes of this feature. Mirrors ExportRumours.cs. Empty lists are left out of the file. */
export interface ExportRumours { all?: Rumour[] }

/** One telling, by the realm that is its subject. */
export interface Rumour {
  /** The id of the event it is about. */
  about: number;
  kind: string;
  subject: EntityId;
  /** When the news came there. */
  year: number;
  object?: EntityId;
  location?: EntityId;
  extra?: EntityId[];
  data?: Record<string, string>;
}

/** A telling reads like an event, with a template of its own. */
export const asEvent = (rumour: Rumour): HistoryEvent =>
  ({ ...rumour, id: rumour.about, day: 0, significance: 'Notable' }) as unknown as HistoryEvent;

/** What is told in one realm, or of one place, realm or war, in the order it was heard. */
export function rumoursAbout(rumours: ExportRumours | undefined, id: EntityId, events: { id: number; subject?: EntityId; object?: EntityId }[]) {
  const all = rumours?.all;
  if (!all) return [];
  const own = new Set(events.filter((event) => event.subject === id || event.object === id).map((event) => event.id));
  return all.filter((one) => one.subject !== id && own.has(one.about)).sort((a, b) => a.year - b.year);
}

export const rumoursToldIn = (rumours: ExportRumours | undefined, realm: EntityId) =>
  (rumours?.all ?? []).filter((one) => one.subject === realm);
