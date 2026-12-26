// Ядро. Знает тела, почву и законы, но не знает видов: имя вида хранится
// только для статистики наблюдателя и программам не показывается.
import { LAWS } from './laws.js';
import { hash, unit } from './random.js';
import { Me } from './body-api.js';

const GROUND = 0; // id почвы под телом, id тел начинаются с 1

export class World {
  constructor({ seed = 1, laws = {}, species = [] } = {}) {
    this.laws = Object.freeze({ ...LAWS, ...laws });
    this.seed = seed;
    this.tick = 0;
    this.nextId = 1;
    this.bodies = []; // всегда по возрастанию id
    this.byId = new Map();
    this.ledger = { sun: 0, heat: 0 };
    this.species = species.map(({ name }) => ({
      name, births: 0, errors: 0, lastError: null, deaths: { starved: 0, drained: 0, torn: 0 },
    }));

    const { width, height, groundMatter, energyPerMatter } = this.laws;
    this.groundMatter = new Int32Array(width * height).fill(groundMatter);
    this.groundEnergy = new Int32Array(width * height).fill((groundMatter * energyPerMatter) >> 1);

    // Свет по поясам в 1/256 долях, чтобы приход энергии оставался целым.
    const { sun, climate } = this.laws;
    this.light = Int32Array.from({ length: height }, (_, y) => {
      const fromMiddle = Math.abs((2 * y + 1) / height - 1);
      return Math.round(256 * sun * (1 + climate * (1 - 2 * fromMiddle)));
    });

    // at — необязательные точки старта, без них тела разбросаны случайно.
    species.forEach(({ brain, count, matter = 20, at = [] }, kind) => {
      for (let i = 0; i < count; i++) {
        this.#spawn({
          kind, brain, matter,
          energy: (matter * energyPerMatter) >> 1,
          x: at[i]?.x ?? unit(seed, 101 + kind, i, 1) * width,
          y: at[i]?.y ?? unit(seed, 101 + kind, i, 2) * height,
        });
      }
    });
    this.#index();
  }

  #spawn({ kind, brain, matter, energy, x, y, vx = 0, vy = 0, heritage = null, parent = 0 }) {
    const body = {
      id: this.nextId++, kind, brain, matter, energy, vx, vy, heritage, parent,
      x: this.#wrap(x, this.laws.width),
      y: this.#wrap(y, this.laws.height),
      born: this.tick, radius: 0, signal: 0, sight: 0, memory: {}, contacts: [],
      lost: { energy: 0, matter: 0 }, prey: 0,
    };
    this.bodies.push(body);
    this.byId.set(body.id, body);
    return body;
  }

  // --- Пространство -------------------------------------------------------

  #wrap(value, size) {
    const wrapped = value - Math.floor(value / size) * size;
    return wrapped < size ? wrapped : 0;
  }

  #delta(from, to, size) {
    const d = to - from;
    return d > size / 2 ? d - size : d < -size / 2 ? d + size : d;
  }

  cellOf(body) { return Math.floor(body.y) * this.laws.width + Math.floor(body.x); }

  // Раскладывает тела по корзинам и находит касания для снимка.
  #index() {
    const { width, height, radiusScale, reach } = this.laws;
    let largest = 0;
    for (const body of this.bodies) {
      body.radius = radiusScale * Math.sqrt(body.matter);
      body.contacts = [];
      if (body.radius > largest) largest = body.radius;
    }
    const size = Math.max(1, 2 * largest + reach);
    const columns = Math.max(1, Math.floor(width / size));
    const rows = Math.max(1, Math.floor(height / size));
    if (this.bins?.columns === columns && this.bins.rows === rows) {
      for (const bin of this.bins.bins) bin.length = 0;
    } else {
      this.bins = { columns, rows, bins: Array.from({ length: columns * rows }, () => []) };
    }
    const { bins } = this.bins;
    for (const body of this.bodies) {
      const column = Math.min(columns - 1, Math.floor((body.x / width) * columns));
      const row = Math.min(rows - 1, Math.floor((body.y / height) * rows));
      bins[row * columns + column].push(body);
    }
    for (const body of this.bodies) {
      this.#scan(body, body.radius + largest + reach, (other, squared) => {
        const near = body.radius + other.radius + reach;
        if (squared <= near * near) body.contacts.push(other);
      });
    }
  }

  #scan(body, radius, visit) {
    const { width, height } = this.laws;
    const { columns, rows, bins } = this.bins;
    const limit = radius * radius;
    const span = (position, size, count) => {
      const first = Math.floor(((position - radius) / size) * count);
      const last = Math.floor(((position + radius) / size) * count);
      return last - first + 1 >= count ? [0, count - 1] : [first, last];
    };
    const [left, right] = span(body.x, width, columns);
    const [top, bottom] = span(body.y, height, rows);
    for (let r = top; r <= bottom; r++) {
      const row = ((r % rows) + rows) % rows;
      for (let c = left; c <= right; c++) {
        for (const other of bins[row * columns + (((c % columns) + columns) % columns)]) {
          let dx = Math.abs(other.x - body.x);
          let dy = Math.abs(other.y - body.y);
          if (dx > width / 2) dx = width - dx;
          if (dy > height / 2) dy = height - dy;
          const squared = dx * dx + dy * dy;
          if (squared <= limit && other !== body) visit(other, squared);
        }
      }
    }
  }

  // --- Наблюдения для API -------------------------------------------------

  around(body) {
    const found = [];
    if (body.sight > 0) this.#scan(body, body.sight, (other) => found.push(other));
    return found;
  }

  describe(body, others) {
    const { width, height } = this.laws;
    return others.map((other) => {
      const dx = this.#delta(body.x, other.x, width);
      const dy = this.#delta(body.y, other.y, height);
      return {
        id: other.id, dx, dy, distance: Math.sqrt(dx * dx + dy * dy),
        vx: other.vx - body.vx, vy: other.vy - body.vy,
        matter: other.matter, signal: other.signal,
      };
    }).sort((a, b) => a.distance - b.distance || a.id - b.id);
  }

  groundNear(body, dx, dy) {
    dx = Math.trunc(dx) || 0;
    dy = Math.trunc(dy) || 0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > Math.max(1, body.sight)) return null;
    const { width, height } = this.laws;
    const x = (((Math.floor(body.x) + dx) % width) + width) % width;
    const y = (((Math.floor(body.y) + dy) % height) + height) % height;
    const cell = y * width + x;
    return {
      id: dx === 0 && dy === 0 ? GROUND : null, dx, dy,
      energy: this.groundEnergy[cell], matter: this.groundMatter[cell],
    };
  }

  canReach(body, id) {
    return id === GROUND || body.contacts.some((other) => other.id === id);
  }

  // --- Шаг мира -----------------------------------------------------------

  // order нужен только тестам: порядок опроса программ не должен менять итог.
  step(order = (bodies) => bodies) {
    const intents = new Map();
    for (const body of order(this.bodies)) intents.set(body, this.#think(body));

    this.#pay(intents);
    this.#transfer(intents);
    this.#move(intents);
    const children = this.#split(intents);
    this.#live(children);
    this.#shine();
    this.#erode();
    this.tick++;
    this.#index();
  }

  #think(body) {
    const blank = () => ({ effort: 0, px: 0, py: 0, hold: 0, sight: 0, signal: body.signal, pulls: [], gives: [], grips: [], split: null });
    const intent = blank();
    try {
      body.brain(new Me(this, body, intent));
      return intent;
    } catch (error) {
      // Ошибка программы стоит телу одного тика бездействия и не трогает мир.
      const stats = this.species[body.kind];
      stats.errors++;
      stats.lastError = String(error?.message ?? error);
      return blank();
    }
  }

  #pay(intents) {
    for (const body of this.bodies) {
      const intent = intents.get(body);
      body.energy -= intent.effort;
      this.ledger.heat += intent.effort;
      body.sight = intent.sight;
      body.signal = intent.signal;
    }
  }

  // Все потоки считаются от одного снимка запасов. Если просят больше, чем есть,
  // запас делится пропорционально усилию.
  #transfer(intents) {
    const { energyPerEffort, matterPerEffort } = this.laws;
    const rate = { energy: energyPerEffort, matter: matterPerEffort };
    const sources = new Map();
    const request = (key, from, to, flow, salt) => {
      let source = sources.get(key);
      if (!source) sources.set(key, (source = { from, pulled: 0, energy: [], matter: [] }));
      source[flow.kind].push({ to, effort: flow.effort, resisted: salt === 1, luck: hash(this.seed, this.tick, to.id ?? from.id, salt) });
      if (salt === 1) source.pulled += flow.effort;
    };
    const cellPort = (body) => ({ cell: this.cellOf(body) });
    for (const body of this.bodies) {
      const intent = intents.get(body);
      body.lost = { energy: 0, matter: 0 };
      body.prey = 0;
      for (const flow of intent.pulls) {
        if (flow.target === GROUND) {
          const port = cellPort(body);
          request(-1 - port.cell, port, body, flow, 1);
        } else {
          request(flow.target, this.byId.get(flow.target), body, flow, 1);
          body.prey = flow.target;
        }
      }
      for (const flow of intent.gives) {
        request(body.id, body, flow.target === GROUND ? cellPort(body) : this.byId.get(flow.target), flow, 2);
      }
    }

    const moved = [];
    for (const { from, pulled, energy, matter } of sources.values()) {
      const hold = from.cell === undefined ? intents.get(from).hold : 0;
      const passed = pulled > 0 ? Math.max(0, pulled - hold) / pulled : 0;
      for (const [kind, requests] of [['energy', energy], ['matter', matter]]) {
        if (!requests.length) continue;
        requests.sort((a, b) => a.luck - b.luck);
        let wanted = 0;
        for (const r of requests) {
          // Дробная часть превращается в шанс, поэтому мелкие усилия не пропадают.
          r.units = Math.floor(r.effort * (r.resisted ? passed : 1) * rate[kind] + r.luck / 4294967296);
          wanted += r.units;
        }
        const available = this.#stock(from, kind);
        const total = Math.min(wanted, available);
        let asked = 0;
        let given = 0;
        for (const r of requests) {
          asked += r.units;
          const upTo = wanted > available ? Math.floor((asked * total) / wanted) : asked;
          if (upTo > given) moved.push({ from, to: r.to, kind, units: upTo - given, taken: r.resisted });
          given = upTo;
        }
      }
    }
    for (const { from, to, kind, units, taken } of moved) {
      this.#add(from, kind, -units);
      this.#add(to, kind, units);
      if (taken && from.cell === undefined) from.lost[kind] += units;
    }
  }

  #stock(port, kind) {
    if (port.cell === undefined) return port[kind];
    return (kind === 'energy' ? this.groundEnergy : this.groundMatter)[port.cell];
  }

  #add(port, kind, units) {
    if (port.cell === undefined) port[kind] += units;
    else (kind === 'energy' ? this.groundEnergy : this.groundMatter)[port.cell] += units;
  }

  #move(intents) {
    const { width, height, thrust, drag } = this.laws;
    const mass = (body) => Math.max(1, body.matter);
    for (const body of this.bodies) {
      const { px, py } = intents.get(body);
      body.vx += (px * thrust) / mass(body);
      body.vy += (py * thrust) / mass(body);
      body.jx = body.jy = body.sx = body.sy = 0;
    }
    for (const body of this.bodies) {
      for (const { target, effort } of intents.get(body).grips) {
        const other = this.byId.get(target);
        const shared = (mass(body) * mass(other)) / (mass(body) + mass(other));
        let jx = (other.vx - body.vx) * shared;
        let jy = (other.vy - body.vy) * shared;
        const need = Math.sqrt(jx * jx + jy * jy);
        const limit = effort * thrust;
        if (need > limit) { jx *= limit / need; jy *= limit / need; }
        body.jx += jx; body.jy += jy;
        other.jx -= jx; other.jy -= jy;
      }
      // Тела расталкиваются, если перекрылись. Лёгкое сдвигается сильнее.
      for (const other of body.contacts) {
        let dx = this.#delta(other.x, body.x, width);
        let dy = this.#delta(other.y, body.y, height);
        let distance = Math.sqrt(dx * dx + dy * dy);
        const overlap = body.radius + other.radius - distance;
        if (overlap <= 0) continue;
        if (distance === 0) {
          dx = unit(this.seed, this.tick, Math.min(body.id, other.id), 5) - 0.5;
          dy = unit(this.seed, this.tick, Math.min(body.id, other.id), 6) - 0.5;
          if (body.id > other.id) { dx = -dx; dy = -dy; }
          distance = Math.sqrt(dx * dx + dy * dy) || 1;
        }
        const part = (overlap * 0.5 * mass(other)) / (mass(body) + mass(other)) / distance;
        body.sx += dx * part;
        body.sy += dy * part;
      }
    }
    for (const body of this.bodies) {
      body.vx += body.jx / mass(body);
      body.vy += body.jy / mass(body);
      body.x = this.#wrap(body.x + body.vx + body.sx, width);
      body.y = this.#wrap(body.y + body.vy + body.sy, height);
      body.vx *= drag;
      body.vy *= drag;
    }
  }

  #split(intents) {
    const { minMatter, splitCost, radiusScale } = this.laws;
    const parents = this.bodies.filter((body) => intents.get(body).split);
    const children = new Set();
    for (const body of parents) {
      const { share, heritage } = intents.get(body).split;
      const matter = Math.floor(body.matter * share);
      const cost = matter * splitCost;
      if (matter < minMatter || body.matter - matter < minMatter || body.energy <= cost) continue;
      let copy;
      try {
        copy = structuredClone(heritage); // общий объект стал бы бесплатной связью между телами
      } catch (error) {
        const stats = this.species[body.kind];
        stats.errors++;
        stats.lastError = String(error?.message ?? error);
        continue;
      }
      body.energy -= cost;
      this.ledger.heat += cost;
      const energy = Math.floor(body.energy * share);
      body.matter -= matter;
      body.energy -= energy;
      let dx = unit(this.seed, this.tick, body.id, 7) - 0.5;
      let dy = unit(this.seed, this.tick, body.id, 8) - 0.5;
      const length = Math.sqrt(dx * dx + dy * dy) || 1;
      const gap = radiusScale * (Math.sqrt(body.matter) + Math.sqrt(matter));
      children.add(this.#spawn({
        kind: body.kind, brain: body.brain, matter, energy, heritage: copy, parent: body.id,
        x: body.x + (dx / length) * gap, y: body.y + (dy / length) * gap, vx: body.vx, vy: body.vy,
      }));
      this.species[body.kind].births++;
    }
    return children;
  }

  // Содержание тела, предел запаса и смерть. Всё, что было в теле, уходит в почву.
  #live(children) {
    const { upkeepBase, upkeepPerMatter, energyPerMatter, minMatter } = this.laws;
    const alive = [];
    for (const body of this.bodies) {
      const upkeep = children.has(body) ? 0 : upkeepBase + upkeepPerMatter * body.matter;
      const paid = Math.min(upkeep, body.energy);
      const excess = Math.max(0, body.energy - paid - body.matter * energyPerMatter);
      body.energy -= paid + excess;
      this.ledger.heat += paid + excess;
      if (body.matter >= minMatter && paid === upkeep) {
        alive.push(body);
        continue;
      }
      const cause = body.matter < minMatter ? 'torn' : body.lost.energy > 0 ? 'drained' : 'starved';
      this.species[body.kind].deaths[cause]++;
      const cell = this.cellOf(body);
      this.groundMatter[cell] += body.matter;
      this.groundEnergy[cell] += body.energy;
      this.byId.delete(body.id);
    }
    this.bodies = alive;
  }

  #shine() {
    const { width, energyPerMatter } = this.laws;
    const { groundMatter, groundEnergy, light } = this;
    for (let cell = 0; cell < groundMatter.length; cell++) {
      const before = groundEnergy[cell];
      const income = (groundMatter[cell] * light[Math.floor(cell / width)]) >> 8;
      const after = Math.min(groundMatter[cell] * energyPerMatter, before + income);
      groundEnergy[cell] = after;
      if (after >= before) this.ledger.sun += after - before;
      else this.ledger.heat += before - after;
    }
  }

  // Материя осыпается с богатых клеток на бедные вместе со своей энергией.
  // За тик обрабатывается четверть границ, поэтому пары клеток не пересекаются.
  #erode() {
    const { width, height, erosion } = this.laws;
    if (!erosion) return;
    const { groundMatter, groundEnergy } = this;
    const phase = this.tick % 4;
    const across = phase < 2;
    for (let y = across ? 0 : phase - 2; y < height; y += across ? 1 : 2) {
      for (let x = across ? phase : 0; x < width; x += across ? 2 : 1) {
        const a = y * width + x;
        const b = across ? y * width + ((x + 1) % width) : ((y + 1) % height) * width + x;
        const drop = groundMatter[a] - groundMatter[b];
        if (!drop) continue;
        const [from, to] = drop > 0 ? [a, b] : [b, a];
        const units = Math.floor(Math.abs(drop) * erosion + unit(this.seed, this.tick, a, 9));
        if (!units) continue;
        const energy = Math.floor((groundEnergy[from] * units) / groundMatter[from]);
        groundMatter[from] -= units; groundMatter[to] += units;
        groundEnergy[from] -= energy; groundEnergy[to] += energy;
      }
    }
  }

  // --- Для наблюдателя ----------------------------------------------------

  census() {
    const counts = this.species.map(() => 0);
    for (const body of this.bodies) counts[body.kind]++;
    return counts;
  }

  totals() {
    let matter = 0;
    let energy = 0;
    for (let cell = 0; cell < this.groundMatter.length; cell++) {
      matter += this.groundMatter[cell];
      energy += this.groundEnergy[cell];
    }
    for (const body of this.bodies) {
      matter += body.matter;
      energy += body.energy;
    }
    return { matter, energy };
  }

  // Отпечаток полного состояния для проверки воспроизводимости.
  fingerprint() {
    const numbers = [this.tick];
    for (const b of this.bodies) numbers.push(b.id, b.kind, b.matter, b.energy, b.x, b.y, b.vx, b.vy, b.signal, b.sight);
    const words = new Uint32Array(new Float64Array(numbers).buffer);
    let h = 2166136261;
    for (const list of [words, this.groundMatter, this.groundEnergy]) {
      for (let i = 0; i < list.length; i++) h = Math.imul(h ^ list[i], 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}
