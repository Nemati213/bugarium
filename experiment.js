// Уживаются ли виды: один и тот же мир на разных сидах, параллельно.
//   node experiment.js --ticks 20000 --seeds 6 --law sun=3
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { World } from './src/world.js';
import { number, readOptions } from './src/options.js';
import { SPECIES } from './species/index.js';

const SAMPLES = 10;

if (isMainThread) await main();
else parentPort.postMessage(simulate(workerData));

function simulate({ seed, ticks, species, laws }) {
  const world = new World({ seed, laws, species: species.map((name) => SPECIES[name]) });
  const samples = [];
  const extinct = species.map(() => null);
  for (let tick = 1; tick <= ticks; tick++) {
    world.step();
    const counts = world.census();
    counts.forEach((count, i) => { if (!count) extinct[i] ??= tick; });
    if (tick % Math.ceil(ticks / SAMPLES) === 0 || tick === ticks) samples.push(counts);
  }
  return { seed, samples, extinct, stats: world.species };
}

async function main() {
  const options = readOptions({ seeds: { type: 'string', default: '6' } });
  const ticks = number(options.ticks ?? 5000, 'ticks');
  const seeds = number(options.seeds, 'seeds');
  const names = options.species.map((name) => SPECIES[name].name);
  console.log(`${names.join(' / ')} — ${ticks} тиков, сидов ${seeds}`, options.laws);

  const queue = Array.from({ length: seeds }, (_, i) => i + 1);
  const results = [];
  const work = async () => {
    for (let seed; (seed = queue.shift()); ) {
      const result = await new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { seed, ticks, species: options.species, laws: options.laws } });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
      results.push(result);
      const fate = result.extinct.map((tick, i) => tick && `${names[i]} вымер на ${tick}`).filter(Boolean).join(', ');
      console.log(`сид ${String(seed).padStart(2)}  ${result.samples.map((c) => c.join('/')).join('  ')}  ${fate || 'живы все'}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(seeds, Math.max(1, availableParallelism() >> 1)) }, work));

  names.forEach((name, i) => {
    const alive = results.filter((r) => !r.extinct[i]).length;
    const errors = results.reduce((sum, r) => sum + r.stats[i].errors, 0);
    console.log(`${name}: дожил в ${alive} из ${seeds}${errors ? `, ошибок программы ${errors}` : ''}`);
  });
}
