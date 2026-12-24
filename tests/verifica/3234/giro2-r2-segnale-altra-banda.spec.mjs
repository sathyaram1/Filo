// #3234, giro 2, rilievo 2: con lo stesso nome su due bande Filo sa solo il segnale di quella in uso. Dell'altra sa che
// c'è, non quanto arriva, e lo indovina: «il 5 GHz qui sarebbe più debole», quando arriva al doppio.
import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';

const require = createRequire(import.meta.url);
require('../../../src/main/services/loader.js');
const C = require('../../../src/main/services/comandiSistema.js');
const S = require('../../../src/main/services/wifiSistema.js');

test('r2 il segnale della banda non in uso arriva a Filo insieme a quello in uso', async () => {
  const letto = S.interpretaWifiElenco(C.leggiUscita(['FILO:acceso=1', 'FILO:blocco=reti', '| 802-11-wireless:u-1:yes:Casa', 'FILO:blocco=vicine',
    '| Casa:35:WPA2:2437 MHz:yes', '| Casa:70:WPA2:5180 MHz:no', 'FILO:blocco=ssid', '| u-1:Casa'].join('\n')), 'linux');
  C._perProve.usaComputer({ async wifiElenco() { return letto; } });
  let frase = '';
  try { frase = C.perModello(await C.comanda({ cosa: 'wifi', elenca: true })); } finally { C._perProve.usaComputer(null); }
  expect(frase).toContain('35%');
  expect(frase).toContain('70%');
});
