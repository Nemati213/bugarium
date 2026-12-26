import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.js';
import { SPECIES } from '../species/index.js';

const all = Object.values(SPECIES);
const idle = () => {};

// Мир с телами в заданных местах: bodies = [{ x, y, brain, matter }]
const place = (bodies) => new World({
  laws: { width: 16, height: 16 },
  species: bodies.map(({ x, y, brain = idle, matter = 20 }, i) => ({ name: `тело ${i}`, brain, count: 1, matter, at: [{ x, y }] })),
});

test('материя сохраняется, энергия меняется только на солнце и тепло', () => {
  const world = new World({ seed: 5, species: all });
  const start = world.totals();
  for (let i = 0; i < 250; i++) {
    world.step();
    const now = world.totals();
    assert.equal(now.matter, start.matter);
    assert.equal(now.energy, start.energy + world.ledger.sun - world.ledger.heat);
  }
  assert.ok(world.species.every((s) => s.errors === 0), 'программы видов не падают');
  for (const list of [world.groundEnergy, world.groundMatter]) assert.ok(list.every((n) => n >= 0));
  assert.ok(world.bodies.every((b) => b.energy >= 0 && b.matter >= world.laws.minMatter));
});

test('двое равных в бедной клетке получают поровну в среднем', () => {
  const got = [0, 0];
  const eat = (me) => me.pull(me.here, 'energy', 30);
  const world = place([{ x: 4.2, y: 4.5, brain: eat }, { x: 4.8, y: 4.5, brain: eat }]);
  const cell = 4 * 16 + 4;
  for (let i = 0; i < 400; i++) {
    world.groundEnergy[cell] = 101; // меньше, чем просят двое
    world.bodies.forEach((b) => (b.energy = 1000));
    world.step();
    world.bodies.forEach((b, k) => (got[k] += b.energy));
  }
  assert.ok(Math.abs(got[0] - got[1]) < 100, `разница ${got[0] - got[1]}`);
});

test('ошибка одной программы не трогает остальных', () => {
  const world = place([
    { x: 2, y: 2, brain: (me) => { me.move(1, 0, 10); throw new Error('сломался'); } },
    { x: 9, y: 9, brain: (me) => me.move(1, 0, 10) },
  ]);
  world.step();
  assert.equal(world.species[0].errors, 1);
  assert.equal(world.species[0].lastError, 'сломался');
  assert.equal(world.bodies[0].vx, 0, 'заявки упавшей программы отброшены');
  assert.ok(world.bodies[1].vx > 0);
});

test('недопустимые заявки ничего не меняют', () => {
  const spent = [];
  const cheat = (me) => {
    spent.push(
      me.pull({ id: 2 }, 'energy', 10), // тело далеко
      me.pull({ id: 999 }, 'energy', 10),
      me.pull(me.ground(1, 0), 'energy', 10), // соседняя клетка
      me.pull(me.here, 'gold', 10),
      me.pull(me.here, 'energy', NaN),
      me.pull(me.here, 'energy', -50),
      me.move(NaN, 1, 10),
      me.move(0, 0, 10),
      me.grip(null, 10),
      me.look(Infinity),
    );
    me.split(NaN);
  };
  const world = place([{ x: 2, y: 2, brain: cheat }, { x: 9, y: 9 }]);
  world.step();
  assert.deepEqual(spent, Array(10).fill(0));
  assert.equal(world.bodies.length, 2);
  assert.equal(world.species[0].errors, 0);
});

test('усилие ограничено силой тела и запасом энергии', () => {
  let spent;
  const world = place([{ x: 2, y: 2, brain: (me) => { spent = me.pull(me.here, 'energy', 1e9) + me.hold(1e9) + me.move(1, 0, 5); } }]);
  world.step();
  assert.equal(spent, 20 * world.laws.powerPerMatter);
  world.bodies[0].energy = 7;
  world.step();
  assert.equal(spent, 7);
});

test('удержание гасит вытягивание', () => {
  const loss = (hold) => {
    const world = place([
      { x: 4, y: 4, brain: (me) => me.pull(me.touching[0], 'energy', 30) },
      { x: 4.8, y: 4, brain: (me) => me.hold(hold) },
    ]);
    world.step();
    return world.bodies[1].lost.energy;
  };
  const { energyPerEffort } = new World().laws;
  assert.equal(loss(0), 30 * energyPerEffort);
  assert.equal(loss(10), 20 * energyPerEffort);
  assert.equal(loss(30), 0);
});

test('энергию можно отдать соседу', () => {
  const world = place([
    { x: 4, y: 4, brain: (me) => me.give(me.touching[0], 'energy', 10) },
    { x: 4.8, y: 4 },
  ]);
  const [giver, taker] = world.bodies;
  const before = taker.energy - giver.energy;
  world.step();
  const { energyPerEffort } = world.laws;
  assert.equal(taker.energy - giver.energy - before, 2 * 10 * energyPerEffort + 10);
  assert.equal(giver.lost.energy, 0, 'подарок не считается нападением');
});

test('сцепление выравнивает скорости и сохраняет импульс', () => {
  const world = place([
    { x: 4, y: 4, brain: (me) => me.grip(me.touching[0], 40) },
    { x: 4.8, y: 4, matter: 40 },
  ]);
  const [rider, host] = world.bodies;
  host.vx = 0.1;
  rider.vx = 0;
  world.step();
  assert.ok(Math.abs(rider.vx - host.vx) < 1e-12);
  assert.ok(Math.abs(rider.vx * 20 + host.vx * 40 - 0.1 * 40 * world.laws.drag) < 1e-12);
});

test('куча материи осыпается без потерь', () => {
  const world = new World({ laws: { width: 16, height: 16, groundMatter: 0 } });
  const middle = 8 * 16 + 8;
  world.groundMatter[middle] = 1000;
  world.groundEnergy[middle] = 1000;
  for (let i = 0; i < 2000; i++) world.step();
  assert.equal(world.totals().matter, 1000);
  assert.ok(world.groundMatter[middle] < 100, `осталось ${world.groundMatter[middle]}`);
  assert.ok(world.groundMatter.every((n) => n >= 0));
  assert.equal(world.totals().energy, 1000 + world.ledger.sun - world.ledger.heat);
});

test('климат делает середину светлее краёв, но не меняет общий свет', () => {
  const light = (climate) => new World({ laws: { climate } }).light;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const belts = light(0.5);
  assert.ok(belts[32] > 2.8 * belts[0], `середина ${belts[32]}, край ${belts[0]}`);
  assert.ok(Math.abs(sum(belts) / sum(light(0)) - 1) < 0.01);
});

test('деление делит запасы, наследство копируется', () => {
  const heritage = { note: [1] };
  const world = place([{ x: 4, y: 4, matter: 40, brain: (me) => me.split(0.5, heritage) }]);
  const { matter } = world.totals();
  world.step();
  assert.equal(world.bodies.length, 2);
  const child = world.bodies[1];
  assert.equal(child.matter, 20);
  assert.deepEqual(child.heritage, heritage);
  assert.notEqual(child.heritage, heritage);
  assert.equal(world.totals().matter, matter);
});

test('программа не видит вид соседа и его запас энергии', () => {
  let seen;
  const world = place([{ x: 4, y: 4, brain: (me) => { seen = me.touching[0]; } }, { x: 4.8, y: 4 }]);
  world.step();
  assert.deepEqual(Object.keys(seen).sort(), ['distance', 'dx', 'dy', 'id', 'matter', 'signal', 'vx', 'vy']);
});
