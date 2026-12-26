// Случайность без общего состояния: результат зависит только от аргументов,
// поэтому порядок обхода организмов на неё не влияет.
export function hash(a, b, c, d = 0) {
  let h = 0x9e3779b9;
  for (const k of [a, b, c, d]) {
    h = Math.imul(h ^ k, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

export const unit = (a, b, c, d) => hash(a, b, c, d) / 4294967296;
