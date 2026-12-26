import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { SPECIES } from '../species/index.js';

const all = Object.values(SPECIES);

test('порядок опроса программ не влияет на итог', () => {
  const straight = new World({ seed: 3, species: all });
  const reversed = new World({ seed: 3, species: all });
  for (let i = 0; i < 200; i++) {
    straight.step();
    reversed.step((bodies) => bodies.toReversed());
    assert.equal(reversed.fingerprint(), straight.fingerprint(), `тик ${i}`);
  }
});
