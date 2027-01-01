// Les lieux de la famille d'exemple, plus deux grandes villes citées seulement par les tests.
import { readFileSync } from 'node:fs';
import { initPlaces } from './src/lib/places';

initPlaces({ ...JSON.parse(readFileSync('exemple/lieux.json', 'utf8')).communes, Paris: [2.352, 48.857], Lyon: [4.835, 45.758] });
