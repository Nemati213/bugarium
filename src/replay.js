// Запись прогона в один HTML-файл без сервера и зависимостей.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const GROUND_EVERY = 5; // почва меняется медленно, пишем реже тел

export class Recorder {
  constructor(world) {
    this.world = world;
    this.history = [];
    this.ticks = [];
    this.starts = [0];
    this.columns = { id: [], x: [], y: [], matter: [], food: [], energy: [], kind: [] };
    this.ground = [];
  }

  count() { this.history.push([this.world.tick, ...this.world.census()]); }

  frame() {
    const { world, columns } = this;
    const { width, height, energyPerMatter, groundMatter } = world.laws;
    const place = new Map(world.bodies.map((body, i) => [body.id, i + 1]));
    for (const body of world.bodies) {
      columns.id.push(body.id);
      columns.x.push(Math.floor((body.x / width) * 65536));
      columns.y.push(Math.floor((body.y / height) * 65536));
      columns.matter.push(Math.min(65535, body.matter));
      columns.food.push(place.get(body.prey) ?? 0); // чьё тело сейчас ест, номер в кадре
      columns.energy.push(Math.round((255 * body.energy) / (body.matter * energyPerMatter)));
      columns.kind.push(body.kind);
    }
    this.starts.push(columns.id.length);
    if (this.ticks.length % GROUND_EVERY === 0) {
      const full = groundMatter * energyPerMatter;
      for (const energy of world.groundEnergy) this.ground.push(Math.min(255, Math.round((255 * energy) / full)));
    }
    this.ticks.push(world.tick);
  }

  html() {
    const { world, columns } = this;
    const parts = [
      new Uint32Array(columns.id), new Uint16Array(columns.x), new Uint16Array(columns.y),
      new Uint16Array(columns.matter), new Uint16Array(columns.food),
      new Uint8Array(columns.energy), new Uint8Array(columns.kind), new Uint8Array(this.ground),
    ].map((list) => Buffer.from(list.buffer));
    const data = {
      seed: world.seed, laws: world.laws, species: world.species, history: this.history,
      ticks: this.ticks, starts: this.starts, groundEvery: GROUND_EVERY,
      frames: gzipSync(Buffer.concat(parts)).toString('base64'),
    };
    const page = readFileSync(new URL('./replay.html', import.meta.url), 'utf8');
    return page.replace('"__DATA__"', () => JSON.stringify(data).replaceAll('<', '\\u003c'));
  }
}
