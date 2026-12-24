import type { Frame, Habitat } from './stoneAgeModel.ts';
import type { Farm } from './stoneAgriculture.ts';

interface Props {
  frame: Frame;
  cells: Habitat[];
  selected: number | null;
  fr: boolean;
  focus: (i: number) => void;
  colour: (i: number) => string;
}

export function stageLabels(fr: boolean): Record<Farm['stage'], string> {
  return fr
    ? {
        gathering: 'Cueillette',
        management: 'Gestion des plantes',
        cultivation: 'Mise en culture',
        domestication: 'Domestication',
        farming: 'Agriculture',
      }
    : {
        gathering: 'Foraging',
        management: 'Plant management',
        cultivation: 'Cultivation',
        domestication: 'Domestication',
        farming: 'Farming',
      };
}

export function Farming({ frame, cells, selected, fr, focus, colour }: Props) {
  const lang = fr ? 'fr' : 'en';
  const fmt = new Intl.NumberFormat(lang).format;
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format;
  const region = (i: number) => (fr ? 'Région ' : 'Region ') + (i + 1);
  const labels = stageLabels(fr);
  const counts = new Map<Farm['stage'], number>();
  const spread = frame.origins.map(() => 0);
  for (const b of frame.bands.values()) {
    const stage = b.farm?.stage ?? 'gathering';
    counts.set(stage, (counts.get(stage) ?? 0) + 1);
    if (b.farm?.origin != null) spread[b.farm.origin]++;
  }
  const b = selected === null ? undefined : frame.bands.get(selected);
  const farm = b?.farm;
  const origin = (i: number) => {
    const o = frame.origins[i];
    return (
      <button key={i} type="button" className="he-lineage-event" onClick={() => focus(o.region)}>
        <i style={{ background: colour(i) }} />
        <span>
          {region(o.region)} · {fr ? 'an ' : 'year '}
          {fmt(o.year)} · Culture {o.culture + 1}
          <small>
            {fr ? 'Régions pratiquantes' : 'Regions using this tradition'} · {fmt(spread[i])}
          </small>
        </span>
        <span aria-hidden="true">↗</span>
      </button>
    );
  };
  return (
    <div className="he-lineages">
      {selected === null ? (
        <>
          <strong>{fr ? 'Régions par pratique' : 'Regions by practice'}</strong>
          <div className="he-stage-counts">
            {(Object.keys(labels) as Farm['stage'][]).map((k) => (
              <span key={k}>
                {labels[k]} <b>{fmt(counts.get(k) ?? 0)}</b>
              </span>
            ))}
          </div>
          <strong>
            {fr ? 'Foyers indépendants' : 'Independent origins'} · {fmt(spread.length)}
          </strong>
          {frame.origins.map((_, i) => origin(i))}
        </>
      ) : (
        <>
          <strong>{b ? labels[farm?.stage ?? 'gathering'] : fr ? 'Inhabitée' : 'Uninhabited'}</strong>
          {farm?.since !== undefined && (
            <>
              {' '}
              · {fr ? 'culture depuis l’an ' : 'cultivating since year '}
              {fmt(farm.since)}
            </>
          )}
          {farm && (
            <div className="he-stage-counts">
              <span>
                {fr ? 'Savoirs' : 'Knowledge'} <b>{pct(farm.knowledge)}</b>
              </span>
              <span>
                {fr ? 'Sélection' : 'Selection'} <b>{pct(farm.selection)}</b>
              </span>
              <span>
                {fr ? 'Effort agricole' : 'Field effort'} <b>{pct(farm.effort)}</b>
              </span>
            </div>
          )}
          {farm?.from !== undefined && (
            <button type="button" onClick={() => focus(farm.from!)}>
              {fr ? 'Appris auprès de' : 'Learned from'} {region(farm.from)} ↗
            </button>
          )}
          {farm?.origin !== undefined && (
            <div>
              <strong>{fr ? 'Foyer d’origine' : 'Original discovery'}</strong>
              {origin(farm.origin)}
            </div>
          )}
          {frame.origins.map(
            (o, i) =>
              o.region === selected &&
              i !== farm?.origin && (
                <div key={i}>
                  {fr ? 'Ancien foyer' : 'Earlier discovery'}
                  {origin(i)}
                </div>
              ),
          )}
        </>
      )}
      <small className="he-farm-note">
        {cells.some((c) => c.rainfed)
          ? fr
            ? 'La culture pluviale donne une indication du potentiel agricole. Elle ne prouve pas la présence de plantes sauvages adaptées. La pêche peut rester plus avantageuse.'
            : 'Rainfed suitability estimates potential. Wild ancestors may be absent and fishing may pay better. Only cultivated plots add food.'
          : fr
            ? 'Aucune donnée de culture pluviale utilisable sur cette planète.'
            : 'No usable rainfed crop potential on this planet.'}
      </small>
    </div>
  );
}
