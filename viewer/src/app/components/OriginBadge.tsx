import { usePageText } from '../i18n/pageText';
import { peopleOf, type Origin } from '../origins';
import { href } from '../router';
import type { World } from '../store';
import { headerTruth, TRUTH_HINTS, truthOfOrigin } from '../truth';
import type { EntityId } from '../types';
import { TruthBadge } from './TruthBadge';

export function OriginBadge({ origin }: { origin: Origin }) {
  return <TruthBadge truth={truthOfOrigin(origin)} />;
}

/** Says above an entity's page where it comes from. In a world without an author, only a legend says so. */
export function OriginNote({ world, id }: { world: World; id: EntityId }) {
  const t = usePageText();
  const truth = headerTruth(world, id);
  if (!truth) return null;
  const people = peopleOf(world, id);

  return (
    <p className="mb-4 flex flex-wrap items-baseline gap-2 text-sm text-[var(--ink-faint)]">
      <TruthBadge truth={truth} />
      <span>{t(TRUTH_HINTS[truth])}</span>
      {people && (
        <a
          href={href(`/authored/${encodeURIComponent(people.id)}`)}
          className="text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]"
        >
          {t('Its written history')}
        </a>
      )}
    </p>
  );
}
