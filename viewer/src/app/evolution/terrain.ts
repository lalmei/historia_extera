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
  /** Orogen gathering potential in people/km². Absent on older detailed moments. */
  food?: { wild: Float32Array; game?: Float32Array; fish: Float32Array };
}
