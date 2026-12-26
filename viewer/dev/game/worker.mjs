// Draws the tiles it is given, straight into the picture on disk.
// @ts-check
import { openSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { frameOf } from './frame.mjs';
import { groundOf } from './ground.mjs';
import { writeBox } from './tiff.mjs';

const { path, data, size, part, coast, top, field, sand } = workerData;
const file = openSync(path, 'r+'), frame = frameOf(part, size);

parentPort?.on('message', (job) => {
  try {
    writeBox(file, data, frame.width, job.box, groundOf({ ...job, coast, top, field, sand }, frame));
    parentPort?.postMessage({});
  } catch (error) {
    parentPort?.postMessage({ error: error instanceof Error ? error.stack : String(error) });
  }
});
