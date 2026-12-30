import { useEffect, useRef, type RefObject } from 'react';
import type { SceneFrame } from './sceneWorker';

/** Finer than this only costs time: every grain is a blur. */
const MAX_DENSITY = 1.5;

export type Send = (message: object, transfer?: Transferable[]) => void;

export interface Placed {
  /** Which of its own stages is being told. */
  stage: number;
  /** Where the scene settles. */
  slot: RefObject<HTMLElement | null>;
  onFail: () => void;
}

/** A canvas drawn by a worker behind the words. */
export function SceneCanvas({ open, start, news, onStart, stage, slot, onFail }: Placed & {
  open: () => Worker;
  /** Sent with the canvas. */
  start?: object;
  /** Sent whenever it changes. */
  news?: object;
  onStart?: (send: Send) => () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | undefined>(undefined);
  const frame = useRef<SceneFrame | undefined>(undefined);
  const measure = (): SceneFrame | undefined => {
    // Both are gone when the page is on its way out.
    if (!host.current || !slot.current) return frame.current;
    const density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
    const all = host.current.getBoundingClientRect(), place = slot.current.getBoundingClientRect();
    return frame.current = {
      width: Math.max(1, Math.round(all.width * density)),
      height: Math.max(1, Math.round(all.height * density)),
      x: (place.x + place.width / 2 - all.x) * density,
      y: (place.y + place.height / 2 - all.y) * density,
      // The size of the pictures that follow it.
      radius: place.width * (24 / 64) * density,
      scale: Math.min(all.width * 0.48, all.height * 0.75) * density,
    };
  };

  useEffect(() => {
    const box = host.current!;
    // A canvas can be handed over once, so each worker gets a new one.
    const canvas = document.createElement('canvas');
    if (typeof Worker === 'undefined' || !canvas.transferControlToOffscreen) return onFail();
    box.append(canvas);
    const drawing = open();
    const send: Send = (message, transfer = []) => drawing.postMessage(message, transfer);
    worker.current = drawing;
    drawing.onerror = onFail;
    drawing.onmessage = ({ data }) => {
      if (data === 'failed') onFail();
      else box.dataset.drawn = '';
    };
    const offscreen = canvas.transferControlToOffscreen();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    send({ type: 'start', canvas: offscreen, frame: measure(), still, ...start }, [offscreen]);
    const stop = onStart?.(send);
    const resized = new ResizeObserver(() => send({ type: 'frame', frame: measure() }));
    resized.observe(box);
    return () => {
      resized.disconnect();
      drawing.terminate();
      worker.current = undefined;
      stop?.();
      canvas.remove();
    };
  }, []);
  useEffect(() => { if (news) worker.current?.postMessage(news); }, [news]);
  useEffect(() => {
    // Longer words can move the slot without resizing anything.
    worker.current?.postMessage({ type: 'frame', frame: measure() });
    worker.current?.postMessage({ type: 'stage', stage });
  }, [stage]);

  return <div ref={host} className="he-dust" aria-hidden="true" />;
}
