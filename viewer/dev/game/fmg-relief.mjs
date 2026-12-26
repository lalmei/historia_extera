// SPDX-License-Identifier: MIT
//
// The hills, pits, ranges and troughs of Azgaar's Fantasy Map Generator, ported from src/model/physical/heightmap-generator.ts
// at commit 3cd1a6b599a6b56d35299fe92d0fa68199b5f754 (https://github.com/Azgaar/Fantasy-Map-Generator).
// Changed: a lattice of six neighbours in place of its Voronoi cells, a seeded random in place of Math.random, heights
// with fractions that may go below zero, and tools that take a place, a size and a direction instead of ranges of the map.
// This file alone is under the licence below; the rest of the repository keeps its own.
//
// MIT License
//
// Copyright 2017-2024 Max Haniyeu (Azgaar), azgaar.fmg@yandex.com
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// You can produce, without restrictions, any derivative works from the original
// software and even reap commercial benefits from the sale of the secondary product.
// The derivates include created maps, map images, screenshots, videos, and other materials.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
// @ts-check

/** @param {number} seed */
export function randomOf(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cells in rows, every other row half a cell to the right, so that each has six neighbours.
 * @param {number} cols @param {number} rows @param {boolean} round whether the last column touches the first
 * @param {() => number} random
 */
export function reliefOf(cols, rows, round, random) {
  const heights = new Float32Array(cols * rows), change = new Float32Array(cols * rows), used = new Int32Array(cols * rows), near = new Int32Array(6);
  let stamp = 0;

  /** Fills `near` with the neighbours of a cell, -1 beyond the edge. @param {number} i */
  const look = (i) => {
    const x = i % cols, y = (i - x) / cols, odd = y & 1;
    const at = (/** @type {number} */ cx, /** @type {number} */ cy) => {
      if (cy < 0 || cy >= rows) return -1;
      if (cx < 0 || cx >= cols) { if (!round) return -1; cx = (cx + cols) % cols; }
      return cy * cols + cx;
    };
    near[0] = at(x - 1, y); near[1] = at(x + 1, y);
    near[2] = at(x - 1 + odd, y - 1); near[3] = at(x + odd, y - 1); near[4] = at(x - 1 + odd, y + 1); near[5] = at(x + odd, y + 1);
  };
  const cell = (/** @type {number} */ x, /** @type {number} */ y) => {
    const cx = Math.floor(x);
    return Math.min(rows - 1, Math.max(0, Math.floor(y))) * cols + (round ? ((cx % cols) + cols) % cols : Math.min(cols - 1, Math.max(0, cx)));
  };

  /** A hill, or a pit if `sign` is -1. The nearer `power` is to 1 the wider. @param {number} x @param {number} y @param {number} h @param {number} power @param {1 | -1} [sign] */
  function addHill(x, y, h, power, sign = 1) {
    const start = cell(x, y), queue = [start];
    used[start] = ++stamp; change[start] = h;
    for (const q of queue) {
      look(q);
      for (const c of near) {
        if (c < 0 || used[c] === stamp) continue;
        used[c] = stamp;
        change[c] = change[q] ** power * (random() * 0.2 + 0.9) - 0.5;
        // The half stands for the generator's rounding down to whole numbers. Without it chance could carry a hill on for ever.
        if (change[c] > 1) queue.push(c);
      }
    }
    for (const q of queue) heights[q] += sign * (change[q] - 1);
  }

  /** A range from one place to another, or a trough if `sign` is -1. @param {[number, number]} from @param {[number, number]} to @param {number} h @param {number} power @param {1 | -1} [sign] */
  function addRange(from, to, h, power, sign = 1) {
    const ridge = getRidge(cell(...from), to, sign === 1 ? 0.15 : 0.2);
    addProminences(ridge, spreadRidge(ridge, h, power, sign));
  }

  /** Cells from start to end, each the neighbour closest to the end, sometimes a random closer one. @param {number} start @param {[number, number]} end @param {number} randomness */
  function getRidge(start, [ex, ey], randomness) {
    const ridge = [start], end = cell(ex, ey);
    used[start] = ++stamp;
    for (let cur = start; cur !== end;) {
      let min = Infinity, next = -1;
      look(cur);
      for (const e of near) {
        if (e < 0 || used[e] === stamp) continue;
        const x = e % cols, y = (e - x) / cols;
        let dx = x + 0.5 * (y & 1) - ex;
        if (round) dx -= cols * Math.round(dx / cols);
        let diff = dx ** 2 + (0.866 * (y - ey)) ** 2;
        if (random() > 1 - randomness) diff /= 2;
        if (diff < min) { min = diff; next = e; }
      }
      if (next < 0 || ridge.length > cols + rows) break;
      cur = next;
      ridge.push(cur);
      used[cur] = stamp;
    }
    return ridge;
  }

  /** Raises or lowers the ridge and the rings of cells around it, fading out, and returns how many rings. @param {number[]} ridge @param {number} h @param {number} power @param {1 | -1} sign */
  function spreadRidge(ridge, h, power, sign) {
    let queue = ridge.slice(), rings = 0;
    while (queue.length) {
      const frontier = queue;
      queue = [];
      rings++;
      for (const i of frontier) heights[i] += sign * h * (random() * 0.3 + 0.85);
      h = h ** power - 1;
      if (h < 2) break;
      for (const f of frontier) {
        look(f);
        for (const i of near) if (i >= 0 && used[i] !== stamp) { queue.push(i); used[i] = stamp; }
      }
    }
    return rings;
  }

  /** Every sixth cell of a ridge sends a spur downhill. @param {number[]} ridge @param {number} length */
  function addProminences(ridge, length) {
    for (let d = 0; d < ridge.length; d += 6) {
      let cur = ridge[d];
      for (let step = 0; step < length; step++) {
        look(cur);
        let min = -1;
        for (const c of near) if (c >= 0 && (min < 0 || heights[c] < heights[min])) min = c;
        heights[min] = (heights[cur] * 2 + heights[min]) / 3;
        cur = min;
      }
    }
  }

  /** Each cell takes the mean of itself and its neighbours. */
  function smooth() {
    change.set(heights);
    for (let i = 0; i < heights.length; i++) {
      look(i);
      let sum = change[i], n = 1;
      for (const c of near) if (c >= 0) { sum += change[c]; n++; }
      heights[i] = sum / n;
    }
  }
  return { heights, addHill, addRange, smooth };
}
