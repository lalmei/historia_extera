/**
 * The trades a town's people lived by, read from the export (schema 77).
 *
 * They are worked out by the engine from the size and the situation of the town, every ten years. Nobody in
 * them is a person of the chronicle, and nothing in the history follows from them. The page says so.
 */

import type { Language } from './i18n/translations.ts';
import type { Settlement, TownTradeSpan, TradeFamily, TradeNames } from './types.ts';

/** The schema that first carried them. */
export const TRADES_SINCE = 77;

export const FAMILIES: readonly TradeFamily[] = [
  'Fields', 'Herds', 'Water', 'Mines', 'Wood', 'Building', 'Metal', 'Fire', 'Cloth', 'Leather', 'Table', 'Care', 'Letters', 'Roads', 'Civic',
];

/** Every trade of the engine's table: English, then French. */
export const TRADE_NAMES: Record<string, readonly [string, string]> = {
  ploughman: ['Ploughmen', 'Laboureurs'], gardener: ['Gardeners', 'Maraîchers'], haymaker: ['Haymakers', 'Faneurs'],
  orchardist: ['Orchard keepers', 'Arboriculteurs'], flaxgrower: ['Flax growers', 'Liniculteurs'],
  vinedresser: ['Vinedressers', 'Vignerons'], beekeeper: ['Beekeepers', 'Apiculteurs'],
  shepherd: ['Shepherds', 'Bergers'], cowherd: ['Cowherds', 'Vachers'], goatherd: ['Goatherds', 'Chevriers'],
  swineherd: ['Swineherds', 'Porchers'], horsebreeder: ['Horse breeders', 'Éleveurs de chevaux'], hunter: ['Hunters', 'Chasseurs'],
  woodcutter: ['Woodcutters', 'Bûcherons'], pitchburner: ['Pitch burners', 'Goudronniers'],
  charcoalburner: ['Charcoal burners', 'Charbonniers'], carpenter: ['Carpenters', 'Charpentiers'], sawyer: ['Sawyers', 'Scieurs de long'],
  joiner: ['Joiners', 'Menuisiers'], cabinetmaker: ['Cabinetmakers', 'Ébénistes'], turner: ['Wood turners', 'Tourneurs sur bois'],
  cooper: ['Coopers', 'Tonneliers'], wheelwright: ['Wheelwrights', 'Charrons'], basketmaker: ['Basket makers', 'Vanniers'],
  millwright: ['Millwrights', 'Charpentiers de moulins'], bowyer: ['Bowyers', 'Archetiers'],
  quarryman: ['Quarrymen', 'Carriers'], mason: ['Masons', 'Maçons'], stonecutter: ['Stonecutters', 'Tailleurs de pierre'],
  limeburner: ['Lime burners', 'Chaufourniers'], plasterer: ['Plasterers', 'Plâtriers'], thatcher: ['Thatchers', 'Chaumiers'],
  tiler: ['Roof tilers', 'Couvreurs'], paver: ['Pavers', 'Paveurs'], welldigger: ['Well diggers', 'Puisatiers'],
  miner: ['Miners', 'Mineurs'], orewasher: ['Ore washers', 'Laveurs de minerai'], prospector: ['Prospectors', 'Prospecteurs'],
  smelter: ['Smelters', 'Fondeurs de minerai'],
  smith: ['Smiths', 'Forgerons'], farrier: ['Farriers', 'Maréchaux-ferrants'], nailmaker: ['Nail makers', 'Cloutiers'],
  cutler: ['Cutlers', 'Couteliers'], locksmith: ['Locksmiths', 'Serruriers'], armourer: ['Armourers', 'Armuriers'],
  swordsmith: ['Swordsmiths', 'Forgeurs d’épées'], mailmaker: ['Mail makers', 'Haubergiers'], founder: ['Founders', 'Fondeurs'],
  pewterer: ['Pewterers', 'Potiers d’étain'], goldsmith: ['Goldsmiths', 'Orfèvres'], moneyer: ['Moneyers', 'Monnayeurs'],
  potter: ['Potters', 'Potiers'], brickmaker: ['Brickmakers', 'Briquetiers'], tilemaker: ['Tile makers', 'Tuiliers'],
  glassblower: ['Glassblowers', 'Souffleurs de verre'], glazier: ['Glaziers', 'Vitriers'],
  spectaclemaker: ['Spectacle makers', 'Lunetiers'], candlemaker: ['Candle makers', 'Chandeliers'], soapmaker: ['Soap makers', 'Savonniers'],
  spinner: ['Spinners', 'Fileurs'], weaver: ['Weavers', 'Tisserands'], linenweaver: ['Linen weavers', 'Tisserands de lin'],
  fuller: ['Fullers', 'Foulons'], dyer: ['Dyers', 'Teinturiers'], tailor: ['Tailors', 'Tailleurs'], hatter: ['Hatters', 'Chapeliers'],
  embroiderer: ['Embroiderers', 'Brodeurs'], tapestryweaver: ['Tapestry weavers', 'Tapissiers'], ropemaker: ['Rope makers', 'Cordiers'],
  sailmaker: ['Sailmakers', 'Voiliers'],
  tanner: ['Tanners', 'Tanneurs'], shoemaker: ['Shoemakers', 'Cordonniers'], saddler: ['Saddlers', 'Selliers'],
  beltmaker: ['Belt makers', 'Ceinturiers'], glover: ['Glovers', 'Gantiers'], furrier: ['Furriers', 'Pelletiers'],
  parchmentmaker: ['Parchment makers', 'Parcheminiers'],
  miller: ['Millers', 'Meuniers'], baker: ['Bakers', 'Boulangers'], pastrycook: ['Pastry cooks', 'Pâtissiers'],
  oilpresser: ['Oil pressers', 'Huiliers'], cheesemaker: ['Cheesemakers', 'Fromagers'], butcher: ['Butchers', 'Bouchers'],
  fishmonger: ['Fishmongers', 'Poissonniers'], fishcurer: ['Fish curers', 'Saleurs de poisson'], salter: ['Salters', 'Sauniers'],
  brewer: ['Brewers', 'Brasseurs'], cidermaker: ['Cider makers', 'Cidriers'], vintner: ['Vintners', 'Marchands de vin'],
  distiller: ['Distillers', 'Distillateurs'], cook: ['Cooks', 'Rôtisseurs'], taverner: ['Taverners', 'Taverniers'],
  innkeeper: ['Innkeepers', 'Aubergistes'],
  midwife: ['Midwives', 'Sages-femmes'], herbalist: ['Herbalists', 'Herboristes'], bonesetter: ['Bonesetters', 'Rebouteux'],
  barber: ['Barber-surgeons', 'Barbiers-chirurgiens'], physician: ['Physicians', 'Médecins'], apothecary: ['Apothecaries', 'Apothicaires'],
  bathkeeper: ['Bath keepers', 'Étuvistes'], launderer: ['Launderers', 'Blanchisseurs'], gravedigger: ['Gravediggers', 'Fossoyeurs'],
  scribe: ['Scribes', 'Scribes'], notary: ['Notaries', 'Notaires'], schoolmaster: ['Schoolmasters', 'Maîtres d’école'],
  bookbinder: ['Bookbinders', 'Relieurs'], illuminator: ['Illuminators', 'Enlumineurs'], mapmaker: ['Mapmakers', 'Cartographes'],
  astronomer: ['Astronomers', 'Astronomes'],
  merchant: ['Merchants', 'Marchands'], moneychanger: ['Money changers', 'Changeurs'], pedlar: ['Pedlars', 'Colporteurs'],
  carter: ['Carters', 'Charretiers'], muleteer: ['Muleteers', 'Muletiers'], stablekeeper: ['Stable keepers', 'Palefreniers'],
  messenger: ['Messengers', 'Messagers'], porter: ['Porters', 'Portefaix'],
  fisher: ['Sea fishers', 'Pêcheurs en mer'], riverfisher: ['River fishers', 'Pêcheurs de rivière'], netmaker: ['Net makers', 'Fabricants de filets'],
  boatbuilder: ['Boat builders', 'Constructeurs de barques'], boatman: ['Boatmen', 'Bateliers'], ferryman: ['Ferrymen', 'Passeurs'],
  sailor: ['Sailors', 'Marins'], shipwright: ['Shipwrights', 'Charpentiers de marine'], docker: ['Dockers', 'Débardeurs'],
  pilot: ['Harbour pilots', 'Pilotes de port'],
  priest: ['Priests', 'Prêtres'], reeve: ['Reeves', 'Baillis'], watchman: ['Watchmen', 'Gens du guet'], gatekeeper: ['Gatekeepers', 'Gardiens des portes'],
  crier: ['Town criers', 'Crieurs publics'], clerk: ['Clerks', 'Greffiers'], judge: ['Judges', 'Juges'], gaoler: ['Gaolers', 'Geôliers'],
  tollkeeper: ['Toll keepers', 'Péagers'], musician: ['Musicians', 'Musiciens'],
};

/**
 * A word for a trade: the author's in this language, then the viewer's own, then the author's in the other one.
 *
 * An author who renamed a trade in French alone has said nothing of the English word, so that one stays. An id
 * nobody has a word for is shown as it was written.
 */
function wordFor(table: Record<string, readonly [string, string]>, id: string, language: Language, own?: TradeNames): string {
  const french = language === 'fr';
  const author = own?.[id];
  return (french ? author?.fr : author?.en) ?? table[id]?.[french ? 1 : 0] ?? author?.en ?? author?.fr ?? id;
}

/** @param own the author's words, from `authored.tradeNames` */
export const tradeName = (id: string, language: Language, own?: TradeNames): string => wordFor(TRADE_NAMES, id, language, own);

/** What somebody works at within a craft, in words that fit a man and a woman: "Master smith · locks". */
export const SPECIALTIES: Record<string, readonly [string, string]> = {
  farrier: ['horseshoes', 'ferrage'], nailmaker: ['nails', 'clouterie'], cutler: ['knives', 'coutellerie'],
  locksmith: ['locks', 'serrurerie'], founder: ['casting', 'fonderie'], swordsmith: ['swords', 'épées'], mailmaker: ['mail', 'cottes de mailles'],
  moneyer: ['coining', 'monnayage'], stonecutter: ['cut stone', 'taille de pierre'], paver: ['paving', 'pavage'],
  plasterer: ['plaster', 'plâtrerie'], limeburner: ['lime', 'chaux'], joiner: ['joinery', 'menuiserie'],
  cabinetmaker: ['cabinets', 'ébénisterie'], turner: ['turned wood', 'tournage'], sawyer: ['sawing', 'sciage'], bowyer: ['bows', 'arcs'],
  millwright: ['mill works', 'mécanique de moulin'], boatbuilder: ['small boats', 'barques'], pilot: ['harbour pilot', 'pilotage'],
  linenweaver: ['linen', 'toile de lin'], fuller: ['fulling', 'foulage'], tapestryweaver: ['tapestry', 'tapisserie'],
  furrier: ['furs', 'pelleterie'], parchmentmaker: ['parchment', 'parchemin'], brickmaker: ['bricks', 'briques'], tilemaker: ['tiles', 'tuiles'],
  pitchburner: ['pitch', 'goudron'], glazier: ['window glass', 'vitrerie'], spectaclemaker: ['spectacles', 'lunetterie'],
  oilpresser: ['oil', 'huilerie'], pastrycook: ['pastry', 'pâtisserie'], distiller: ['spirits', 'distillation'], cidermaker: ['cider', 'cidre'],
  fishcurer: ['cured fish', 'poisson salé'], herbalist: ['herbs', 'herboristerie'],
};

export const specialtyName = (id: string, language: Language, own?: TradeNames): string => wordFor(SPECIALTIES, id, language, own);

export interface TradeNow {
  trade: string;
  family: TradeFamily;
  count: number;
  /** The year it came, or came back. */
  since: number;
}

export interface TradeGone { trade: string; from: number; to: number }

/** What a town lived by in a year, and what it had lived by before. The biggest come first. */
export function tradesAt(town: Settlement, year: number): { here: TradeNow[]; gone: TradeGone[] } {
  const here: TradeNow[] = [];
  const gone: TradeGone[] = [];
  if (year < town.foundedYear || (town.abandonedYear !== undefined && year >= town.abandonedYear)) return { here, gone };

  for (const span of town.trades ?? []) {
    const now = readSpan(span, year);
    if (!now) continue;
    if (now.count > 0) here.push({ trade: span.trade, family: span.family, count: now.count, since: now.since });
    else gone.push({ trade: span.trade, from: now.since, to: now.until });
  }
  here.sort((a, b) => b.count - a.count);
  gone.sort((a, b) => b.to - a.to);
  return { here, gone };
}

function readSpan({ steps }: TownTradeSpan, year: number): { count: number; since: number; until: number } | null {
  let [count, since, until] = [0, 0, 0];
  for (let i = 0; i < steps.length && steps[i] <= year; i += 2) {
    if (count === 0) since = steps[i];
    count = steps[i + 1];
    if (count === 0) until = steps[i];
  }
  return since === 0 ? null : { count, since, until };
}

export function byFamily(here: readonly TradeNow[]): { family: TradeFamily; trades: TradeNow[] }[] {
  return FAMILIES
    .map((family) => ({ family, trades: here.filter((one) => one.family === family) }))
    .filter(({ trades }) => trades.length > 0);
}
