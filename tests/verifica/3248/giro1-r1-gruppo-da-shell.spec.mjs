// #3248 giro 1, r1: il controllo delle uccisioni fuori albero non vede un gruppo ucciso col comando kill.
import { test, expect } from '@playwright/test';
import { uccisioniFuoriAlbero } from '../../../scripts/lib/uccisioni-fuori-albero.mjs';

test('r1 il gruppo di un processo non suo, ucciso col comando kill, è segnalato', () => {
  const vietate = [
    'execSync(`kill -9 -${pid}`)',
    'execSync(`kill -TERM -- -${pid}`)',
    "spawnSync('kill', ['-9', '-1'])",
    "spawnSync('kill', ['-9', `-${pid}`])",
  ];
  expect(vietate.filter((v) => !uccisioniFuoriAlbero(v).length)).toEqual([]);
});
