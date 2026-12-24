import {
  describe,
  ISOLATION,
  REMOTE_CENTURIES,
  CONTACT_KM,
  type Frame,
  type Memory,
  type Shock,
} from './stoneAgeModel.ts';
import { SKILLS, techniques } from './stoneSkills.ts';
import './culture-panel.css';

interface Props {
  frame: Frame;
  span: number;
  selected: number | null;
  fr: boolean;
  focus: (region: number) => void;
  mode: 'culture' | 'events';
  colour: (id: number) => string;
}

const losses: Record<Shock | 'scarcity', [string, string]> = {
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

export function CulturePanel({ frame, span, selected, fr, focus, mode, colour }: Props) {
  const lang = fr ? 'fr' : 'en';
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format;
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format;
  const skill = (i: number) => techniques[SKILLS[i]][lang];
  const region = (i: number) => (fr ? 'Région ' : 'Region ') + (i + 1);
  const culture = (id: number) => 'Culture ' + (id + 1);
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
    return (
      <div className="he-lineages">
        {[...census]
          .sort((a, b) => b[1] - a[1])
          .map(([id, count]) => {
            const c = frame.cultures[id];
            return (
              <section key={id}>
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
                    <span className="he-lineage-heritage">
                      {c.parent === null ? (fr ? 'Origine' : 'Origin') : '↳ ' + culture(c.parent)} ·{' '}
                      {year(c.year)} · {skill(c.specialty)}
                      {!local && count > 0 && (
                        <>
                          {' '}
                          · {fmt(regions.get(id) ?? 0)} {fr ? 'rég.' : 'reg.'}
                        </>
                      )}
                    </span>
                  </summary>
                  <div className="he-founding">
                    <b>{fr ? 'Savoirs à la fondation' : 'Founding skills'}</b>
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
          })}
        <small>
          {fr
            ? `Une tradition peut se diviser après ${ISOLATION * 100} ans d’isolement ou ${REMOTE_CENTURIES * 100} ans à plus de ${CONTACT_KM} km du foyer.`
            : `A tradition can split after ${ISOLATION * 100} years apart or ${REMOTE_CENTURIES * 100} years beyond ${CONTACT_KM} km from its core.`}
        </small>
      </div>
    );
  }

  const events = frame.events.filter(
    (e) => selected === null || e.region === selected || e.from === selected,
  );
  const causes = new Map<keyof typeof losses, number>();
  for (const e of events) if (abandonment(e.kind)) causes.set(e.kind, (causes.get(e.kind) ?? 0) + 1);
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
        return fmt(e.migrants!) + (fr ? ' personnes de la région ' : ' people from region ') + (e.from! + 1);
      case 'canoe':
        return fr ? 'Début de la pêche en pirogue' : 'Canoe fishing begins';
      case 'crossing':
        return fr ? 'Traversée du détroit' : 'Strait crossed';
      case 'return':
        return fr ? 'Repeuplement' : 'Resettlement';
      case 'contact':
        return fr ? 'Mélange culturel' : 'Cultures mix';
      case 'lost':
        return (fr ? 'Oubli' : 'Forgotten') + ' · ' + skill(e.skill!);
      case 'learned':
        return (fr ? 'Acquisition' : 'Learned') + ' · ' + skill(e.skill!);
    }
  };
  // Keep rare events visible even when many regions lose the same skill.
  const priority = (e: Memory) =>
    e.kind === 'split' || e.kind === 'crossing' || e.kind === 'origin'
      ? 0
      : abandonment(e.kind) || e.kind === 'return'
        ? 1
        : e.kind === 'contact'
          ? 2
          : 3;
  const limit = 12;
  if (selected === null) events.sort((a, b) => priority(a) - priority(b) || b.year - a.year);
  // Include an example of each kind before filling the remaining places.
  const examples =
    selected === null
      ? [
          ...new Map(
            events
              .slice()
              .reverse()
              .map((e) => [e.kind, e]),
          ).values(),
        ]
      : [];
  const recent = [...new Set([...examples, ...events])]
    .slice(0, selected === null ? limit : events.length)
    .sort((a, b) => b.year - a.year || priority(a) - priority(b));
  return (
    <div className="he-lineages">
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
