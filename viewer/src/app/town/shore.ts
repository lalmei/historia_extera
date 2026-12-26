import type { DecodedRaster } from '../store.ts';
import type { ExportWorld } from '../types.ts';

/** How much of the map's width the country around a town is judged by, about what its plan covers on the map. */
const AROUND = 0.024;
const TURNS = 72;

/**
 * Which way the sea lies from a town, as the map shows it.
 *
 * A plan has one straight shore, so this looks for the straight line that best parts sea from land around the town.
 * The nearest wet cell alone would not do: it can only be in one of a few directions, and a cape or an islet
 * turned whole towns the wrong way.
 */
export function seaward(town: { x: number; z: number }, world: ExportWorld, raster: DecodedRaster): number | undefined {
  const { resolution } = raster;
  const col = ((town.x - world.minX) / world.width) * resolution;
  const row = ((town.z - world.minZ) / world.height) * resolution;
  const cells = (reach: number) => {
    const found: { x: number; y: number; away: number; wet: boolean }[] = [];
    for (let r = Math.floor(row - reach); r <= row + reach; r++) {
      if (r < 0 || r >= resolution) continue;
      for (let c = Math.floor(col - reach); c <= col + reach; c++) {
        if (!world.eastWestPeriodic && (c < 0 || c >= resolution)) continue;
        const [x, y] = [c + 0.5 - col, r + 0.5 - row];
        const away = Math.hypot(x, y);
        if (away > reach) continue;
        found.push({ x, y, away, wet: raster.biomeAt(r * resolution + ((c + resolution) % resolution)) === 'Ocean' });
      }
    }
    return found;
  };

  const usual = Math.max(3, resolution * AROUND);
  const nearest = Math.min(...cells(Math.max(14, usual)).filter(({ wet }) => wet).map(({ away }) => away));
  if (nearest === Infinity) return undefined;

  const reach = Math.max(usual, nearest + 2);
  const around = cells(reach).map((cell) => ({ ...cell, weight: 1 / (1 + (cell.away / (reach / 2)) ** 2) }));
  const fits = Array.from({ length: TURNS }, (_, i) => {
    const angle = (i * 2 * Math.PI) / TURNS;
    return { angle, fit: bestShore(around, Math.cos(angle), Math.sin(angle)) };
  });
  const best = Math.max(...fits.map(({ fit }) => fit));
  const top = fits.find(({ fit }) => fit === best)!;

  // Several lines are often as good as one another. The middle one is the shore an eye would draw.
  const close = fits.filter(({ angle, fit }) => fit >= best * 0.99 && Math.cos(angle - top.angle) > 0.7);
  return Math.atan2(close.reduce((sum, { angle }) => sum + Math.sin(angle), 0), close.reduce((sum, { angle }) => sum + Math.cos(angle), 0));
}

/** How much of the country lies on its right side of the best shore across one direction. The town itself stays dry. */
function bestShore(around: readonly { x: number; y: number; weight: number; wet: boolean }[], east: number, south: number): number {
  const ahead = around.map(({ x, y, weight, wet }) => ({ far: x * east + y * south, weight, wet })).sort((a, b) => b.far - a.far);
  let fit = ahead.reduce((sum, { wet, weight }) => sum + (wet ? 0 : weight), 0);
  let best = 0;
  for (const { far, weight, wet } of ahead) {
    if (far <= 0) break;
    fit += wet ? weight : -weight;
    best = Math.max(best, fit);
  }
  return best;
}
