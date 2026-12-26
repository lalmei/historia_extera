import type { MonumentKind, WayOfLife } from '../types.ts';
import { cone, gable, parse, shaded, Shape, type Solid, type Vec2 } from './solid.ts';
import { randomFrom } from './watabou/random.ts';

/** What stands in a camp, in kilometres, like towns larger than life. */
export interface Camp {
  solid: Solid;
  /** Which of `places` each vertex belongs to. */
  item: Uint8Array;
  /** The middle of each tent, hut or stone, to the east and to the north. */
  places: [number, number][];
  fires: number;
}

export interface CampPlan {
  life: WayOfLife;
  people: number;
  seed: number;
  /** Groups that came to a meeting. None for a camp of one group. */
  guests?: number;
  monument?: MonumentKind;
}

const hides = ['#b08a60', '#9c764f', '#c2a078', '#8b6a4a'].map(parse);
const straw = ['#b79a5b', '#a58849', '#c4aa6c'].map(parse);
const wattle = ['#a9835b', '#957150', '#b8946b'].map(parse);
const grain = ['#c9ac4e', '#9ba34a', '#7f9443', '#b59446'].map(parse);
const beasts = ['#6b4a34', '#e6ded0', '#463428', '#a07c58'].map(parse);
const rock = parse('#94908a');
const turf = parse('#748a4c');
const dark = parse('#2b221c');
const ember = parse('#ffa040');
/** Things stand in the ground a little, which is never quite flat. */
const FOOT = -0.12;

export function campOf({ life, people, seed, guests = 0, monument }: CampPlan): Camp {
  const random = randomFrom(seed).float;
  const shape = new Shape(3000);
  const places: Camp['places'] = [];
  const ends: number[] = [];
  let fires = 0;
  const put = (x: number, y: number, build: (x: number, y: number) => void) => {
    places.push([x, y]);
    build(x, y);
    ends.push(shape.vertices);
  };
  const some = <T,>(of: readonly T[]): T => of[Math.floor(random() * of.length)];
  const ring = (x: number, y: number, r: number, sides: number, turn = 0): Vec2[] =>
    Array.from({ length: sides }, (_, i) => [x + r * Math.cos(turn + (i / sides) * 2 * Math.PI), y + r * Math.sin(turn + (i / sides) * 2 * Math.PI)]);
  const around = (n: number, near: number, far: number, build: (x: number, y: number, turn: number) => void) => {
    const first = random() * 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const turn = first + ((i + 0.5 * random()) / n) * 2 * Math.PI, r = near + (far - near) * Math.sqrt(random());
      put(r * Math.cos(turn), r * Math.sin(turn), (x, y) => build(x, y, turn));
    }
  };

  const tent = (x: number, y: number, turn: number) => {
    const hide = shaded(some(hides), 0.9 + 0.2 * random()), r = 0.27 + 0.06 * random();
    cone(shape, x, y, FOOT, r, 0.74 - FOOT, hide, 8);
    // The way in looks at the fire.
    const [dx, dy] = [-Math.cos(turn), -Math.sin(turn)];
    const foot = (side: number, out: number, z: number) => [x + dx * out - dy * side, y + dy * out + dx * side, z] as const;
    shape.face([foot(-0.07, r * 0.85, 0), foot(0.07, r * 0.85, 0), foot(0, r * 0.52, 0.32)], [dx, dy, 0.3], dark);
  };
  const hut = (x: number, y: number) => {
    const wide = ring(x, y, 0.27, 8);
    shape.sides(wide, FOOT, 0.24, some(wattle));
    shape.peak(ring(x, y, 0.37, 8), 0.2, 0.62, some(straw));
  };
  const longhouse = (x: number, y: number, turn: number) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)], [long, wide] = [0.4 + 0.15 * random(), 0.2];
    // Plans run south, and so do the corners a gable takes.
    const corner = (a: number, b: number) => ({ x: x + a * c - b * s, y: -(y + a * s + b * c) });
    const wall = some(wattle);
    const plot = [corner(-long, -wide), corner(long, -wide), corner(long, wide), corner(-long, wide)];
    shape.sides(plot.map((v): Vec2 => [v.x, -v.y]), FOOT, 0.26, wall);
    gable(shape, plot, [corner(-long, 0), corner(long, 0)], 0.26, 0.8, wall, some(straw), 0.05);
  };
  const beast = (x: number, y: number) => {
    const colour = some(beasts), turn = random() * 7;
    shape.ball(x, y, 0.1, 0.085, 0.07, colour);
    shape.ball(x + 0.1 * Math.cos(turn), y + 0.1 * Math.sin(turn), 0.14, 0.04, 0.04, shaded(colour, 0.85));
  };
  const strip = (x: number, y: number, turn: number) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const plot = [[-0.42, -0.15], [0.42, -0.15], [0.42, 0.15], [-0.42, 0.15]].map(([a, b]): Vec2 => [x + a * c - b * s, y + a * s + b * c]);
    shape.block(plot, FOOT, 0.045, shaded(some(grain), 0.9 + 0.15 * random()));
  };
  const fire = (x: number, y: number, size = 1) => {
    fires++;
    shape.block(ring(x, y, 0.13 * size, 6), FOOT, 0.03, shaded(rock, 0.6));
    shape.kind = 255;
    cone(shape, x, y, 0.03, 0.085 * size, 0.24 * size, ember, 5);
    shape.kind = 0;
  };
  const stone = (x: number, y: number, turn: number, high: number) => {
    const grey = shaded(rock, 0.8 + 0.3 * random());
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const plot = [[-0.06, -0.13], [0.06, -0.13], [0.06, 0.13], [-0.06, 0.13]].map(([a, b]): Vec2 => [x + a * c - b * s, y + a * s + b * c]);
    shape.sides(plot, FOOT, high * 0.85, grey);
    shape.peak(plot, high * 0.85, high, grey);
  };

  const inner = monument ? 1.7 : 0.7;
  if (monument === 'StandingStones') {
    for (let i = 0; i < 12; i++) {
      const turn = (i / 12) * 2 * Math.PI, high = 0.5 + 0.35 * random();
      put(1.25 * Math.cos(turn), 1.25 * Math.sin(turn), (x, y) => stone(x, y, turn, high));
    }
    put(0.35, 0, (x, y) => stone(x, y, 0.6, 0.95));
  } else if (monument === 'Mound') {
    put(0, 0, (x, y) => {
      shape.ball(x, y, 0, 1.05, 0.62, turf);
      stone(x - 0.12, y - 1.05, 1.57, 0.42);
      stone(x + 0.22, y - 1.05, 1.57, 0.42);
    });
  } else if (monument === 'PaintedCave') {
    put(0, 0, (x, y) => {
      shape.ball(x, y + 0.2, 0, 0.95, 0.8, shaded(rock, 0.86));
      shape.ball(x - 0.7, y + 0.35, 0, 0.6, 0.5, shaded(rock, 0.78));
      shape.ball(x + 0.05, y - 0.62, 0, 0.26, 0.4, dark);
    });
  } else if (monument === 'CarvedRock') {
    put(0, 0, (x, y) => {
      const wide = ring(x, y, 0.5, 5, 0.4);
      shape.sides(wide, FOOT, 1, rock);
      shape.peak(wide, 1, 1.25, shaded(rock, 1.08));
    });
    around(4, 0.7, 1, (x, y, turn) => stone(x, y, turn, 0.3));
  }

  if (guests) {
    put(monument ? 0.55 : 0, monument ? -0.4 : 0, (x, y) => fire(x, y, 2));
    around(Math.min(26, 6 + 3 * guests), inner + 0.3, inner + 1.9, tent);
    around(4, inner + 0.2, inner + 1.4, (x, y) => fire(x, y));
  } else if (people) {
    put(0, 0, (x, y) => fire(x, y));
    const roofs = Math.min(9, 2 + Math.round(people / 7));
    if (life === 'Gathering') around(roofs, 0.55, 1.05, tent);
    else if (life === 'Herding') {
      around(roofs - 1, 0.6, 1.1, (x, y, turn) => (random() < 0.4 ? hut(x, y) : tent(x, y, turn)));
      around(16, 1.4, 2.5, beast);
    } else {
      around(roofs, 0.7, 1.3, (x, y, turn) => (random() < 0.7 ? longhouse(x, y, turn + 1.57) : hut(x, y)));
      around(13, 1.7, 2.7, strip);
      around(4, 1.4, 1.7, beast);
    }
  }

  const solid = shape.done();
  const item = new Uint8Array(shape.vertices);
  ends.forEach((end, i) => item.fill(i, i ? ends[i - 1] : 0, end));
  return { solid, item, places, fires };
}
