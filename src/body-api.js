// Публичный API организма. Программа читает снимок мира и подаёт заявки,
// последствия считает world.js. Других способов влиять на мир у программы нет.
import { unit } from './random.js';

const KINDS = new Set(['energy', 'matter']);
const amount = (value) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

export class Me {
  #world;
  #body;
  #intent;
  #left;
  #draws = 0;
  #touching;
  #seen;
  #here;

  constructor(world, body, intent) {
    this.#world = world;
    this.#body = body;
    this.#intent = intent;
    this.#left = Math.min(body.matter * world.laws.powerPerMatter, body.energy);
  }

  // Наблюдения
  get matter() { return this.#body.matter; }
  get energy() { return this.#body.energy; }
  get capacity() { return this.#body.matter * this.#world.laws.energyPerMatter; }
  get age() { return this.#world.tick - this.#body.born; }
  get vx() { return this.#body.vx; }
  get vy() { return this.#body.vy; }
  get laws() { return this.#world.laws; } // законы мира открыты всем
  get power() { return this.#left; } // сколько усилия ещё можно потратить в этот тик
  get lost() { return { ...this.#body.lost }; } // что вытянули другие за прошлый тик
  get memory() { return this.#body.memory; }
  get heritage() { return this.#body.heritage; }

  // Тела, которых касаемся. Ближайшие первыми.
  get touching() { return (this.#touching ??= this.#world.describe(this.#body, this.#body.contacts)); }

  // Тела в радиусе обзора, оплаченного через look() в прошлый тик.
  get seen() { return (this.#seen ??= this.#world.describe(this.#body, this.#world.around(this.#body))); }

  // Почва. Соседние клетки ощутимы бесплатно, дальние — в пределах обзора.
  get here() { return (this.#here ??= this.ground(0, 0)); }
  ground(dx, dy) { return this.#world.groundNear(this.#body, dx, dy); }

  random() { return unit(this.#world.seed, this.#world.tick, this.#body.id, ++this.#draws); }

  // Заявки. Возвращают принятое усилие: оно ограничено силой тела и запасом энергии.
  #spend(value) {
    const effort = Math.min(amount(value), this.#left);
    this.#left -= effort;
    this.#intent.effort += effort;
    return effort;
  }

  move(dx, dy, effort) {
    const length = Math.sqrt(dx * dx + dy * dy);
    if (!(length > 0) || !Number.isFinite(length)) return 0;
    const spent = this.#spend(effort);
    this.#intent.px += (dx / length) * spent;
    this.#intent.py += (dy / length) * spent;
    return spent;
  }

  pull(target, kind, effort) { return this.#flow('pulls', target, kind, effort); }
  give(target, kind, effort) { return this.#flow('gives', target, kind, effort); }

  #flow(list, target, kind, effort) {
    if (!KINDS.has(kind) || !this.#world.canReach(this.#body, target?.id)) return 0;
    const spent = this.#spend(effort);
    if (spent) this.#intent[list].push({ target: target.id, kind, effort: spent });
    return spent;
  }

  // Сопротивление: гасит столько же чужого усилия на вытягивание.
  hold(effort) {
    const spent = this.#spend(effort);
    this.#intent.hold += spent;
    return spent;
  }

  // Сцепление: выравнивает скорости двух тел в пределах усилия.
  grip(target, effort) {
    if (target?.id === 0 || !this.#world.canReach(this.#body, target?.id)) return 0;
    const spent = this.#spend(effort);
    if (spent) this.#intent.grips.push({ target: target.id, effort: spent });
    return spent;
  }

  // Обзор на следующий тик.
  look(radius) {
    if (!(radius > 0) || !Number.isFinite(radius)) return 0;
    const { lookCost } = this.#world.laws;
    const spent = this.#spend(Math.ceil(radius * radius * lookCost));
    this.#intent.sight = Math.min(radius, Math.sqrt(spent / lookCost));
    return spent;
  }

  // Видимый всем знак, любое целое. Правдивость никто не проверяет.
  say(signal) { this.#intent.signal = signal | 0; }

  // Деление: доля материи и энергии уходит потомку с той же программой.
  split(share = 0.5, heritage = null) {
    if (share > 0 && share < 1) this.#intent.split = { share, heritage };
  }
}
