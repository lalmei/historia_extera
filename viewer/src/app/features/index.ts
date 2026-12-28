import type { ExportLand } from './land.ts';
import type { ExportMines } from './mines.ts';
import type { ExportClimate } from './climate.ts';
import type { ExportHerds } from './herds.ts';
import type { ExportMarkets } from './markets.ts';
import type { ExportVassals } from './vassals.ts';
import type { ExportLearning } from './learning.ts';
import type { ExportHeresies } from './heresies.ts';
import type { ExportTownFires } from './townFires.ts';
import type { ExportOmens } from './omens.ts';
import type { ExportRuins } from './ruins.ts';
import type { ExportReclaim } from './reclaim.ts';
import type { ExportSecrets } from './secrets.ts';
import type { ExportCustoms } from './customs.ts';
import type { ExportNature } from './nature.ts';
import type { ExportTravel } from './travel.ts';
import type { ExportPapers } from './papers.ts';
import type { ExportLegends } from './legends.ts';
import type { ExportRefugees } from './refugees.ts';
import type { ExportNomads } from './nomads.ts';
import type { ExportHardSeasons } from './hardSeasons.ts';
import type { ExportRumours } from './rumours.ts';

/** What a world made with optional features has beyond the others (schema 78). */
export interface ExportFeatures {
  land?: ExportLand;
  mines?: ExportMines;
  climate?: ExportClimate;
  herds?: ExportHerds;
  markets?: ExportMarkets;
  vassals?: ExportVassals;
  learning?: ExportLearning;
  heresies?: ExportHeresies;
  townFires?: ExportTownFires;
  omens?: ExportOmens;
  ruins?: ExportRuins;
  reclaim?: ExportReclaim;
  rumours?: ExportRumours;
  legends?: ExportLegends;
  secrets?: ExportSecrets;
  customs?: ExportCustoms;
  nature?: ExportNature;
  travel?: ExportTravel;
  papers?: ExportPapers;
  refugees?: ExportRefugees;
  nomads?: ExportNomads;
  hardSeasons?: ExportHardSeasons;
}
