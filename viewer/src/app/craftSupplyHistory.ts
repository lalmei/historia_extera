import { loreLabel } from './i18n/lore.ts';
import { translateIn, type Language } from './i18n/translations.ts';
import { CRAFT_LABELS, SPECIALIZATION_LABELS, type Craft, type Settlement, type SettlementSpecialization } from './types.ts';

const en = {
  title: 'Changes in craft supply',
  intro: 'Trade support is carrying capacity measured in people. Each comparison holds the year’s harvest, routes and other conditions fixed.',
  earlier: 'Show earlier changes',
  year: (year: string, specialization: string) => `Year ${year} · ${specialization}`,
  initial: (crafts: string) => `Already unavailable when first measured: ${crafts}`,
  lost: (crafts: string) => `Became unavailable: ${crafts}`,
  restored: (crafts: string) => `Became available: ${crafts}`,
  remaining: (crafts: string) => `Still unavailable: ${crafts}`,
  actual: (value: string) => `Trade support: ${value}`,
  full: (value: string) => `With all required crafts: ${value}`,
  prior: (value: string) => `With previous craft supply: ${value}`,
};

const fr: typeof en = {
  title: 'Évolution des ressources artisanales',
  intro: 'La contribution du commerce à la capacité de peuplement est mesurée en personnes. Chaque comparaison conserve les récoltes, les routes et les autres conditions de la même année.',
  earlier: 'Afficher les changements antérieurs',
  year: (year, specialization) => `An ${year} · ${specialization}`,
  initial: (crafts) => `Déjà indisponible au premier relevé : ${crafts}`,
  lost: (crafts) => `Métiers devenus indisponibles : ${crafts}`,
  restored: (crafts) => `Métiers redevenus disponibles : ${crafts}`,
  remaining: (crafts) => `Métiers toujours indisponibles : ${crafts}`,
  actual: (value) => `Contribution du commerce : ${value}`,
  full: (value) => `Avec tous les métiers requis : ${value}`,
  prior: (value) => `Avec les métiers disponibles auparavant : ${value}`,
};

const frenchSpecializations: Record<SettlementSpecialization, string> = {
  None: '—',
  Farming: 'Agriculture',
  Pastoral: 'Élevage',
  Fishing: 'Pêche',
  Mining: 'Extraction minière',
  Trade: 'Commerce',
  Crafts: 'Artisanat',
  Shrine: 'Pèlerinage',
  Military: 'Garnison',
};

export function readCraftSupplyHistory(
  settlement: Pick<Settlement, 'craftSupplyChanges'>,
  language: Language = 'en',
) {
  const copy = language === 'fr' ? fr : en;
  const specializations = language === 'fr' ? frenchSpecializations : SPECIALIZATION_LABELS;
  const numbers = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const list = new Intl.ListFormat(language);
  const crafts = (values: Craft[]) => list.format(values.map(craft =>
    loreLabel(language, CRAFT_LABELS[craft]),
  ));

  const rows = [...(settlement.craftSupplyChanges ?? [])].reverse().map(change => {
    const unavailable = change.unavailable ?? [];
    const lost = change.becameUnavailable ?? [];
    const restored = change.becameAvailable ?? [];
    const previousShortages = unavailable.filter(craft => !lost.includes(craft));
    const notes = [];
    if (change.initialShortage) {
      notes.push(copy.initial(crafts(unavailable)));
    } else {
      if (lost.length) notes.push(copy.lost(crafts(lost)));
      if (restored.length) notes.push(copy.restored(crafts(restored)));
      if (previousShortages.length) notes.push(copy.remaining(crafts(previousShortages)));
    }

    const comparison = numbers.format(change.tradeSupportWithoutChange);
    return {
      year: change.year,
      label: copy.year(String(change.year), specializations[change.specialization]),
      notes,
      support: copy.actual(numbers.format(change.tradeSupport)),
      comparison: change.initialShortage ? copy.full(comparison) : copy.prior(comparison),
    };
  });

  return { title: copy.title, intro: copy.intro, earlier: copy.earlier, rows };
}
