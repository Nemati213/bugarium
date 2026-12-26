// Паразит: цепляется к крупному телу и тянет понемногу, чтобы хозяин выжил.
const KIN = 3;

export default function parasite(me) {
  me.say(KIN);
  if (me.matter >= 20 && me.energy > me.capacity / 2) return me.split();

  const suitable = (other) => other.signal !== KIN && other.matter > me.matter;
  const host = me.touching.find((other) => other.id === me.memory.host) ?? me.touching.find(suitable);
  if (host) {
    me.memory.host = host.id;
    me.grip(host, 5);
    me.pull(host, 'energy', 15);
    if (me.matter < 20 && me.energy > me.capacity / 3) me.pull(host, 'matter', 2);
    return;
  }

  me.look(4);
  const target = me.seen.find(suitable);
  if (target) return me.move(target.dx, target.dy, 6);
  if (!me.memory.heading || me.random() < 0.05) {
    me.memory.heading = [me.random() - 0.5, me.random() - 0.5];
  }
  me.move(...me.memory.heading, 3);
}
