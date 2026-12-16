import { readFile } from 'node:fs/promises';
import { verifyScores } from '../src/claims.js';

const read = file => readFile(new URL('../artifacts/' + file, import.meta.url), 'utf8');
const cases = verifyScores(await read('per-query.csv'), JSON.parse(await read('benchmark.json')), JSON.parse(await read('analysis.json')));
console.log('Verified ' + cases.length + ' complete claims, 16 means and four paired comparisons.');
