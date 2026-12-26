import { useLanguage } from '../i18n/LanguageProvider';
import type { World } from '../store';
import { techniques } from './stoneSkills';
import { stageLabels } from './Farming';
import { CUSTOM_KINDS, customKindText, customText, describeTradition, EMPHASES, emphasisText, traditionNames } from './traditions';

export function StoneOrigins({ world, id }: { world: World; id: string }) {
  const { language } = useLanguage();
  const source = world.export.prehistory;
  if (!source) return null;
  const fr = language === 'fr';
  const { census, cultures, settlements } = source;
  const region = settlements.find((s) => s.id === id)?.region;
  const local = census.communities.find((c) => c.region === region);
  const lineage = local?.culture ?? cultures.find((c) => c.id === id)?.lineage;
  if (lineage === undefined) return null;
  const tradition = census.cultures[lineage];
  const names = traditionNames(census.cultures), word = fr ? 1 : 0;
  const crop = local?.farm?.origin === undefined ? undefined : census.origins[local.farm.origin];
  const fmt = new Intl.NumberFormat(language).format;
  const pct = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format;
  const regionName = (i: number) => (fr ? 'Région ' : 'Region ') + (i + 1);
  const skill = (i: number) => techniques[census.skillNames[i]][fr ? 'fr' : 'en'];
  const skills = local?.skills ?? tradition.founding;
  return (
    <section className="my-3 space-y-1 border-l-2 border-[var(--primary)] pl-3 text-sm">
      <h3 className="font-semibold">
        {fr ? 'Âge de pierre' : 'Stone Age'} · {fmt(census.year)} {fr ? 'ans' : 'years'}
      </h3>
      {local && (
        <p>
          {regionName(local.region)} · {fmt(local.people)} {fr ? 'personnes' : 'people'}
          {local.settled !== undefined && (
            <>
              {' '}
              · {fr ? 'depuis l’an' : 'settled in year'} {fmt(local.settled)}
            </>
          )}
        </p>
      )}
      <p>
        {names[lineage]}
        {tradition.country && ' · ' + describeTradition(tradition, fr)}
        {local && local.share > 0 && (
          <>
            {' '}
            ({pct(1 - local.share)}) · {names[local.minority]} ({pct(local.share)})
          </>
        )}
        {!local && (
          <>
            {' '}
            · {regionName(tradition.region)} · {fmt(tradition.year)}
            {tradition.parent !== null && (
              <>
                {' '}
                · {fr ? 'issue de' : 'branched from'} {names[tradition.parent]}
              </>
            )}
          </>
        )}
      </p>
      {tradition.customs && (
        <p>
          {CUSTOM_KINDS.map((kind) => customKindText[kind][word] + (fr ? ' : ' : ': ') + customText[tradition.customs![kind]][word].toLowerCase()).join(' · ')}
        </p>
      )}
      {local?.traits && (
        <p>
          {fr ? 'Spécialités : ' : 'Does most: '}
          {local.traits.map((n, k) => ({ n, k })).sort((a, b) => b.n - a.n).slice(0, 3)
            .map(({ k }) => emphasisText[EMPHASES[k]][word].toLowerCase()).join(', ')}
        </p>
      )}
      {local && (
        <p>
          {stageLabels(fr)[local.farm?.stage ?? 'gathering']}
          {crop && (
            <>
              {' '}
              · {fr ? 'foyer agricole' : 'crop origin'} · {regionName(crop.region)} · {fmt(crop.year)}
            </>
          )}
        </p>
      )}
      <details>
        <summary className="cursor-pointer text-[var(--primary)]">
          {local
            ? fr
              ? 'Savoir-faire hérités'
              : 'Inherited skills'
            : fr
              ? 'Savoir-faire initiaux'
              : 'Founding skills'}
        </summary>
        <dl className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-5 tabular-nums">
          {skills.map((v, i) => (
            <div className="flex justify-between gap-1" key={i}>
              <dt>{skill(i)}</dt>
              <dd className="text-right">{pct(v)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
