import { describe, type Frame, type Memory, type Motive, type Shock } from './stoneAgeModel.ts';
import { CHARACTER, characters, type Trait } from './stoneCharacter.ts';
import { SKILLS, techniques } from './stoneSkills.ts';
import {
  CUSTOM_KINDS, customKindText, customText, describeTradition, EMPHASES, emphasisText, kinOf, languageText, settling,
  settlingText, traditionNames,
} from './traditions.ts';
import { monumentText, placeText } from './stoneGatherings.ts';
import { STRAIT_KM } from './stoneRoutes.ts';
import './culture-panel.css';

interface Props {
  frame: Frame;
  foundations?: Memory[];
  span: number;
  selected: number | null;
  fr: boolean;
  focus: (region: number) => void;
  mode: 'culture' | 'events';
  colour: (id: number) => string;
}

// French agreement: « fort partage », but « forte piété ».
const MASCULINE = new Set<Trait>(['wanderlust', 'trade', 'learning', 'sharing']);
const motives: Record<Motive, [string, string]> = {
  growth: ['Growing numbers', 'Croissance'],
  depletion: ['Depleted land', 'Terres épuisées'],
  climate: ['Ice age', 'Glaciation'],
  disaster: ['Disaster', 'Catastrophe'],
  explore: ['Exploration', 'Exploration'],
};
const losses: Record<Shock | 'scarcity' | 'moved' | 'ice', [string, string]> = {
  moved: ['Everyone moved on', 'Tous sont partis'],
  ice: ['Deep cold', 'Froid extrême'],
  cold: ['Cold snap', 'Vague de froid'],
  prey: ['Prey shortage', 'Manque de gibier'],
  drought: ['Drought', 'Sécheresse'],
  illness: ['Illness', 'Maladie'],
  scarcity: ['Population decline', 'Déclin démographique'],
};
function abandonment(kind: Memory['kind']): kind is keyof typeof losses {
  return Object.hasOwn(losses, kind);
}

export function lossName(kind: Memory['kind'], fr: boolean) {
  return abandonment(kind) ? losses[kind][fr ? 1 : 0] : '';
}

export function CulturePanel({ frame, foundations, span, selected, fr, focus, mode, colour }: Props) {
  const lang = fr ? 'fr' : 'en';
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format;
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format;
  const skill = (i: number) => techniques[SKILLS[i]][lang];
  const region = (i: number) => (fr ? 'Région ' : 'Region ') + (i + 1);
  const names = traditionNames(frame.cultures);
  const culture = (id: number) => names[id];
  const word = fr ? 1 : 0;
  const year = (n: number) => (fr ? 'An ' : 'Year ') + fmt(n);
  const dot = (id: number) => <i aria-hidden="true" style={{ backgroundColor: colour(id) }} />;
  const local = selected !== null ? frame.bands.get(selected) : undefined;

  if (mode === 'culture') {
    const census = selected === null ? describe(frame).census : new Map<number, number>();
    const regions = new Map<number, number>();
    for (const b of frame.bands.values()) {
      regions.set(b.culture, (regions.get(b.culture) ?? 0) + 1);
      if (b.share) regions.set(b.minority, (regions.get(b.minority) ?? 0) + 1);
    }
    if (local) {
      census.set(local.culture, local.people * (1 - local.share));
      if (local.share) census.set(local.minority, local.people * local.share);
    }
    if (selected === null) for (const c of frame.cultures) if (!census.has(c.id)) census.set(c.id, 0);
    if (!census.size) return <small>{fr ? 'Aucun groupe présent.' : 'No groups remain here.'}</small>;
    const children = new Map<number | null, number[]>();
    for (const c of frame.cultures) {
      if (!children.has(c.parent)) children.set(c.parent, []);
      children.get(c.parent)!.push(c.id);
    }
    // Preorder keeps daughter traditions below their ancestor even when a
    // parent loses its last residents. Don't assume a fixed tree depth.
    const tree: { id: number; depth: number }[] = [];
    const stack = (children.get(null) ?? []).map((id) => ({ id, depth: 0 }));
    while (stack.length) {
      const item = stack.pop()!;
      if (census.has(item.id)) tree.push(item);
      const descendants = children.get(item.id) ?? [];
      for (let k = descendants.length - 1; k >= 0; k--)
        stack.push({ id: descendants[k], depth: item.depth + 1 });
    }
    const ties = frame.contacts.filter((e) => selected === null || e.from === selected || e.to === selected);
    // The strongest leanings, in either direction, make a people recognizable.
    const temperament = (character: ArrayLike<number>) =>
      CHARACTER.map((key, i) => ({ key, value: character[i] }))
        .filter((c) => Math.abs(c.value - 0.5) >= 0.12)
        .sort((a, b) => Math.abs(b.value - 0.5) - Math.abs(a.value - 0.5))
        .slice(0, 2)
        .map(({ key, value }) => {
          const name = characters[key].name[fr ? 1 : 0].toLowerCase();
          const high = !fr ? 'high ' : MASCULINE.has(key) ? 'fort ' : 'forte ';
          return (value > 0.5 ? high : fr ? 'faible ' : 'low ') + name;
        })
        .join(', ');
    const nature = (character: ArrayLike<number>) =>
      CHARACTER.map((key, i) => (
        <div key={key} className="he-nature" title={characters[key].effect[fr ? 1 : 0]}>
          <span>{characters[key].name[fr ? 1 : 0]}</span>
          <span className="he-nature-bar" aria-hidden="true">
            <span
              style={{
                left: 100 * Math.min(0.5, character[i]) + '%',
                width: 100 * Math.abs(character[i] - 0.5) + '%',
              }}
            />
          </span>
          <span>{pct(character[i])}</span>
        </div>
      ));
    // What each people does most today, by head. Its name keeps what it did when it first stood apart.
    const works = new Map<number, number[]>();
    for (const b of frame.bands.values()) {
      if (!b.traits) continue;
      const sum = works.get(b.culture) ?? EMPHASES.map(() => 0);
      b.traits.forEach((n, k) => { sum[k] += n * b.people; });
      works.set(b.culture, sum);
    }
    const strengths = (id: number) => {
      const sum = works.get(id) ?? [];
      return sum.map((n, k) => ({ n, k })).sort((a, b) => b.n - a.n).slice(0, 3).map(({ k }) => emphasisText[EMPHASES[k]][word]);
    };
    const living = new Set(Array.from(frame.bands.values(), (b) => b.culture));
    // A people that died out stays in the tree while somebody descends from it; whole dead branches are folded away.
    const carried = new Set<number>();
    for (const id of census.keys())
      if (census.get(id)! > 0)
        for (let at: number | null = id; at !== null && !carried.has(at); at = frame.cultures[at].parent) carried.add(at);
    const kept = tree.filter(({ id }) => carried.has(id));
    const gone = tree.filter(({ id }) => !carried.has(id));
    const row = ({ id, depth }: { id: number; depth: number }) => {
      const count = census.get(id)!;
      const c = frame.cultures[id];
      return (
        <section
          key={id}
          className={depth && !local ? 'he-branch' : undefined}
          style={{ marginInlineStart: local ? 0 : Math.min(5, depth) * 0.68 + 'rem' }}
        >
          <details>
            <summary>
              {dot(id)} <strong>{culture(id)}</strong>
              <span>
                {local
                  ? pct(count / local.people)
                  : count === 0
                    ? fr
                      ? 'Disparue'
                      : 'No survivors'
                    : fmt(count) + ' ' + (fr ? 'personnes' : 'people')}
              </span>
              {c.country && <span className="he-lineage-heritage he-tradition">{describeTradition(c, fr)}</span>}
              <span className="he-lineage-heritage">
                {c.parent === null ? (fr ? 'Origine' : 'Origin') : '↳ ' + culture(c.parent)} ·{' '}
                {year(c.year)}{!c.country && ' · ' + skill(c.specialty)}
                {!local && count > 0 && (
                  <>
                    {' '}
                    · {fmt(regions.get(id) ?? 0)} {fr ? 'rég.' : 'reg.'}
                  </>
                )}
                {temperament(c.character) && <> · {temperament(c.character)}</>}
              </span>
            </summary>
            {living.has(id) && works.has(id) && (
              <div className="he-founding">
                <b>{fr ? 'Spécialités aujourd’hui' : 'What it does most today'}</b>
                {strengths(id).map((work) => <span key={work}>{work}</span>)}
              </div>
            )}
            {c.customs && (
              <div className="he-founding">
                <b>{fr ? 'Coutumes' : 'Customs'}</b>
                {CUSTOM_KINDS.map((kind) => (
                  <span key={kind}>
                    {customKindText[kind][word]} <span>{customText[c.customs![kind]][word]}</span>
                  </span>
                ))}
              </div>
            )}
            {living.has(id) && c.name && living.size > 1 && (
              <div className="he-founding">
                <b>{fr ? 'Peuples les plus proches' : 'Nearest kin'}</b>
                {kinOf(frame.cultures, id, living, frame.year).slice(0, 3).map((kin) => (
                  <span key={kin.id}>
                    {culture(kin.id)}{' '}
                    <span>
                      {fr ? 'séparés il y a ' : 'parted '}{fmt(frame.year - kin.since)}{fr ? ' ans' : ' years ago'} ·{' '}
                      {languageText[kin.language][word]}
                    </span>
                  </span>
                ))}
                {!kinOf(frame.cultures, id, living, frame.year).length && (
                  <span>{fr ? 'Aucun parent vivant' : 'No living kin'}</span>
                )}
              </div>
            )}
            {!local && (
              <div className="he-natures">
                <b>{fr ? 'Caractère à la fondation' : 'Founding character'}</b>
                {nature(c.character)}
              </div>
            )}
            <div className="he-founding">
              <b>{fr ? 'Savoir-faire à la fondation' : 'Founding skills'}</b>
              {Array.from(c.founding, (score, i) => ({ i, score }))
                .filter((s) => s.score > 0)
                .sort((a, b) => b.score - a.score)
                .map(({ i, score }) => (
                  <span key={i}>
                    {skill(i)} <span>{pct(score)}</span>
                  </span>
                ))}
            </div>
          </details>
          <button
            type="button"
            onClick={() => focus(c.region)}
            aria-label={
              (fr ? 'Localiser le foyer de ' : 'Locate the homeland of ') +
              culture(id) +
              ' · ' +
              region(c.region)
            }
          >
            {region(c.region)} ↗
          </button>
        </section>
      );
    };
    return (
      <div className="he-lineages">
        {local && (
          <>
            <strong>{fr ? 'Caractère' : 'Character'}</strong>
            <div className="he-natures">{nature(local.character)}</div>
          </>
        )}
        {local?.traits && (
          <>
            <strong>{fr ? 'Spécialités de la région' : 'What this region does most'}</strong>
            <div className="he-stage-counts">
              {local.traits.map((n, i) => (
                <span key={i}>
                  {emphasisText[EMPHASES[i]][word]} <b>{pct(n)}</b>
                </span>
              ))}
              <span>
                {fr ? 'Vie' : 'Way of life'} <b>{settlingText[settling(local)][word]}</b>
              </span>
            </div>
          </>
        )}
        <strong>
          {fr ? 'Lignées' : 'Ancestry'} · {fmt(kept.length)}
        </strong>
        {local ? (
          <details className="he-ties">
            <summary>
              {fr ? 'Échanges' : 'Exchange links'} · {fmt(ties.length)}
            </summary>
            {ties
              .sort((a, b) => b.strength - a.strength)
              .map((e) => {
                const j = e.to === selected ? e.from : e.to;
                return (
                  <button key={j} type="button" onClick={() => focus(j)}>
                    {region(j)} · {fr ? 'Intensité' : 'Strength'} {pct(e.strength)} ↗
                  </button>
                );
              })}
          </details>
        ) : (
          <small>
            {' '}
            · {fmt(ties.length)} {fr ? 'liens d’échange' : 'exchange links'}
          </small>
        )}
        {kept.map(row)}
        {gone.length > 0 && (
          <details className="he-ties">
            <summary>
              {fr ? 'Lignées éteintes' : 'Lines that died out'} · {fmt(gone.length)}
            </summary>
            {gone.map(row)}
          </details>
        )}
        <small>
          {fr
            ? 'Une tradition se divise quand les échanges faiblissent, quand la distance grandit ou quand on ne vit plus de la même façon. Les contacts peuvent aussi en réunir deux. Sa description dit ce qu’elle faisait à ses débuts.'
            : 'A tradition divides when exchange weakens, when distance grows or when people no longer live alike. Contact can also merge two. Its description says what it did when it began.'}
        </small>
      </div>
    );
  }

  const events = frame.events.filter(
    (e) => selected === null || e.region === selected || e.from === selected,
  );
  const causes = new Map<keyof typeof losses, number>();
  for (const e of events) if (abandonment(e.kind)) causes.set(e.kind, (causes.get(e.kind) ?? 0) + 1);
  const reasons = new Map<Motive, number>();
  for (const e of events)
    if (e.why && e.migrants && e.from !== undefined && (selected === null || e.from === selected))
      reasons.set(e.why, (reasons.get(e.why) ?? 0) + e.migrants);
  const title = (e: Memory) => {
    if (abandonment(e.kind))
      return (fr ? 'Dépeuplement' : 'Depopulation') + ' · ' + losses[e.kind][fr ? 1 : 0];
    switch (e.kind) {
      case 'split': {
        const parent = frame.cultures[e.culture].parent;
        return (parent === null ? '' : culture(parent) + ' → ') + culture(e.culture);
      }
      case 'origin':
        return fr ? 'Premier foyer' : 'First homeland';
      case 'migration':
        return fr ? 'Nouveau foyer' : 'New settlement';
      case 'raid':
        return fr ? 'Terres prises de force' : 'Land taken by force';
      case 'arrival':
        return fr ? 'Arrivée' : 'Arrival';
      case 'failed':
        if (e.reason === 'repelled') return fr ? 'Assaut repoussé' : 'Attack driven off';
        return e.reason === 'shortage'
          ? fr
            ? 'Échec · nourriture insuffisante'
            : 'Turned back · insufficient food'
          : fr
            ? 'Échec · conditions difficiles'
            : 'Turned back · exposure';
      case 'scout':
        return fr ? 'Retour de reconnaissance' : 'Scouts return';
      case 'merge':
        return culture(e.culture) + (fr ? ' rejoint ' : ' absorbed into ') + culture(e.into!);
      case 'extinct':
        return fr ? 'Fin de la tradition' : 'Tradition ends';
      case 'custom':
        return (fr ? 'Nouvelle coutume' : 'New custom') + ' · ' + customText[e.custom!][word];
      case 'gathering':
        return fr ? 'Premier rassemblement' : 'First gathering';
      case 'monument':
        return monumentText[frame.monuments?.find((one) => one.region === e.region)?.kind ?? 'stones'][word];
      case 'management':
        return fr ? 'Gestion des plantes' : 'Plant management begins';
      case 'cultivation':
        return fr ? 'Mise en culture indépendante' : 'Independent cultivation';
      case 'domestication':
        return fr ? 'Domestication locale' : 'Local domestication';
      case 'farming':
        return fr ? 'Essor de l’agriculture' : 'Farming takes hold';
      case 'adoption':
        return (fr ? 'Agriculture apprise auprès de ' : 'Cultivation learned from ') + region(e.from!);
      case 'abandon':
        return fr ? 'Abandon des cultures' : 'Cultivation abandoned';
      case 'canoe':
        return fr ? 'Début de la pêche en pirogue' : 'Canoe fishing begins';
      case 'crossing':
        if (e.route && e.route.hop > STRAIT_KM) return fr ? 'Traversée de la haute mer' : 'Open sea crossed';
        return fr ? 'Traversée du détroit' : 'Strait crossed';
      case 'return':
        return fr ? 'Repeuplement' : 'Resettlement';
      case 'contact':
        return fr ? 'Traditions qui se mêlent' : 'Traditions mix';
      case 'lost':
        return (fr ? 'Oubli' : 'Forgotten') + ' · ' + skill(e.skill!);
      case 'learned':
        return (fr ? 'Acquisition' : 'Learned') + ' · ' + skill(e.skill!);
    }
  };
  // Keep rare events visible even when many regions lose the same skill.
  const priority = (e: Memory) =>
    ['cultivation', 'monument', 'domestication', 'farming', 'merge', 'extinct', 'split', 'raid', 'crossing', 'origin'].includes(
      e.kind,
    )
      ? 0
      : abandonment(e.kind) || e.founded || e.kind === 'adoption'
        ? 1
        : e.kind === 'contact'
          ? 2
          : 3;
  const limit = 12;
  if (selected === null) events.sort((a, b) => priority(a) - priority(b) || b.year - a.year);
  // Include an example of each kind before filling the remaining places.
  const examples = new Map<Memory['kind'], Memory>();
  if (selected === null) for (const e of events) if (!examples.has(e.kind)) examples.set(e.kind, e);
  const gatherings = (frame.gatherings ?? []).filter((one) => selected === null || one.members.includes(selected))
    .sort((a, b) => a.since - b.since);
  const recent = [...new Set([...examples.values(), ...events])]
    .slice(0, selected === null ? limit : events.length)
    .sort((a, b) => b.year - a.year || priority(a) - priority(b));
  const journey = (e: Memory) =>
    e.route && (
      <small>
        {region(e.from!)} → {region(e.region)} · {fmt(e.route.km)} km ·{' '}
        {e.route.sea
          ? fmt(e.route.sea) +
            (fr ? ' km en mer' : ' km at sea') +
            (e.route.hop < e.route.sea
              ? fr
                ? ` (${fmt(e.route.hop)} km au plus d’une traite)`
                : ` (${fmt(e.route.hop)} km longest hop)`
              : '')
          : e.route.coastal
            ? fr
              ? 'littoral'
              : 'coastal'
            : fr
              ? 'par terre'
              : 'overland'}{' '}
        · {fr ? 'altitude max.' : 'peak'} {fmt(e.route.peak)} m
        <br />
        {fmt(e.sent!)} {fr ? (e.sent === 1 ? 'départ' : 'départs') : 'left'} · {fmt(e.migrants!)}{' '}
        {fr ? (e.migrants === 1 ? 'arrivée' : 'arrivées') : 'arrived'} · {fmt(e.returned!)}{' '}
        {fr ? (e.returned === 1 ? 'retour' : 'retours') : 'returned'} · {fmt(e.deaths!)}{' '}
        {fr ? 'décès' : 'died'} · {fmt(e.stops!)}{' '}
        {fr ? (e.stops === 1 ? 'halte' : 'haltes') : e.stops === 1 ? 'stop' : 'stops'}
        {e.why && ' · ' + motives[e.why][fr ? 1 : 0]}
      </small>
    );
  return (
    <div className="he-lineages">
      {foundations && (
        <div className="he-founders">
          <strong>
            {fr ? 'Fondations cumulées' : 'Settlements founded'} · {fmt(foundations.length)}
          </strong>
          <small>
            {fr ? 'Depuis l’origine, repeuplements inclus' : 'Since emergence, including resettlement'}
          </small>
          {(selected !== null ? foundations : foundations.slice(-2)).map((e, i) => (
            <button key={i} type="button" onClick={() => focus(e.region)}>
              {year(e.year)} · {culture(e.culture)} ↗ {journey(e)}
            </button>
          ))}
        </div>
      )}
      <small>
        {frame.year > 0 && (
          <>
            {fmt(Math.max(0, frame.year - span))}–{fmt(frame.year)} {fr ? 'ans' : 'years'} ·{' '}
          </>
        )}
        {events.length === 0
          ? fr
            ? 'Aucun événement'
            : 'No events'
          : events.length > recent.length
            ? fr
              ? 'Faits marquants'
              : 'Highlights'
            : fr
              ? 'Événements'
              : 'Events'}
      </small>
      {gatherings.length > 0 && (
        <details className="he-ties" open={selected !== null}>
          <summary>
            {fr ? 'Rassemblements' : 'Gatherings'} · {fmt(gatherings.length)}
          </summary>
          {gatherings.slice(0, 40).map((one) => {
            const mark = frame.monuments?.find(({ region: at }) => at === one.region);
            const people = one.members.reduce((sum, i) => sum + (frame.bands.get(i)?.people ?? 0), 0);
            return (
              <button key={one.region} type="button" onClick={() => focus(one.region)}>
                {region(one.region)} ↗{mark && ' · ' + monumentText[mark.kind][word]}
                <small>
                  {placeText[one.place][word]} · {one.members.length} {fr ? 'régions' : 'regions'} · {fmt(people)}{' '}
                  {fr ? 'personnes à portée' : 'people within reach'} · {fr ? 'depuis l’an ' : 'since year '}{fmt(one.since)}
                </small>
              </button>
            );
          })}
        </details>
      )}
      {reasons.size > 0 && (
        <div className="he-lineage-motives">
          <strong>{fr ? 'Pourquoi on part' : 'Why people left'}</strong>
          {[...reasons]
            .sort((a, b) => b[1] - a[1])
            .map(([why, n]) => (
              <span key={why}>
                {motives[why][fr ? 1 : 0]} {fmt(n)}
              </span>
            ))}
        </div>
      )}
      {causes.size > 0 && (
        <div className="he-lineage-losses">
          <strong>{fr ? 'Dépeuplement' : 'Depopulation'}</strong>
          {Array.from(causes, ([kind, n]) => (
            <span key={kind}>
              {losses[kind][fr ? 1 : 0]} {fmt(n)}
            </span>
          ))}
        </div>
      )}
      {recent.map((e, i) => (
        <button type="button" key={i} className="he-lineage-event" onClick={() => focus(e.region)}>
          {dot(e.culture)}
          <span>
            {title(e)}
            {journey(e)}
            {e.origin !== undefined && (
              <small>
                {fr ? 'Origine' : 'Origin'} · {region(frame.origins[e.origin].region)} ·{' '}
                {year(frame.origins[e.origin].year)}
              </small>
            )}
            <small>
              {year(e.year)} · {region(e.region)}
              {e.kind !== 'split' && ' · ' + culture(e.culture)}
            </small>
          </span>
          <span aria-hidden="true">↗</span>
        </button>
      ))}
    </div>
  );
}
