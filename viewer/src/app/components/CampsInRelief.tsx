import { useEffect } from 'react';
import { campOf, type Camp, type CampPlan } from '../town/camp.ts';
import type { ReliefView } from './TownsInRelief';

export interface StandingCamp { id: string; x: number; y: number; made: Camp }
export interface CampOnMap { id: string; x: number; y: number; plan: CampPlan }

/** Seen across, a camp and its beasts and fields, in kilometres. */
const WIDTH = 5.4;
const FROM = 14;
const MOST = 48;
/** Camps are alike enough to share a few shapes, which are built once. */
const VARIETIES = 8;
const built = new Map<string, Camp>();

function shapeOf({ life, people, seed, guests = 0, monument }: CampPlan): Camp {
  const plan = { life, people: guests ? 0 : Math.ceil(people / 8) * 8, seed: seed % VARIETIES, guests: Math.min(8, Math.ceil(guests / 2) * 2), monument };
  const name = JSON.stringify(plan);
  let made = built.get(name);
  if (!made) built.set(name, made = campOf({ ...plan, seed: plan.seed * 7919 + 13 }));
  return made;
}

/** The camps near enough to be seen as camps, nearest first. */
export function chooseCamps(camps: readonly CampOnMap[], view: ReliefView): { camp: CampOnMap; units: number }[] {
  return camps.flatMap((camp) => {
    const seen = view.across(camp, WIDTH);
    return seen && seen.pixels >= FROM ? [{ camp, ...seen }] : [];
  }).sort((a, b) => b.pixels - a.pixels).slice(0, view.few ? 18 : MOST);
}

export default function CampsInRelief({ camps, view, onShown }: {
  camps: readonly CampOnMap[];
  view: ReliefView;
  onShown: (shown: ReadonlySet<string>) => void;
}) {
  const list = chooseCamps(camps, view).map(({ camp: { id, x, y, plan } }) => ({ id, x, y, made: shapeOf(plan) }));
  const key = list.map(({ id, x, y }) => `${id}:${x}:${y}`).sort().join();
  useEffect(() => {
    view.camp(list);
    onShown(new Set(list.map(({ id }) => id)));
  }, [key]);
  useEffect(() => () => { view.camp([]); onShown(new Set()); }, [onShown]);
  return null;
}
