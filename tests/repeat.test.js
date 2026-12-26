import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { SPECIES } from '../species/index.js';

const all = Object.values(SPECIES);

test('один сид повторяет мир, другой сид даёт другой мир', () => {
  const run = (seed) => {
    const world = new World({ seed, species: all });
    for (let i = 0; i < 200; i++) world.step();
    return world.fingerprint();
  };
  assert.equal(run(1), run(1));
  assert.notEqual(run(1), run(2));
});
