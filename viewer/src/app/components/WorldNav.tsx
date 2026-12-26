import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { useEffect, useRef, useState } from 'react';
import { href } from '../router';
import type { World } from '../store';
import { kindOf, WORLD_KIND_LABELS, type EntityKind } from '../types';
import {
  IconBolt,
  IconBook,
  IconChevronLeft,
  IconChevronRight,
  IconCity,
  IconClose,
  IconCrown,
  IconDrop,
  IconFaith,
  IconFlag,
  IconGem,
  IconGlobe,
  IconHex,
  IconIdea,
  IconKey,
  IconLandmark,
  IconMap,
  IconPeople,
  IconPerson,
  IconPlanet,
  IconRoute,
  IconFlame,
  IconPaper,
  IconRuin,
  IconLeaf,
  IconSignpost,
  IconStar,
  IconSwords,
  IconTimeline,
} from './icons';

const NAV_KEY = 'he.worldNav.collapsed';
const SIDEBAR_QUERY = '(min-width: 40rem)';

const KIND_NAV: Partial<Record<EntityKind, string>> = {
  civ: '/civ',
  set: '/set',
  rte: '/rte',
  dyn: '/dyn',
  fig: '/fig',
  rel: '/rel',
  hol: '/hol',
  lib: '/lib',
  art: '/art',
  war: '/war',
  bat: '/war',
  cul: '/cul',
  reg: '/reg',
};

const NAV_GROUPS = [
  {
    label: 'System',
    items: [
      { path: '/cosmology', label: 'Cosmology', Icon: IconStar },
      { path: '/formation', label: 'Formation', Icon: IconPlanet },
    ],
  },
  {
    label: 'Chronicle',
    items: [
      { path: '/', label: 'Overview', Icon: IconGlobe },
      { path: '/map', label: 'Map', Icon: IconMap },
      { path: '/timeline', label: 'Timeline', Icon: IconTimeline },
      { path: '/authored', label: 'Written history', Icon: IconBook },
    ],
  },
  {
    label: 'Peoples',
    items: [
      { path: '/civ', label: 'Civilizations', Icon: IconPeople },
      { path: '/dyn', label: 'Houses', Icon: IconCrown },
      { path: '/fig', label: 'Figures', Icon: IconPerson },
      { path: '/cul', label: 'Cultures', Icon: IconFlag },
    ],
  },
  {
    label: 'Places',
    items: [
      { path: '/set', label: 'Settlements', Icon: IconCity },
      { path: '/reg', label: 'Regions', Icon: IconHex },
      { path: '/rte', label: 'Trade', Icon: IconRoute },
      { path: '/hol', label: 'Holy sites', Icon: IconLandmark },
      { path: '/lib', label: 'Libraries', Icon: IconBook },
      { path: '/ruins', label: 'Ruins', Icon: IconRuin },
      { path: '/nature', label: 'Beasts and plants', Icon: IconLeaf },
      { path: '/travel', label: 'Travel', Icon: IconSignpost },
    ],
  },
  {
    label: 'Conflict',
    items: [
      { path: '/war', label: 'Wars', Icon: IconSwords },
      { path: '/plague', label: 'Plagues', Icon: IconDrop },
      { path: '/disaster', label: 'Disasters', Icon: IconBolt },
    ],
  },
  {
    label: 'Knowledge',
    items: [
      { path: '/knowledge', label: 'Claims', Icon: IconIdea },
      { path: '/papers', label: 'Papers', Icon: IconPaper },
    ],
  },
  {
    label: 'Faith',
    items: [
      { path: '/rel', label: 'Faiths', Icon: IconFaith },
      { path: '/art', label: 'Artifacts', Icon: IconGem },
      { path: '/legends', label: 'Legends', Icon: IconFlame },
      { path: '/customs', label: 'Customs', Icon: IconFlag },
      { path: '/secrets', label: 'Secrets', Icon: IconKey },
    ],
  },
];

function readCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(NAV_KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    /* ignore */
  }
  return window.matchMedia('(max-width: 1023px)').matches;
}

function navIsActive(itemPath: string, activePath: string): boolean {
  if (itemPath === '/') return activePath === '/';
  if (activePath === itemPath || activePath.startsWith(`${itemPath}/`)) return true;

  const id = activePath.replace(/^\//, '');
  if (!id.includes(':')) return false;
  return KIND_NAV[kindOf(id)] === itemPath;
}

/**
 * Index of a loaded world: Overview, Map, Timeline, and the entity lists.
 *
 * The desktop sidebar remembers its width. On narrow screens the same index
 * opens over the page so the reading column can use the entire viewport.
 */
export function WorldNav({ world, activePath }: { world: World; activePath: string }) {
  const { language, t } = useLanguage();
  const tr = (value: string) => worldNavText(language, value);
  const numberLocale = language === 'fr' ? 'fr-FR' : undefined;
  const [sidebar, setSidebar] = useState(() => window.matchMedia(SIDEBAR_QUERY).matches);
  const [desktopCollapsed, setDesktopCollapsed] = useState(readCollapsed);
  const collapsed = sidebar && desktopCollapsed;
  const drawer = useRef<HTMLDialogElement>(null);
  const indexLabel = tr('World index');
  const { meta } = world.export;
  const { designation, kind, name } = world.export.world;

  useEffect(() => {
    const media = window.matchMedia(SIDEBAR_QUERY);
    const compact = window.matchMedia('(max-width: 1023px)');
    const updateLayout = () => {
      if (media.matches) {
        drawer.current?.close();
        setDesktopCollapsed(readCollapsed());
      }
      setSidebar(media.matches);
    };
    media.addEventListener('change', updateLayout);
    compact.addEventListener('change', updateLayout);
    return () => {
      media.removeEventListener('change', updateLayout);
      compact.removeEventListener('change', updateLayout);
    };
  }, []);

  useEffect(() => {
    drawer.current?.close();
  }, [activePath]);

  const toggle = () => {
    if (!sidebar) {
      drawer.current?.close();
      return;
    }
    setDesktopCollapsed(!collapsed);
    try {
      localStorage.setItem(NAV_KEY, collapsed ? '0' : '1');
    } catch {
      /* ignore */
    }
  };

  const toggleLabel = sidebar ? tr(collapsed ? 'Expand index' : 'Collapse index') : t('nav.closeIndex');
  const contents = (
    <>
      <div
        className={`flex items-start gap-2 border-b border-[var(--rule)] ${
          collapsed ? 'justify-center px-1 py-3' : 'px-3 py-3'
        }`}
      >
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {name || designation || tr('Untitled world')}
            </p>
            {kind && (
              <p className="he-label mt-0.5">{tr(WORLD_KIND_LABELS[kind])}</p>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={toggle}
          title={toggleLabel}
          aria-label={toggleLabel}
          aria-expanded={sidebar ? !collapsed : undefined}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded text-[var(--ink-soft)] transition-colors hover:text-[var(--primary)] sm:size-7 sm:text-[var(--ink-faint)]"
        >
          {!sidebar ? <IconClose className="size-5" /> : collapsed ? <IconChevronRight /> : <IconChevronLeft />}
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2" aria-label={indexLabel}>
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className={collapsed ? 'px-1' : 'px-2'}>
            {!collapsed && <div className="he-label px-2 pt-3 pb-1">{tr(group.label)}</div>}
            <ul className="space-y-0.5">
              {group.items.filter((item) => (item.path !== '/authored' || world.export.authored)
                && (item.path !== '/ruins' || world.export.features?.ruins)
                && (item.path !== '/legends' || world.export.features?.legends)
                && (item.path !== '/nature' || world.export.features?.nature)
                && (item.path !== '/travel' || world.export.features?.travel)
                && (item.path !== '/customs' || world.export.features?.customs)
                && (item.path !== '/papers' || world.export.features?.papers)
                && (item.path !== '/secrets' || world.export.features?.secrets)).map((item) => {
                const active = navIsActive(item.path, activePath);
                return (
                  <li key={item.path}>
                    <a
                      href={href(item.path)}
                      onClick={sidebar ? undefined : () => drawer.current?.close()}
                      title={tr(item.label)}
                      aria-label={tr(item.label)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 items-center rounded-sm text-sm transition-colors sm:min-h-0 ${
                        collapsed ? 'justify-center px-0 py-2' : 'gap-2.5 px-2 py-1.5'
                      } ${
                        active
                          ? 'bg-[var(--accent-soft)] font-medium text-[var(--primary)]'
                          : 'text-[var(--ink-soft)] hover:bg-[var(--hover)] hover:text-[var(--primary)]'
                      }`}
                    >
                      <item.Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{tr(item.label)}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="he-data border-t border-[var(--rule)] px-3 py-2.5 text-[11px] text-[var(--ink-faint)]">
          {tr('seed')} {meta.seed}
          <br />
          {tr('years')} {meta.startYear}–{meta.endYear} · {meta.eventCount.toLocaleString(numberLocale)} {tr('events')}
          <br />
          {tr('schema')} v{world.export.schemaVersion} · {meta.engineVersion}
        </div>
      )}
    </>
  );

  if (sidebar) {
    return (
      <aside
        className="he-world-nav flex shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--surface-container-low)]"
        data-collapsed={collapsed ? 'true' : 'false'}
      >
        {contents}
      </aside>
    );
  }

  const current = NAV_GROUPS.flatMap(group => group.items).find(item => navIsActive(item.path, activePath));
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
        className="flex min-h-11 w-full shrink-0 items-center gap-2 border-b border-[var(--rule)] bg-[var(--surface-container-low)] px-4 text-[var(--primary)]"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="M3 5h18M3 12h18M3 19h18" />
        </svg>
        <span className="text-left text-sm font-medium">{indexLabel}</span>
        {current && <span className="ml-auto text-right text-sm text-[var(--ink-soft)]">{tr(current.label)}</span>}
      </button>
      <dialog
        ref={drawer}
        aria-label={indexLabel}
        onClick={event => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-0 h-dvh max-h-none w-80 max-w-[90vw] border-r border-[var(--rule)] bg-[var(--surface-container-low)] p-0 text-[var(--ink)] backdrop:bg-black/65"
      >
        <div className="flex h-full flex-col">{contents}</div>
      </dialog>
    </>
  );
}

/** Display labels only: route paths, React keys and world data remain unchanged. */
function worldNavText(language: string, value: string): string {
  return translateIn(language, 'worldNav', value);
}
