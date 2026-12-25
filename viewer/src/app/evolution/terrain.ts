/** What drives the clouds over the globe, and one still picture of them for the flat map. */
export interface CloudCover {
  fields: object;
  storms: object;
  picture(): HTMLCanvasElement;
}

export interface SpaceView {
  w: number;
  h: number;
  /** RGBA. */
  pixels: Uint8ClampedArray;
  /** The sea's average temperature on a coarse grid, where `mask` is one. */
  sea?: { w: number; h: number; temperatureC: ArrayLike<number>; mask: ArrayLike<number> };
  clouds?: CloudCover;
}

/** Final Orogen surface. Rows run north to south, starting at the antimeridian. */
export interface PlanetTerrain {
  width: number;
  height: number;
  heightM: Int16Array;
  temperatureC: Float32Array;
  rainfallMm: Float32Array;
  /** Native relief and water masks for transit through unsettled areas. */
  travel?: {
    width: number;
    height: number;
    heightM: Int16Array;
    ocean: Uint8Array;
    water: Uint8Array;
  };
  /** Best unassisted harvests per year, absent on old packed crop layers. */
  rainfed?: Float32Array;
  /** Rivers running downstream: [u, v, m³/s, …] each, from the north-west corner. Absent on older planets. */
  rivers?: number[][];
  /** Binary masks (0 or 1). */
  lake: Uint8Array;
  ocean: Uint8Array;
  /** The planet as from space, drawn when first asked for. */
  space?(): Promise<SpaceView>;
  /** Orogen gathering potential in people/km². Absent on older detailed moments. */
  food?: { wild: Float32Array; game?: Float32Array; fish: Float32Array };
}
