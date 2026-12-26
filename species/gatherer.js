// Собиратель: ест энергию почвы, растёт, делится и уходит с бедных клеток.
export default function gatherer(me) {
  const rich = me.energy > me.capacity / 2;
  if (rich && me.matter >= 32) return me.split();
  if (me.lost.energy > 100) me.hold(20);

  // Усилия ровно столько, сколько клетка способна отдать.
  me.pull(me.here, 'energy', Math.min(30, me.here.energy / me.laws.energyPerEffort));
  if (rich) me.pull(me.here, 'matter', 10);

  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => me.ground(x, y));
  const best = sides.reduce((a, b) => (b.energy > a.energy ? b : a));
  if (best.energy > me.here.energy + 100) me.move(best.dx, best.dy, 10);
}
