// #3234, giro 1 — il segnale e la banda che Filo dice della rete in uso, e cosa sa quando il sistema non li dà.
// Le uscite sono quelle vere dei tre sistemi, lette con le stesse funzioni dell'app: niente finestra da aprire.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src');
require(join(SRC, 'main', 'services', 'loader.js'));
const S = require(join(SRC, 'main', 'services', 'wifiSistema.js'));
const C = require(join(SRC, 'main', 'services', 'comandiSistema.js'));

const righe = (l) => C.leggiUscita(l.join('\n'));
// La strada vera del comando, col computer finto: legge, ordina e scrive la frase per il modello.
async function detto(letto) {
  C._perProve.usaComputer({ async wifiElenco() { return letto; } });
  try { return C.perModello(await C.comanda({ cosa: 'wifi', elenca: true })); } finally { C._perProve.usaComputer(null); }
}
const mac = (corrente, altre) => ['FILO:acceso=1', 'FILO:blocco=reti', '| Preferred networks on en0:', '| \tCasa', 'FILO:blocco=scansione',
  `| ${JSON.stringify({ SPAirPortDataType: [{ spairport_airport_interfaces: [{ spairport_current_network_information: corrente, spairport_airport_other_local_wireless_networks: altre }] }] })}`];
const punto = (nome, dbm, canale) => ({ _name: nome, spairport_signal_noise: `${dbm} dBm / -92 dBm`, spairport_network_channel: canale });

test('r1 Linux: collegato ai 5 GHz deboli, il segnale detto è quello del punto in uso, non dei 2,4 GHz della stessa rete', async () => {
  const testo = await detto(S.interpretaWifiElenco(righe(['FILO:acceso=1', 'FILO:blocco=reti', '| 802-11-wireless:u-1:yes:Casa',
    'FILO:blocco=vicine', '| Casa:25:WPA2:5180 MHz:yes', '| Casa:90:WPA2:2437 MHz:no', 'FILO:blocco=ssid', '| u-1:Casa']), 'linux'));
  expect(testo).toContain('adesso a 5 GHz');
  expect(testo).toMatch(/25%/);
});

test('r1 Mac: lo stesso, col segnale in dBm', async () => {
  const testo = await detto(S.interpretaWifiElenco(righe(mac(punto('Casa', -85, '36 (5GHz, 80MHz)'), [punto('Casa', -50, '6 (2GHz, 20MHz)')])), 'darwin'));
  expect(testo).toContain('adesso a 5 GHz');
  expect(testo).toMatch(/30%/);
});

test('r2 Mac senza il permesso della posizione: il modello sa che segnale e banda non si sono potuti leggere', async () => {
  const testo = await detto(S.interpretaWifiElenco(righe(mac(punto('<redacted>', -60, '36 (5GHz, 80MHz)'), [punto('<redacted>', -50, '6 (2GHz, 20MHz)')])), 'darwin'));
  expect(testo).toMatch(/posizione|non (?:si )?(?:sono|è|ha|so|hanno)|non lett/i);
});

test('r2 Windows che dà i nomi salvati ma non le reti in vista: il modello sa che mancano', async () => {
  const testo = await detto(S.elencoWifiWindows({ codice: 0, interfacce: 1, reti: ['Casa', 'Ufficio'], attuale: null, mhz: 0 }));
  expect(testo).toMatch(/posizione|non (?:si )?(?:sono|è|ha|so|hanno)|non lett/i);
});
