/** What the engine writes of this feature. Mirrors ExportOmens.cs. The signs themselves are in the chronicle. */
export interface ExportOmens {
  /** The first year one could have been seen. */
  from: number;
  count: number;
}

export const isOmen = (event: { kind: string }) => event.kind === 'OmenSeen' || event.kind === 'OmenRemembered';
