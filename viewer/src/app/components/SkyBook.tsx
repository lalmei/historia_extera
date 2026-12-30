import { useLanguage } from '../i18n/LanguageProvider';
import { tomePassage } from '../i18n/prose.ts';
import { translateIn } from '../i18n/translations.ts';
import { claimKey } from '../knowledge';
import { href } from '../router';
import { toldReadings } from '../skyBooks';
import type { World } from '../store';
import type { Artifact } from '../types';
import { Panel } from './common';

const YEARS_SHOWN = 4;

/** What a book gives of the comets, beside what became of each reading (#214). */
export function SkyBook({ world, artifact }: { world: World; artifact: Artifact }) {
  const { language } = useLanguage();
  const say = (key: string, values?: Record<string, string | number>) => translateIn(language, 'historiography', `sky.${key}`, values);
  const readings = toldReadings(world, artifact);
  if (!readings.length) return null;

  return (
    <Panel title={say('title')}>
      <p className="text-sm text-[var(--ink-soft)]">{say('intro')}</p>
      <div className="mt-3 hidden gap-4 text-xs text-[var(--ink-faint)] sm:grid sm:grid-cols-2">
        <span>{say('said')}</span>
        <span>{say('record')}</span>
      </div>
      <div className="mt-2 space-y-2">
        {readings.map(({ section, claimantId, claim, again }) => (
          <div key={claimKey(claimantId, claim.id)} className="grid gap-x-4 gap-y-1 border-t border-[var(--line)] pt-2 text-sm sm:grid-cols-2">
            <p><span className="text-xs text-[var(--ink-faint)] sm:hidden">{say('said')} · </span>{tomePassage(world, language, artifact, section)}</p>
            <div>
              <span className="text-xs text-[var(--ink-faint)] sm:hidden">{say('record')} · </span>
              <p>{say(`verdict.${claim.verdict}`, { year: claim.settledYear ?? claim.year })}</p>
              <p>
                {again.length
                  ? say(again.length > YEARS_SHOWN ? 'more' : 'again', { years: again.slice(0, YEARS_SHOWN).join(', ') })
                  : say('never')}
              </p>
              <a href={href(`/knowledge/${claimKey(claimantId, claim.id)}`)} className="text-xs text-[var(--accent)] underline">{say('open')}</a>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
