// Хищник: ищет чужих, догоняет, держит и вытягивает энергию вместе с телом.
const KIN = 7;
const prey = (other) => other.signal !== KIN && other.matter >= 16; // мелочь не окупает погоню

export default function predator(me) {
  me.say(KIN);
  if (me.matter >= 40 && me.energy > me.capacity / 2) return me.split();

  const caught = me.touching.find(prey);
  if (caught) {
    me.grip(caught, 5);
    if (me.matter < 40) me.pull(caught, 'matter', 20);
    if (me.energy < me.capacity * 0.9) me.pull(caught, 'energy', 60);
    return;
  }

  me.look(5);
  const target = me.seen.find(prey);
  if (target) return me.move(target.dx, target.dy, 25);

  // Никого не видно: идём прямо, иногда меняя направление.
  if (!me.memory.heading || me.random() < 0.05) {
    me.memory.heading = [me.random() - 0.5, me.random() - 0.5];
  }
  me.move(...me.memory.heading, 8);
}
