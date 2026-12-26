import gatherer from './gatherer.js';
import predator from './predator.js';
import parasite from './parasite.js';

// count и matter задают стартовую популяцию.
export const SPECIES = {
  gatherer: { name: 'собиратель', brain: gatherer, count: 300, matter: 20 },
  predator: { name: 'хищник', brain: predator, count: 30, matter: 30 },
  parasite: { name: 'паразит', brain: parasite, count: 60, matter: 12 },
};
