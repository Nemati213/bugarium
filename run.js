// Один прогон мира. Печатает численность и сохраняет запись, которую можно открыть в браузере.
//   node run.js --ticks 3000 --seed 1 --replay 300 --species gatherer,predator --law sun=3
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { World } from './src/world.js';
import { Recorder } from './src/replay.js';
import { number, readOptions } from './src/options.js';
import { SPECIES } from './species/index.js';

const options = readOptions({
  seed: { type: 'string', default: '1' },
  replay: { type: 'string', default: '300' }, // сколько последних тиков записать, 0 — без записи
  out: { type: 'string', default: 'out/replay.html' },
});
const ticks = number(options.ticks ?? 3000, 'ticks');
const seed = number(options.seed, 'seed');
const window = Math.min(ticks, number(options.replay, 'replay'));

const world = new World({ seed, laws: options.laws, species: options.species.map((name) => SPECIES[name]) });
const recorder = new Recorder(world);
const names = world.species.map((s) => s.name);
console.log(['тик', ...names].map((s) => s.padStart(12)).join(''));

const report = Math.max(1, Math.floor(ticks / 15));
const sample = Math.max(1, Math.floor(ticks / 400));
const started = performance.now();
for (let tick = 0; tick <= ticks; tick++) {
  if (tick) world.step();
  if (tick % sample === 0 || tick === ticks) recorder.count();
  if (window && tick >= ticks - window) recorder.frame();
  if (tick % report === 0) console.log([tick, ...world.census()].map((s) => String(s).padStart(12)).join(''));
}
const spent = performance.now() - started;

console.log(`\n${(spent / Math.max(1, ticks)).toFixed(1)} мс на тик, отпечаток мира ${world.fingerprint()}`);
for (const { name, births, deaths, errors, lastError } of world.species) {
  console.log(`${name}: потомков ${births}, умерло от голода ${deaths.starved}, без энергии после нападения ${deaths.drained}, без тела ${deaths.torn}`);
  if (errors) console.log(`  ошибок программы ${errors}, последняя: ${lastError}`);
}

if (window) {
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, recorder.html());
  console.log(`\nЗапись последних ${window} тиков: ${options.out}`);
}
