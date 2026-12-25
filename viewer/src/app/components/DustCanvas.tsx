import { useEffect, useRef, type RefObject } from 'react';
import { PLATE_START } from '../evolution/planet';
import type { DustSystem } from './dustScene';
import type { DustFrame, DustMessage } from './dustWorker';

/** Finer than this only costs time: every grain is a blur. */
const MAX_DENSITY = 1.5;

/** The dust behind the words, settling where `slot` is. */
export function DustCanvas({ seed, system, stage, slot, onFail }: {
  /** Which plates its land comes from. */
  seed: number;
  system: DustSystem;
  /** Which of its own stages is being told. */
  stage: number;
  slot: RefObject<HTMLElement | null>;
  onFail: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | undefined>(undefined);

  useEffect(() => {
    const box = host.current!;
    // A canvas can be handed over once, so each worker gets a new one.
    const canvas = document.createElement('canvas');
    if (typeof Worker === 'undefined' || !canvas.transferControlToOffscreen) return onFail();
    box.append(canvas);
    const measure = (): DustFrame => {
      const density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
      const all = box.getBoundingClientRect(), place = slot.current!.getBoundingClientRect();
      return {
        width: Math.max(1, Math.round(all.width * density)),
        height: Math.max(1, Math.round(all.height * density)),
        x: (place.x + place.width / 2 - all.x) * density,
        y: (place.y + place.height / 2 - all.y) * density,
        // The size of the pictures that follow it.
        radius: place.width * (24 / 64) * density,
        scale: Math.min(all.width * 0.48, all.height * 0.75) * density,
      };
    };
    const drawing = new Worker(new URL('./dustWorker.ts', import.meta.url), { type: 'module' });
    const send = (message: DustMessage, transfer: Transferable[] = []) => drawing.postMessage(message, transfer);
    worker.current = drawing;
    drawing.onerror = onFail;
    drawing.onmessage = ({ data }) => {
      if (data === 'failed') onFail();
      else box.dataset.drawn = '';
    };
    const offscreen = canvas.transferControlToOffscreen();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    send({ type: 'start', canvas: offscreen, system, frame: measure(), still }, [offscreen]);
    const laying = new Worker(import.meta.env.BASE_URL + 'orogen/historia-start.js', { type: 'module' });
    laying.onerror = onFail;
    laying.onmessage = ({ data }) => {
      send({ type: 'land', land: data }, [data.level.buffer]);
      laying.terminate();
    };
    laying.postMessage({ seed, ...PLATE_START });
    const resized = new ResizeObserver(() => send({ type: 'frame', frame: measure() }));
    resized.observe(box);
    return () => {
      resized.disconnect();
      drawing.terminate();
      laying.terminate();
      canvas.remove();
    };
  }, []);
  useEffect(() => {
    worker.current?.postMessage({ type: 'stage', stage } satisfies DustMessage);
  }, [stage]);

  return <div ref={host} className="he-dust" aria-hidden="true" />;
}
