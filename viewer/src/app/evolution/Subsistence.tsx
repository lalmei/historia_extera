import { areaKm2, camps, CAMP_SIZE, foodSupply, type Frame, type Habitat } from './stoneAgeModel.ts';
import { recover } from './stoneEcology.ts';
import { canoeFishing, SKILLS } from './stoneSkills.ts';

interface Props {
  frame: Frame;
  cells: Habitat[];
  selected: number | null;
  seed: number;
  fr: boolean;
}

export function Subsistence({ frame, cells, selected, seed, fr }: Props) {
  const lang = fr ? 'fr' : 'en';
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format;
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format;
  const vacant = selected !== null && !frame.bands.has(selected);
  let area = 0,
    people = 0,
    groups = 0,
    land = 0,
    water = 0,
    crops = 0,
    boats = 0;
  const left = { plants: 0, game: 0, fish: 0, water: 0 };
  for (const i of selected === null ? frame.bands.keys() : [selected]) {
    const b = frame.bands.get(i);
    const cell = cells[i];
    const supply = foodSupply(
      cell,
      b?.skills ?? new Float32Array(SKILLS.length),
      frame.year,
      seed,
      frame.stocks.get(i),
      b?.farm,
    );
    area += areaKm2(cell);
    const stock = recover(cell, frame.year, frame.stocks.get(i));
    left.plants += stock.plants * areaKm2(cell);
    left.game += stock.game * areaKm2(cell);
    if (supply.water) {
      left.fish += stock.fish * areaKm2(cell);
      left.water += areaKm2(cell);
    }
    land += supply.land;
    water += supply.water;
    crops += supply.crops;
    if (b) {
      people += b.people;
      groups += camps(b.people);
      if (canoeFishing(cell, b.skills)) boats++;
    }
  }
  if (!area) return <small>{fr ? 'Aucune région habitée.' : 'No occupied regions.'}</small>;
  const capacity = land + water + crops;
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 }).format;
  const share = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format;
  const resources = [
    { label: fr ? 'Plantes et gibier' : 'Plants & game', value: land, color: '#b0e489' },
    { label: fr ? 'Poisson' : 'Fish', value: water, color: '#70d9ff' },
    { label: fr ? 'Gain agricole net' : 'Net crops', value: crops, color: '#ffd685' },
  ];
  return (
    <div className="he-subsistence">
      <div>
        <strong>
          {decimal((people * 100) / area)} {fr ? 'personnes' : 'people'} / 100 km²
        </strong>
        <small>
          {fmt(area)} km² ·{' '}
          {selected === null
            ? fr
              ? 'terres habitables des régions peuplées'
              : 'usable land in occupied regions'
            : fr
              ? 'terres habitables'
              : 'usable land'}
        </small>
      </div>
      <div>
        <strong>
          {fr ? 'Nourriture pour ' : 'Food for '}
          {fmt(capacity)} {fr ? 'personnes' : 'people'}
        </strong>
        {capacity > 0 && (
          <>
            <div className="he-food-bar" aria-hidden="true">
              {resources.map((r) => (
                <div
                  key={r.label}
                  style={{ width: (r.value / capacity) * 100 + '%', backgroundColor: r.color }}
                />
              ))}
            </div>
            <div className="he-food-key">
              {resources.map((r) => (
                <span key={r.label} style={{ color: r.color }}>
                  {r.label} {pct(r.value / capacity)}
                </span>
              ))}
            </div>
          </>
        )}
        {vacant ? (
          <small>{fr ? 'Estimation sans savoirs locaux.' : 'Estimated without local skills.'}</small>
        ) : (
          people > capacity && (
            <small>
              {fr
                ? 'La nourriture manque. Les départs sont plus probables.'
                : 'Food is scarce. More groups may leave.'}
            </small>
          )
        )}
      </div>
      <div>
        <strong>{fr ? 'Ce qu’il reste sur place' : 'What is left of the wild'}</strong>
        <div className="he-food-key">
          <span style={{ color: '#b0e489' }}>
            {fr ? 'Plantes' : 'Plants'} {share(left.plants / area)}
          </span>
          <span style={{ color: '#f0b27a' }}>
            {fr ? 'Gibier' : 'Game'} {share(left.game / area)}
          </span>
          {left.water > 0 && (
            <span style={{ color: '#70d9ff' }}>
              {fr ? 'Poisson' : 'Fish'} {share(left.fish / left.water)}
            </span>
          )}
        </div>
        <small>
          {left.game / area < 0.25
            ? fr
              ? 'Le gibier est épuisé. Il revient lentement, à partir des rares bêtes restantes.'
              : 'Game is hunted out. Herds rebuild slowly from the few that remain.'
            : fr
              ? 'Comparé à une terre que personne n’exploite.'
              : 'Compared with land nobody uses.'}
        </small>
      </div>
      {!vacant && (
        <div>
          <strong>
            {fr ? 'Pêche en pirogue' : 'Canoe fishing'} ·{' '}
            {selected === null
              ? fmt(boats) +
                (fr ? (boats === 1 ? ' région' : ' régions') : boats === 1 ? ' region' : ' regions')
              : boats
                ? 'active'
                : 'inactive'}
          </strong>
          <small>
            {fr
              ? 'Environ ' +
                fmt(groups) +
                (groups === 1 ? ' campement de ' : ' campements de ') +
                CAMP_SIZE +
                ' personnes en moyenne.'
              : 'About ' +
                fmt(groups) +
                (groups === 1 ? ' camp, assuming ' : ' camps, assuming ') +
                CAMP_SIZE +
                ' people per camp.'}
          </small>
        </div>
      )}
    </div>
  );
}
