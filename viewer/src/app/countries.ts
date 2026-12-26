/**
 * The countries of the game maps, in the order public/orogen/historia-ground.js numbers them from one, with the colours
 * of dev/game/climate.mjs. The engine knows thirteen biomes. These divide them by climate and ground, for the eye alone.
 */
export const COUNTRIES = [
  ['Temperate forest', 0x468c46], ['Boreal forest', 0x3c6e50], ['Temperate grassland', 0x96be64], ['Tundra', 0xc8d2dc],
  ['Conifer forest', 0x285a46], ['Desert', 0xd7be82], ['Shrubland', 0xb9a069], ['Savanna', 0xc3c86e],
  ['Mediterranean scrub', 0xa0a050], ['Redwood forest', 0x6e372d], ['Temperate rainforest', 0x1e785a],
  ['Salt flats', 0xf0ebdc], ['Monsoon forest', 0x3c963c], ['Cold steppe', 0xaaaf7d], ['Tropical rainforest', 0x146428],
  ['Marsh', 0x5a8278], ['Badlands', 0xbe643c], ['Alpine', 0x827d78], ['Glacier', 0xebf0fa], ['Polar desert', 0xafaaa0],
] as const;

export const countryPalette = COUNTRIES.map(([, colour]) => [colour >> 16, colour >> 8 & 255, colour & 255]);
