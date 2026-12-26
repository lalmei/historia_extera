import { startTransition, useLayoutEffect, useRef, useState } from 'react';
import { stirred } from '../calm.ts';
import { affineBetween, restAfter, STILL } from '../follow.ts';
import type { Point } from '../mapView';

interface Seen { width: number; height: number; project(point: Point): Point | null }
interface Sent<C> { camera: C; anchors: { ground: Point; screen: Point }[] }

/** Where the ground is looked up, in shares of the width and height. */
const GRID = [0.2, 0.5, 0.8];

/**
 * The camera the marks over a globe are drawn for. Drawing hundreds of them takes longer than turning the globe, so
 * while it turns they are drawn as often as the computer can bear, and in between their sheet is moved as one.
 */
export function useFollowedCamera<C extends Seen>(point: ((x: number, y: number) => Point | null) | undefined) {
  const [camera, setCamera] = useState<C>();
  const sheet = useRef<HTMLDivElement>(null);
  const state = useRef<{ latest?: C; sent?: Sent<C>; drawn?: Sent<C>; began: number; frames: number; again: number }>(
    { began: 0, frames: -1, again: 0 });

  const place = () => {
    const { latest, drawn } = state.current;
    if (!sheet.current) return;
    let matrix = STILL;
    if (latest && drawn && latest !== drawn.camera) {
      const from: Point[] = [], to: Point[] = [];
      for (const { ground, screen } of drawn.anchors) {
        const now = latest.project(ground);
        if (now) { from.push(screen); to.push(now); }
      }
      matrix = affineBetween(from, to) ?? STILL;
    }
    sheet.current.style.transform = matrix === STILL ? '' : `matrix(${matrix.map((n) => n.toFixed(5)).join()})`;
  };

  useLayoutEffect(() => {
    const now = state.current;
    if (now.sent?.camera !== camera) return;
    now.drawn = now.sent;
    now.sent = undefined;
    now.began = performance.now();
    now.frames = 0;
    place();
  }, [camera]);

  /** Once a frame: the camera when it has changed, or null. */
  const follow = (next: C | null) => {
    const now = state.current, time = performance.now();
    // Two frames on, the browser has painted what was drawn.
    if (now.frames >= 0 && ++now.frames === 2) {
      now.frames = -1;
      now.again = time + restAfter(time - now.began - 34);
    }
    if (next) { now.latest = next; stirred(); }
    const { latest } = now;
    if (!latest || !point || now.sent) return place();
    if (latest !== now.drawn?.camera && (!next || (time >= now.again && now.frames < 0))) {
      const anchors = GRID.flatMap((v) => GRID.flatMap((u) => {
        const screen = { x: u * latest.width, y: v * latest.height }, ground = point(screen.x, screen.y);
        const seen = ground && latest.project(ground);
        return ground && seen ? [{ ground, screen: seen }] : [];
      }));
      now.sent = { camera: latest, anchors };
      startTransition(() => setCamera(latest));
    }
    place();
  };
  return { camera, sheet, follow };
}
