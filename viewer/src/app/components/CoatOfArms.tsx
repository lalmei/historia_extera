import { useId } from 'react';
import { armsOf } from '../heraldry/arms.ts';
import { blazon } from '../heraldry/blazon.ts';
import { drawArms } from '../heraldry/draw.ts';
import { withArticle } from '../i18n/french.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import { kindOf, type EntityId } from '../types';

/**
 * The arms of a realm, a house or a settlement, and nothing for anything else.
 *
 * Beside a name the shield is decoration, since the name is what a reader needs to hear. Where it
 * stands for more than that, `titled` gives it words of its own.
 */
export function CoatOfArms({
  world,
  id,
  size = 20,
  titled = false,
}: {
  world: World;
  id: EntityId | undefined;
  size?: number;
  titled?: boolean;
}) {
  const { language } = useLanguage();
  const unique = useId().replace(/[^\w-]/g, '');
  const arms = armsOf(world, id);
  if (!arms || !id) return null;

  const name = world.nameOf(id);
  const title = titled
    ? translateIn(language, 'heraldry', kindOf(id) === 'dyn' ? 'houseArms' : 'armsOf', {
        name, de: withArticle('de', name),
      })
    : undefined;
  return drawArms(arms, `arms${unique}`, { size, title });
}

/** The arms beside a page's title, with the words that describe them and who drew them. */
export function PageArms({ world, id }: { world: World; id: EntityId }) {
  const { language } = useLanguage();
  const arms = armsOf(world, id);
  if (!arms) return null;

  return (
    <figure className="flex w-full items-center gap-4 sm:w-72">
      <CoatOfArms world={world} id={id} size={88} titled />
      <figcaption className="min-w-0">
        <p className="text-sm text-[var(--ink-soft)]">{blazon(arms, language)}</p>
        <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'heraldry', 'derived')}</p>
      </figcaption>
    </figure>
  );
}

/** A name in a list, with its shield before it. */
export function WithArms({ world, id, children }: { world: World; id: EntityId; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <CoatOfArms world={world} id={id} />
      {children}
    </span>
  );
}
