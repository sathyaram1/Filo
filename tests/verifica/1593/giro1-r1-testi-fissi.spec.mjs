// #1593 giro 1 — r1: fuori dal benvenuto restano testi fissi che si rivolgono all'utente al maschile, anche a genere ignoto.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const TESTI = [
  ['src/shared/i18n.js', 'Siti dove sei entrato'],
  ['src/shared/preferences.js', 'Siti dove sei entrato'],
  ['src/pages/board/board.js', 'Sei connesso: vota i miglioramenti qui sotto.'],
  ['src/content/geoProposal.js', 'In questa tab non sarai loggato.'],
  ['src/renderer/shell.js', 'Resti connesso a ${r.nome}'],
  ['src/main/tabs/tabRestaConnesso.js', 'poi resti connesso.'],
];

test('r1 i testi fissi rivolti all\'utente non hanno il maschile di serie', () => {
  const restano = TESTI.filter(([f, t]) => readFileSync(join(ROOT, f), 'utf8').includes(t)).map(([f, t]) => `${f}: «${t}»`);
  expect(restano).toEqual([]);
});
