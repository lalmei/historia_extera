import { useCallback, useEffect, useRef, useState } from 'react';
import { inspectFolder, settleChoice, tidy, type Findings, type OwnChoice } from '../../newWorld/ownData.ts';

/** The reader's folder: what was found in it, and which of it is used. */
export function useOwnData(choice: OwnChoice, onChoice: (choice: OwnChoice) => void) {
  const [found, setFound] = useState<Findings>();
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string>();
  // Only the last folder asked for may answer.
  const asked = useRef(0);
  const latest = useRef({ choice, onChoice });
  latest.current = { choice, onChoice };

  /** @param known Whether this folder was used before, so that what it no longer has is dropped and nothing is added. */
  const look = useCallback(async (folder: string, known = false) => {
    const turn = ++asked.current;
    setLooking(true);
    setError(undefined);
    try {
      const seen = await inspectFolder(folder);
      if (turn !== asked.current) return;
      setFound(seen);
      latest.current.onChoice(settleChoice(latest.current.choice, seen, known));
    } catch (cause) {
      if (turn !== asked.current) return;
      setFound(undefined);
      setError(cause instanceof Error ? cause.message : String(cause));
      // The folder is kept: it may be on a drive that is not plugged in today.
      latest.current.onChoice({ ...latest.current.choice, folder, peoples: undefined, terrain: undefined, planet: undefined });
    } finally {
      if (turn === asked.current) setLooking(false);
    }
  }, []);

  const forget = useCallback(() => {
    asked.current++;
    setFound(undefined);
    setLooking(false);
    setError(undefined);
  }, []);

  useEffect(() => () => { asked.current++; }, []);

  return {
    found, looking, error, look, forget,
    pack: found?.packs.find((one) => one.path === choice.peoples),
    terrain: found?.terrains.find((one) => one.path === choice.terrain),
    change: (next: OwnChoice) => onChoice(tidy(next, found)),
  };
}

export type OwnDataState = ReturnType<typeof useOwnData>;
