import { SKILLS, techniques, index, PREREQUISITE, type Skill } from './stoneSkills.ts';
import type { Habitat } from './stoneAgeModel.ts';

type Props = {
  fr: boolean;
  skills: ArrayLike<number>;
  cell?: Habitat;
  previous?: ArrayLike<number>;
  /** Attention per skill, for one community. */
  focus?: number[];
  chosen: Skill;
  choose: (skill: Skill) => void;
};

const tiers: Skill[][] = [];
const depth = (s: Skill): number => 1 + Math.max(-1, ...techniques[s].requires.map(depth));
for (const skill of SKILLS) (tiers[depth(skill)] ??= []).push(skill);

export function SkillTree({ fr, skills, cell, previous, focus, chosen, choose }: Props) {
  const name = (k: Skill) => (fr ? techniques[k].fr : techniques[k].en);
  const technique = techniques[chosen],
    current = skills[index[chosen]];
  const pct = (n: number) => Math.round(n * 100) + (fr ? '\u202f%' : '%');
  const missing = technique.requires.filter((k) => skills[index[k]] < PREREQUISITE);
  const trend = previous ? Math.round((current - previous[index[chosen]]) * 100) : 0;
  const use = cell ? technique.practice(cell) : 0;
  return (
    <div className="he-skill-tree">
      <div className="he-skill-detail">
        <div>
          <b>
            {name(chosen)} · {pct(current)}
          </b>
          {!!trend && (
            <span className={trend < 0 ? 'fall' : 'rise'}>
              {trend > 0 ? '+' : ''}
              {trend} {fr ? 'pts / millénaire' : 'pts / kyr'}
            </span>
          )}
        </div>
        <p>{technique.effect[fr ? 1 : 0]}</p>
        {cell && (
          <p>
            {missing.length
              ? fr
                ? 'Prérequis manquants'
                : 'Missing prerequisites'
              : !use
                ? fr
                  ? 'Sans pratique ici'
                  : 'No local use'
                : use < 0.2
                  ? fr
                    ? 'Pratique rare'
                    : 'Rarely practiced'
                  : fr
                    ? 'Pratiqué ici'
                    : 'Practiced here'}
          </p>
        )}
        {technique.requires.length > 0 ? (
          <div className="he-needs">
            <span>
              {fr ? 'Nécessite' : 'Needs'} {pct(PREREQUISITE)}
            </span>
            {technique.requires.map((k) => (
              <button
                key={k}
                type="button"
                className={cell && missing.includes(k) ? 'fall' : ''}
                onClick={() => choose(k)}
              >
                {name(k)} ↗
              </button>
            ))}
          </div>
        ) : (
          <small>{fr ? 'Savoir de base' : 'Foundational skill'}</small>
        )}
      </div>
      {focus && (
        <small>
          {fr ? 'Points forts : ' : 'Focuses on '}
          {SKILLS.filter((_, i) => focus[i] >= 0.5)
            .map(name)
            .join(', ')
            .toLowerCase()}
          .{' '}
          {fr
            ? 'Le reste revient peu à peu au niveau de base.'
            : 'Everything else slips back to a basic level.'}
        </small>
      )}
      <div className="he-skill-scroll" tabIndex={0} aria-label={fr ? 'Tous les savoirs' : 'All skills'}>
        {tiers.map((keys, i) => (
          <section key={i}>
            <h4>{(fr ? 'Niveau ' : 'Tier ') + (i + 1)}</h4>
            {keys.map((k) => {
              const value = skills[index[k]],
                prior = previous?.[index[k]] ?? value;
              return (
                <button key={k} type="button" aria-pressed={chosen === k} onClick={() => choose(k)}>
                  <span>
                    {(focus?.[index[k]] ?? 0) >= 0.5 && '◆ '}
                    {name(k)}
                  </span>
                  <span>
                    {prior - value > 0.01 ? '↓ ' : value - prior > 0.01 ? '↑ ' : ''}
                    {pct(value)}
                  </span>
                  <span className="bar">
                    <span style={{ width: value * 100 + '%' }} />
                  </span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
