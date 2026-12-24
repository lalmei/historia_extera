/** Final Orogen surface. Rows run north to south, starting at the antimeridian. */
export interface PlanetTerrain {
  width: number;
  height: number;
  heightM: Int16Array;
  temperatureC: Float32Array;
  rainfallMm: Float32Array;
  /** Binary masks (0 or 1). */
  lake: Uint8Array;
  ocean: Uint8Array;
}
