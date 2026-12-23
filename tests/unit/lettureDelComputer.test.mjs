// #3234 — quello che Filo legge del computer dopo l'OK dell'utente (reti, dispositivi, finestre) arriva al modello, con
// segnale e banda delle reti, letti sui tre sistemi dalle loro uscite.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
require(join(SRC, 'main', 'services', 'loader.js'));
const O = require(join(SRC, 'main', 'services', 'osservazioniPerModello.js'));
const W = require(join(SRC, 'main', 'services', 'retiWifi.js'));
const S = require(join(SRC, 'main', 'services', 'wifiSistema.js'));
const C = require(join(SRC, 'main', 'services', 'comandiSistema.js'));
const SIS = globalThis.SN_SISTEMA;

const confermata = (type, richiesta, output) => ({ type, ...richiesta, _confirmed: true, _executed: true,
  _richiestaSistema: { cosa: type.toLowerCase(), ...richiesta }, _output: output });
const wifi = (letto) => {
  const { elenco, nuove } = W.componi(letto.reti, letto.scansione, { acceso: letto.acceso });
  return { ok: true, cosa: 'wifi', elenco, nuove, acceso: letto.acceso, attuale: letto.attuale };
};

test('«elenca» confermato: il modello legge le reti e i dispositivi, non «cambiato»', () => {
  const reti = O.observationsForPrompt([confermata('WIFI', { elenca: true }, { ok: true, cosa: 'wifi',
    elenco: [{ nome: 'Casa', attiva: true }], nuove: [{ nome: 'Vicino', nuova: true, protetta: true }] })]);
  assert.match(reti, /- Casa \(collegato\)/);
  assert.match(reti, /- Vicino \(con password\)/);
  assert.match(reti, /Lette le reti Wi-Fi conosciute e quelle in vista/);
  assert.doesNotMatch(reti, /cambiato/);
  const bt = O.observationsForPrompt([confermata('BLUETOOTH', { elenca: true }, { ok: true, cosa: 'bluetooth', acceso: true,
    elenco: [{ nome: 'Cuffie Sony', collegato: false }] })]);
  assert.match(bt, /- Cuffie Sony/);
  assert.match(bt, /Letti i dispositivi Bluetooth abbinati/);
  assert.doesNotMatch(bt, /cambiato/);
  const nuovi = O.observationsForPrompt([confermata('BLUETOOTH', { cerca: true }, { ok: true, cosa: 'bluetooth', nuovi: [{ nome: 'Cassa JBL' }] })]);
  assert.match(nuovi, /- Cassa JBL/);
});

test('una finestra di un\'altra applicazione letta dopo l\'OK arriva coi suoi controlli; letta senza popup non si ripete', () => {
  const letta = { type: 'USA_COMPUTER', gesto: 'leggi', finestra: 'Appunti',
    _output: { letta: true, finestra: 'Appunti', applicazione: 'Blocco note', albero: 'pulsante «Salva»', totali: 1 } };
  assert.match(O.observationsForPrompt([{ ...letta, _confirmed: true, _executed: true }]), /pulsante «Salva»/);
  assert.equal(O.observationsForPrompt([letta]), '');
  const finestre = { type: 'USA_COMPUTER', gesto: 'finestre', _confirmed: true, _executed: true, _output: { elenco: [{ applicazione: 'Blocco note', titolo: 'Spesa' }] } };
  assert.match(O.observationsForPrompt([finestre]), /Blocco note — Spesa/);
});

test('accendere, spegnere e collegare restano una riga sola: nessun elenco in più', () => {
  const s = O.observationsForPrompt([confermata('WIFI', { acceso: false }, { ok: true, cosa: 'wifi', acceso: false })]);
  assert.match(s, /- Wi-Fi spento/);
  assert.doesNotMatch(s, /Reti Wi-Fi/);
});

test('i nomi delle reti nuove in vista contano come testo di altri, come quelle conosciute', () => {
  assert.deepEqual(SIS.nomiLetti({ elenco: [{ nome: 'Casa' }], nuove: [{ nome: 'Vicino' }] }), ['Casa', 'Vicino']);
});

test('la banda dalla frequenza, e niente fuori dalle tre bande', () => {
  assert.deepEqual([2412, '2484 MHz', '5180 MHz', 5885, 5955, 7115].map(W.bandaDaMhz), ['2,4', '2,4', '5', '5', '6', '6']);
  assert.deepEqual([0, '', undefined, null, 3500, 60480].map(W.bandaDaMhz), [null, null, null, null, null, null]);
});

test('Linux: ogni rete dice su che bande trasmette, coi suoi punti d\'accesso uniti, e la collegata quella in uso', () => {
  const testo = ['FILO:acceso=1', 'FILO:blocco=reti', '| 802-11-wireless:u-1:yes:Casa', '| 802-11-wireless:u-2:no:Ufficio', 'FILO:blocco=vicine',
    '| Casa:70:WPA2:2437 MHz:yes', '| Casa:40:WPA2:5180 MHz:no', '| Bar\\:5G:55:WPA2:5500 MHz:no', '| Vecchia:20:',
    'FILO:blocco=ssid', '| u-1:Casa', '| u-2:Ufficio'].join('\n');
  const frase = C.perModello(wifi(S.interpretaWifiElenco(C.leggiUscita(testo), 'linux')));
  assert.match(frase, /- Casa \(collegato, adesso a 2,4 GHz\) \(segnale 70%, trasmette a 2,4 e 5 GHz\)/);
  assert.match(frase, /- Bar:5G \(segnale 55%, trasmette a 5 GHz\) \(con password\)/);
  assert.match(frase, /- Ufficio \(non in vista\)\n/);
  assert.match(frase, /- Vecchia \(segnale 20%\) \(aperta\)/);
  // Le bande restano anche rileggendo una scansione già ripulita, come fa la home.
  const s = [{ ssid: 'A', segnale: 30, bande: ['5'] }, { ssid: 'A', segnale: 80, bande: ['2,4'] }];
  const una = W.pulisciScansione(s);
  assert.deepEqual(una[0].bande, ['2,4', '5']);
  assert.deepEqual(W.pulisciScansione(una), una);
});

test('Windows: le bande dai punti d\'accesso, dal lettore della home e dallo script; una lettura senza frequenze va come prima', () => {
  const scansione = [{ Ssid: 'Casa', Segnale: 80, Auth: 7, Sicura: true, Profilo: 'Casa', Mhz: '2412,5180,' },
    { Ssid: 'Bar', Segnale: 30, Auth: 1, Sicura: false, Profilo: '', Mhz: null }];
  const lettore = S.elencoWifiWindows({ codice: 0, interfacce: 1, reti: ['Casa'], vicine: ['Casa'], attuale: 'Casa', mhz: 5180, scansione });
  const script = S.interpretaWifiElenco(C.leggiUscita(['FILO:codice=0', 'FILO:interfacce=1', 'FILO:rete=Casa', 'FILO:vicine-lette=1', 'FILO:vicina=Casa',
    ...scansione.map((v) => `FILO:vista=${JSON.stringify(v)}`), 'FILO:attuale=Casa', 'FILO:mhz=5180'].join('\n')), 'win32');
  for (const letto of [lettore, script]) {
    const frase = C.perModello(wifi(letto));
    assert.match(frase, /- Casa \(collegato, adesso a 5 GHz\) \(segnale 80%, trasmette a 2,4 e 5 GHz\)/);
    assert.match(frase, /- Bar \(segnale 30%\) \(aperta\)/);
  }
  const vecchio = S.elencoWifiWindows({ codice: 0, interfacce: 1, reti: ['Casa'], attuale: 'Casa', mhz: 0 });
  assert.match(C.perModello(wifi(vecchio)), /- Casa \(collegato\)\n/);
});

test('Mac: la banda dal canale, scritta per esteso o col solo numero', () => {
  const rete = (nome, canale) => ({ _name: nome, spairport_signal_noise: '-60 dBm / -92 dBm', spairport_network_channel: canale });
  const j = { SPAirPortDataType: [{ spairport_airport_interfaces: [{ spairport_current_network_information: rete('Casa', '36 (5GHz, 80MHz)'),
    spairport_airport_other_local_wireless_networks: [rete('Casa', '6 (2GHz, 20MHz)'), rete('Sei', '37 (6GHz, 160MHz)'), rete('Uno', 11), rete('Due', '149'), rete('Tre', undefined)] }] }] };
  const testo = ['FILO:acceso=1', 'FILO:blocco=reti', '| Preferred networks on en0:', '| \tCasa', 'FILO:blocco=scansione', `| ${JSON.stringify(j)}`].join('\n');
  const letto = wifi(S.interpretaWifiElenco(C.leggiUscita(testo), 'darwin'));
  assert.equal(letto.elenco[0].banda, '5');
  assert.deepEqual(letto.elenco[0].bande, ['2,4', '5']);
  assert.deepEqual(Object.fromEntries(letto.nuove.map((r) => [r.nome, r.bande])), { Sei: ['6'], Uno: ['2,4'], Due: ['5'], Tre: undefined });
});
