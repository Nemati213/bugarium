// Общие параметры командной строки для run.js и experiment.js.
import { parseArgs } from 'node:util';
import { LAWS } from './laws.js';
import { SPECIES } from '../species/index.js';

export function readOptions(extra) {
  const { values } = parseArgs({
    options: {
      ticks: { type: 'string' },
      species: { type: 'string', default: Object.keys(SPECIES).join(',') },
      law: { type: 'string', multiple: true, default: [] }, // --law sun=3
      ...extra,
    },
  });

  const species = values.species.split(',');
  for (const name of species) {
    if (!Object.hasOwn(SPECIES, name)) throw new Error(`Нет вида «${name}». Есть: ${Object.keys(SPECIES).join(', ')}`);
  }

  const laws = {};
  for (const pair of values.law) {
    const [name, value] = pair.split('=');
    if (!Object.hasOwn(LAWS, name)) throw new Error(`Нет закона «${name}». Есть: ${Object.keys(LAWS).join(', ')}`);
    laws[name] = number(value, name);
  }
  return { ...values, species, laws };
}

export function number(value, name) {
  const result = Number(value);
  if (value === undefined || value === '' || !Number.isFinite(result) || result < 0) throw new Error(`${name}: нужно неотрицательное число, а не «${value}»`);
  return result;
}
