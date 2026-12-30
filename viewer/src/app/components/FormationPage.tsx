import { useEffect, useMemo, useState } from 'react';
import { readBirth } from '../evolution/planet';
import { birthOf } from '../formation';
import { CAN_GENERATE } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { sameWorld } from '../olderBirth';
import type { World } from '../store';
import type { WorldBirth } from '../types';
import { PageTitle } from './common';
import { FormationStory } from './Formation';
import '../evolution/evolution.css';

/** The world's birth, to watch a stage at a time. The Cosmology page has the same account to read. */
export function FormationPage({ world }: { world: World }) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'formationPage', key);
  const { world: exported, meta } = world.export;
  const recorded = useMemo(() => birthOf(exported), [exported]);
  /** Told by the engine for an older export. Null when it cannot be. */
  const [asked, setAsked] = useState<WorldBirth | null>();
  useEffect(() => {
    if (recorded) return;
    setAsked(undefined);
    if (!CAN_GENERATE) return setAsked(null);
    const ctl = new AbortController();
    readBirth(meta.seed, ctl.signal).catch(() => undefined).then((birth) => {
      if (!ctl.signal.aborted) setAsked(birth && sameWorld(birth, exported) ? birth : null);
    });
    return () => ctl.abort();
  }, [recorded, exported, meta.seed]);
  const birth = recorded ?? asked;

  return (
    <div>
      <PageTitle
        eyebrow={exported.designation || exported.name}
        title={translateIn(language, 'formation', 'title', { name: exported.name })}
      />
      {birth ? (
        <>
          <div className="relative h-[max(38rem,calc(100dvh-17rem))] overflow-hidden rounded-lg border border-[var(--rule)]">
            <FormationStory seed={meta.seed} world={birth} />
          </div>
          <p className="mt-4 text-xs text-[var(--ink-faint)]">{translateIn(language, 'formation', 'about')} {tr('about')}</p>
        </>
      ) : (
        <p role="status" className="text-sm text-[var(--ink-soft)]">
          {tr(birth === undefined ? 'asking' : 'absent')}
        </p>
      )}
    </div>
  );
}
