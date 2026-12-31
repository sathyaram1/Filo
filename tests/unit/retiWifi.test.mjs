// #2400 — l'app Wi-Fi mostra solo le reti in vista, nell'ordine in cui l'utente le vuole, con un'icona e un nome che si
// capiscono, e si collega anche a una rete nuova con la password: regole di retiWifi.js, letture e script di
// wifiSistema.js (Linux e Mac su una shell vera con programmi finti), porta unica di comandiSistema.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/constants.js');
require('../../src/shared/contenutoEsterno.js');
const V =require('../../src/main/services/dispositiviVicini.js');
const W = require('../../src/main/services/retiWifi.js');
const S = require('../../src/main/services/wifiSistema.js');
const C = require('../../src/main/services/comandiSistema.js');

const ORA = Date.parse('2026-12-09T18:30:00');
const MIN = 60 * 1000;
const GIORNO = 24 * 60 * MIN;
const scan = (ssid, segnale, sicurezza = 'personale') => ({ ssid, segnale, sicurezza });

function archivioVuoto(settings = {}) {
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => settings };
  V._perProve.azzera();
  W._perProve.azzera();
}

test('in cima la collegata, poi le conosciute in vista per probabilità (le prime 5), poi le altre conosciute, le nuove per segnale e «Non in vista»', () => {
  const reti = ['Casa', 'Ufficio', 'Palestra', 'Nonna', 'Bar', 'Biblioteca', 'Treno', 'Albergo'].map((nome) => ({ nome, attiva: nome === 'Palestra' }));
  const storia = {
    Ufficio: { volte: 30, ore: Object.assign(new Array(24).fill(0), { 18: 20 }), ultima: ORA - GIORNO },
    Casa: { volte: 5, ore: Object.assign(new Array(24).fill(0), { 22: 5 }), ultima: ORA - 3 * GIORNO },
  };
  const s = [scan('Casa', 40), scan('Ufficio', 90), scan('Palestra', 60), scan('Nonna', 30), scan('Bar', 20), scan('Biblioteca', 10),
    scan('Treno', 5), scan('Vicino 5G', 80), scan('Vicino', 55, 'aperta'), scan('', 99), scan('Vicino', 30, 'aperta')];
  const { elenco, nuove } = W.componi(reti, s, { storia, ora: ORA });
  assert.deepEqual(elenco.map((r) => [r.nome, r.gruppo]), [
    ['Palestra', 'primi'], ['Ufficio', 'primi'], ['Casa', 'primi'], ['Nonna', 'primi'], ['Bar', 'primi'],
    ['Biblioteca', 'altri'], ['Treno', 'altri'], ['Albergo', 'lontani'],
  ]);
  // Una rete nascosta (senza nome) non si mostra; due voci con lo stesso nome sono una, la più forte.
  assert.deepEqual(nuove.map((r) => [r.nome, r.segnale, r.protetta]), [['Vicino 5G', 80, true], ['Vicino', 55, false]]);
  assert.equal(elenco[0].tacche, 3);
  assert.equal(elenco.find((r) => r.nome === 'Albergo').segnale, undefined, 'una rete non in vista non ha segnale');
});

test('senza scansione nessuna conosciuta è lontana; col Wi-Fi spento niente nuove e niente «Non in vista»', () => {
  const reti = [{ nome: 'Casa', attiva: true }, { nome: 'Albergo' }];
  assert.ok(W.componi(reti, null, { ora: ORA }).elenco.every((r) => r.gruppo !== 'lontani'));
  const spento = W.componi([{ nome: 'Casa' }, { nome: 'Albergo', inVista: false }], [scan('Bar', 50)], { ora: ORA, acceso: false });
  assert.deepEqual(spento.nuove, []);
  assert.ok(spento.elenco.every((r) => r.gruppo !== 'lontani'));
});

test('il posto conta: a parità di storia, prima la rete le cui reti di solito intorno sono in vista adesso', () => {
  const storia = { A: { volte: 4, ultima: ORA - 2 * GIORNO }, B: { volte: 4, ultima: ORA - 2 * GIORNO } };
  const voci = { B: { vicine: { 'Vicino di B': 4, 'Bar di B': 3 } } };
  const s = [scan('A', 70), scan('B', 40), scan('Vicino di B', 30), scan('Bar di B', 20)];
  assert.deepEqual(W.componi([{ nome: 'A' }, { nome: 'B' }], s, { storia, voci, ora: ORA }).elenco.map((r) => r.nome), ['B', 'A']);
  assert.equal(W.posto({ x: 2 }, new Set()), 0);
});

test('la storia ordina le reti: la collegata, poi la più usata a quest\'ora e di recente; una rete rivista dal lettore non conta due volte', async () => {
  archivioVuoto();
  for (let i = 0; i < 3; i += 1) { await V.reteLetta('Ufficio', ORA - (i + 1) * GIORNO); await V.reteLetta(null); }
  await V.reteLetta('Albergo', ORA - 90 * GIORNO);
  await V.reteLetta('Albergo', ORA - 90 * GIORNO + MIN);
  assert.equal((await V.storiaReti()).Albergo.volte, 1);
  const reti = [{ nome: 'Albergo' }, { nome: 'Bar' }, { nome: 'Ufficio' }, { nome: 'Casa', attiva: true }];
  assert.deepEqual((await W.decora({ reti, ora: ORA })).elenco.map((r) => r.nome), ['Casa', 'Ufficio', 'Albergo', 'Bar']);
  archivioVuoto();
});

test('le reti che la scansione non vede vanno fra i lontani, su Windows e su Linux, e le nuove si separano dalle conosciute per SSID', () => {
  const win = S.elencoWifiWindows({
    codice: 0, interfacce: 1, reti: ['Casa', 'Albergo Roma', 'Ufficio'], vicine: ['Casa', 'Ufficio'], attuale: 'Casa',
    scansione: [
      { Ssid: 'Casa', Segnale: 80, Auth: 7, Sicura: true, Profilo: 'Casa' },
      { Ssid: 'Ufficio', Segnale: 40, Auth: 9, Sicura: true, Profilo: 'Ufficio' },
      { Ssid: 'Bar Roma', Segnale: 60, Auth: 1, Sicura: false, Profilo: '' },
      { Ssid: 'Azienda', Segnale: 50, Auth: 6, Sicura: true, Profilo: '' },
    ],
  });
  const w = W.componi(win.reti, win.scansione, { ora: ORA });
  assert.deepEqual(w.elenco.map((r) => [r.nome, r.gruppo]), [['Casa', 'primi'], ['Ufficio', 'primi'], ['Albergo Roma', 'lontani']]);
  assert.deepEqual(w.nuove.map((r) => [r.nome, r.sicurezza]), [['Bar Roma', 'aperta'], ['Azienda', 'aziendale']]);
  assert.equal(w.elenco[1].sicurezza, 'wpa3');
  // Un lettore vecchio che non dice le vicine: nessuna è lontana, e niente nuove.
  const senza = S.elencoWifiWindows({ codice: 0, interfacce: 1, reti: ['Casa', 'Albergo Roma'], attuale: 'Casa' });
  assert.ok(W.componi(senza.reti, senza.scansione, { ora: ORA }).elenco.every((r) => r.gruppo !== 'lontani'));
  // Linux: il nome della connessione può non essere l'SSID; vale l'SSID, e la scansione dice segnale e protezione.
  const testo = [
    'FILO:acceso=1', 'FILO:blocco=reti',
    '| 802-11-wireless:u-1:yes:Casa', '| 802-11-wireless:u-2:no:Albergo', '| 802-11-wireless:u-3:no:Lavoro 1',
    'FILO:blocco=vicine', '| Casa:70:WPA2', '| Ufficio\\:5G:45:WPA1 WPA2', '| Stazione:30:', '| Ditta:20:WPA2 802.1X',
    'FILO:blocco=ssid', '| u-1:Casa', '| u-2:Albergo Roma', '| u-3:Ufficio\\:5G',
  ].join('\n');
  const lin = S.interpretaWifiElenco(C.leggiUscita(testo), 'linux');
  assert.deepEqual(lin.reti.map((r) => [r.nome, r.inVista]), [['Casa', true], ['Albergo', false], ['Lavoro 1', true]]);
  const l = W.componi(lin.reti, lin.scansione, { ora: ORA });
  assert.deepEqual(l.elenco.map((r) => [r.nome, r.gruppo, r.segnale ?? null]), [['Casa', 'primi', 70], ['Lavoro 1', 'primi', 45], ['Albergo', 'lontani', null]]);
  assert.deepEqual(l.nuove.map((r) => [r.nome, r.sicurezza]), [['Stazione', 'aperta'], ['Ditta', 'aziendale']]);
  // Senza scansione (nmcli che non la dà) o con la radio spenta non si sa.
  const cieco = S.interpretaWifiElenco(C.leggiUscita(testo.split('\nFILO:blocco=vicine')[0]), 'linux');
  assert.ok(cieco.reti.every((r) => r.inVista === undefined) && !cieco.scansione);
  const spento = S.interpretaWifiElenco(C.leggiUscita(testo.replace('FILO:acceso=1', 'FILO:acceso=0')), 'linux');
  assert.ok(spento.reti.every((r) => r.inVista === undefined));
});

test('Mac: le reti in vista da system_profiler, senza quelle coi nomi nascosti; la collegata si segna', () => {
  const j = { SPAirPortDataType: [{ spairport_airport_interfaces: [{
    _name: 'en0',
    spairport_current_network_information: { _name: 'Casa', spairport_signal_noise: '-50 dBm / -90 dBm', spairport_security_mode: 'spairport_security_mode_wpa2_personal' },
    spairport_airport_other_local_wireless_networks: [
      { _name: 'Bar', spairport_signal_noise: '-80 dBm / -92 dBm', spairport_security_mode: 'spairport_security_mode_none' },
      { _name: '<redacted>', spairport_signal_noise: '-60 dBm / -92 dBm' },
      { _name: 'Nuova WPA3', spairport_security_mode: 'spairport_security_mode_wpa3_personal' },
    ],
  }] }] };
  const righe = JSON.stringify(j, null, 2).split('\n').map((r) => `| ${r}`);
  const testo = ['FILO:acceso=1', 'FILO:blocco=reti', '| Preferred networks on en0:', '| \tCasa', '| \tAlbergo', 'FILO:blocco=scansione', ...righe].join('\n');
  const r = S.interpretaWifiElenco(C.leggiUscita(testo), 'darwin');
  assert.deepEqual(r.reti, [{ nome: 'Casa', attiva: true }, { nome: 'Albergo', attiva: false }]);
  assert.deepEqual(r.scansione.map((x) => [x.ssid, x.sicurezza]), [['Casa', 'personale'], ['Bar', 'aperta'], ['Nuova WPA3', 'wpa3']]);
  const c = W.componi(r.reti, r.scansione, { ora: ORA });
  assert.deepEqual(c.elenco.map((x) => [x.nome, x.gruppo]), [['Casa', 'primi'], ['Albergo', 'lontani']]);
  assert.equal(W.segnaleDa(-50), 100);
  assert.equal(W.segnaleDa(-80), 40);
  // Senza il permesso della posizione macOS nasconde tutti i nomi: la scansione non dice niente, nessuna è lontana.
  const cieco = { SPAirPortDataType: [{ spairport_airport_interfaces: [{
    _name: 'en0',
    spairport_current_network_information: { _name: '<redacted>', spairport_signal_noise: '-50 dBm / -90 dBm' },
    spairport_airport_other_local_wireless_networks: [{ _name: '<redacted>' }, { _name: '<redacted>' }],
  }] }] };
  const righeCieco = JSON.stringify(cieco, null, 2).split('\n').map((x) => `| ${x}`);
  const rc = S.interpretaWifiElenco(C.leggiUscita(['FILO:acceso=1', 'FILO:blocco=reti', '| Preferred networks on en0:', '| \tCasa', '| \tUfficio', 'FILO:blocco=scansione', ...righeCieco].join('\n')), 'darwin');
  assert.equal(rc.scansione, undefined);
  const cc = W.componi(rc.reti, rc.scansione, { ora: ORA });
  assert.ok(cc.elenco.every((x) => x.gruppo !== 'lontani'), JSON.stringify(cc.elenco));
  assert.deepEqual(cc.nuove, []);
});

test('la rete di un comando: il nome vero esatto prima di quello mostrato, anche se un\'altra rete si chiama come un suo pezzo', () => {
  const { scegliDispositivo } = require('../../src/main/services/nomiDetti.js');
  const elenco = [{ nome: 'TIM-87654321', mostrato: 'TIM' }, { nome: 'TIM-12345678', mostrato: 'Casa' }];
  const nuove = [{ nome: 'Bar Sole', mostrato: 'Bar Sole', nuova: true }];
  const scegli = (chiesto, o = {}) => S.scegliRete(chiesto, elenco, nuove, { scegliDispositivo, ...o });
  assert.equal(scegli('TIM-12345678').d.nome, 'TIM-12345678');
  assert.equal(scegli('TIM-12345678', { dimentica: true }).d.nome, 'TIM-12345678');
  assert.equal(scegli('casa').d.nome, 'TIM-12345678', 'a parole vale il nome della home');
  assert.equal(scegli('Bar Sole').d.nome, 'Bar Sole');
  assert.equal(scegli('Bar Sole', { dimentica: true }).d, undefined, 'una nuova non si dimentica');
});

test('i nomi: quello dato dall\'utente vince, poi quello del modello, poi il vero; due nomi uguali si distinguono', () => {
  const reti = [{ nome: 'TIM-1234' }, { nome: 'TIM-1234_5G' }, { nome: 'FASTWEB-1' }, { nome: 'iPhone di Marco' }, { nome: 'Frecciarossa' }];
  const voci = { 'TIM-1234': { modello: { nome: 'Casa', icona: 'casa' } }, 'TIM-1234_5G': { modello: { nome: 'Casa', icona: 'casa' } }, 'FASTWEB-1': { modello: { nome: 'Ufficio', icona: 'ufficio' } } };
  const { elenco } = W.componi(reti, null, { voci, nomiUtente: { 'FASTWEB-1': 'Lavoro' }, ora: ORA });
  const per = Object.fromEntries(elenco.map((r) => [r.nome, r]));
  assert.equal(per['TIM-1234'].mostrato, 'Casa');
  assert.equal(per['TIM-1234_5G'].mostrato, 'Casa 5G');
  assert.equal(per['FASTWEB-1'].mostrato, 'Lavoro');
  assert.equal(per['FASTWEB-1'].nomeDato, true);
  assert.equal(per['TIM-1234'].icona, 'casa');
  // Senza modello: il nome vero, e l'icona che il nome dice da sé.
  assert.equal(per['iPhone di Marco'].mostrato, 'iPhone di Marco');
  assert.equal(per['iPhone di Marco'].icona, 'hotspot');
  assert.equal(per.Frecciarossa.icona, 'viaggio');
  assert.equal(W.iconaDaNome('Hotel Sole Guest'), 'pubblico');
  assert.equal(W.iconaDaNome('TIM-1234'), 'altro');
  // La regola è quella dei dispositivi Bluetooth: un nome dato uguale al nome vero di un'altra rete fa distinguere l'altra.
  const due = W.componi([{ nome: 'Casa' }, { nome: 'TIM-9' }], null, { nomiUtente: { 'TIM-9': 'Casa' }, ora: ORA }).elenco;
  assert.deepEqual(due.map((r) => [r.nome, r.mostrato]).sort(), [['Casa', 'Casa B'], ['TIM-9', 'Casa']]);
  const bt = V.nomiMostrati([{ indirizzo: 'aa', nome: 'Casa' }, { indirizzo: 'bb', nome: 'Cuffie' }], { nomiUtente: { bb: 'Casa' } });
  assert.equal(bt.get('aa').mostrato, 'Casa B');
});

test('il modello: una chiamata per rete (conosciute e le nuove più forti), salvata; una seconda quando la rete è stata usata', async () => {
  archivioVuoto();
  const chiamate = [];
  W.usaModello(async (messaggi) => {
    const dati = messaggi[1].content;
    chiamate.push(dati);
    return /TIM-1234/.test(dati) ? (chiamate.filter((c) => /TIM-1234/.test(c)).length > 1 ? '{"icona":"casa","nome":"Casa"}' : '{"icona":"altro","nome":"TIM"}')
      : '{"icona":"pubblico","nome":"Bar"}';
  });
  const s = Array.from({ length: 12 }, (_, i) => scan(`Nuova ${i}`, 90 - i));
  await W.elencoLetto({ reti: [{ nome: 'TIM-1234', attiva: true }], scansione: [scan('TIM-1234', 80), ...s] });
  await W._perProve.nomina();
  assert.equal(chiamate.length, 1 + W.NUOVE_DA_NOMINARE, 'solo le nuove più forti si nominano');
  assert.ok(chiamate.every((c) => /NOMI_DISPOSITIVI/.test(c)), 'il nome della rete arriva in busta');
  assert.equal(W._perProve.archivio().reti['TIM-1234'].modello.nome, 'TIM');
  await W._perProve.nomina();
  assert.equal(chiamate.length, 1 + W.NUOVE_DA_NOMINARE, 'una rete già nominata non si richiama');
  // Usata qualche volta: il modello la rinomina una volta sola, sapendo quando la usi.
  for (let i = 0; i < W.RINOMINA_DOPO_VOLTE; i += 1) { await V.reteLetta('TIM-1234', ORA - i * GIORNO); await V.reteLetta(null); }
  await W._perProve.nomina();
  assert.equal(W._perProve.archivio().reti['TIM-1234'].modello.nome, 'Casa');
  assert.match(chiamate.at(-1), /collegato 5 volte/);
  await W._perProve.nomina();
  assert.equal(chiamate.filter((c) => /TIM-1234/.test(c)).length, 2);
  W.usaModello(null);
  archivioVuoto();
});

test('il posto si ricorda al collegamento: le reti viste intorno, e se è un giorno feriale o festivo', async () => {
  archivioVuoto();
  await W.elencoLetto({ reti: [{ nome: 'Casa' }], scansione: [scan('Casa', 80), scan('Vicino', 40), scan('Vicino 2', 20)] });
  await W.collegataLetta('Casa', Date.parse('2026-12-12T21:00:00'));
  await W.collegataLetta('Casa', Date.parse('2026-12-12T21:05:00'));
  const v = W._perProve.archivio().reti.Casa;
  assert.deepEqual(v.vicine, { Vicino: 1, 'Vicino 2': 1 });
  assert.equal(v.festivi, 1, 'il sabato conta una volta, e la stessa rete riletta non conta due volte');
  archivioVuoto();
});

test('la richiesta di una rete nuova: la password resta com\'è e non entra nel filo; nome e password validati prima del sistema', () => {
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'wifi', rete: 'Bar', password: ' segreta 1 ' }), { cosa: 'wifi', nome: 'Bar', password: ' segreta 1 ' });
  // La lunghezza la giudica una regola sola, quella che dice il motivo all'utente.
  assert.equal(C.normalizzaRichiesta({ cosa: 'wifi', rete: 'Bar', password: 'x'.repeat(65) }).password, 'x'.repeat(65));
  assert.equal(S.passwordValida('x'.repeat(64), 'personale'), 'lunga');
  assert.equal(S.passwordValida('x'.repeat(65), 'personale'), 'lunga');
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'wifi', rete: 'TIM', rinomina: ' Casa ' }), { cosa: 'wifi', nome: 'TIM', rinomina: 'Casa' });
  assert.equal(S.passwordValida('corta', 'personale'), 'corta');
  assert.equal(S.passwordValida('a'.repeat(64).replace(/a/g, 'f'), 'personale'), null);
  assert.equal(S.passwordValida('', 'aperta'), null);
  const rifiuta = (p, piattaforma = 'linux') => assert.throws(() => C.costruisci('wifi-nuova', p, piattaforma));
  rifiuta({ rete: 'Bar', sicurezza: 'personale', password: '1234' });
  rifiuta({ rete: 'Bar', sicurezza: 'aziendale', password: '12345678' });
  rifiuta({ rete: 'Bar\nx', sicurezza: 'aperta' });
  rifiuta({ rete: 'Bar', sicurezza: 'personale', password: 'a\nbcdefgh' }, 'win32');
  for (const piattaforma of C.PIATTAFORME) {
    const b = C.costruisci('wifi-nuova', { rete: 'Bar "Sole"', sicurezza: 'personale', password: 'pass $(touch x)' }, piattaforma);
    assert.equal(b.script, C.SCRIPT[piattaforma]['wifi-nuova']);
    assert.deepEqual(b.env, { FILO_SIS_RETE: 'Bar "Sole"', FILO_SIS_SICUREZZA: 'personale', FILO_SIS_PAROLA: 'pass $(touch x)' });
    assert.deepEqual(C.costruisci('wifi-nuova', { rete: 'Bar', sicurezza: 'aperta', password: 'ignorata' }, piattaforma).env, { FILO_SIS_RETE: 'Bar', FILO_SIS_SICUREZZA: 'aperta' });
  }
  // Windows: il profilo nuovo porta la password dentro l'XML, escapata; se non si collega si toglie.
  assert.match(S.CS_WLAN, /WlanSetProfile\(h, ref scelta, 0, xml, null, true, IntPtr\.Zero, out motivo\)/);
  assert.match(S.CS_WLAN, /SecurityElement\.Escape\(parola\)/);
  assert.match(S.CS_WLAN, /if \(e\.Codice != 0\) WlanDeleteProfile\(h, ref scelta, ssid, IntPtr\.Zero\)/);
  assert.doesNotMatch(S.CS_WLAN_ELENCO, /WlanSetProfile|WlanConnect/, 'il lettore della home legge soltanto');
  assert.equal(S.sicurezzaWindows(7, true), 'personale');
  assert.equal(S.sicurezzaWindows(1, false), 'aperta');
  assert.equal(S.sicurezzaWindows(1, true), 'wep');
  assert.equal(S.sicurezzaWindows(11, true), 'aziendale');
  // Ogni protezione che la lettura di un sistema può dare, l'elenco la riconosce: la classifica sta in un posto solo.
  const date = [...Array.from({ length: 13 }, (_, a) => [S.sicurezzaWindows(a, false), S.sicurezzaWindows(a, true)]).flat(),
    ...['', '--', 'WPA2', 'WPA3', 'WPA2 WPA3', 'WPA2 802.1X', 'WEP', 'WPA1 WPA2'].map(S.sicurezzaNmcli)].filter((v) => v != null);
  for (const v of date) assert.equal(W.sicurezzaDa(v), v, v);
});

const SENZA_SH = process.platform === 'win32' && 'gli script di Linux e Mac vogliono una shell POSIX';

// Ogni programma finto scrive i suoi argomenti separati da NUL (come in comandiSistema.test.mjs).
function computerFinto(programmi) {
  const dove = cartellaTemporanea('filo-wifi-');
  const bin = join(dove, 'bin');
  const lavoro = join(dove, 'lavoro');
  mkdirSync(bin, { recursive: true });
  mkdirSync(lavoro, { recursive: true });
  for (const [nome, corpo] of Object.entries(programmi)) {
    const f = join(bin, nome);
    writeFileSync(f, `#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done >> "${join(dove, `${nome}.argv`)}"\nprintf '\\n\\0' >> "${join(dove, `${nome}.argv`)}"\n${corpo || ''}\n`);
    chmodSync(f, 0o755);
  }
  const esegui = (comando, p, piattaforma) => {
    const b = C.costruisci(comando, p, piattaforma);
    return execFileSync('/bin/sh', ['-c', b.script], { cwd: lavoro, env: { PATH: `${bin}:/usr/bin:/bin`, TMPDIR: dove, ...b.env }, encoding: 'utf8' });
  };
  const chiamate = (nome) => {
    const f = join(dove, `${nome}.argv`);
    if (!existsSync(f)) return [];
    return readFileSync(f, 'utf8').split('\n\u0000').filter(Boolean).map((c) => c.split('\u0000').filter((x, i, a) => i < a.length - 1 || x));
  };
  return { esegui, chiamate, lavoro, dove };
}

test('Linux: la password di una rete nuova arriva a nmcli in un file, mai fra gli argomenti; se non si collega la rete si toglie', { skip: SENZA_SH }, () => {
  const password = 'Pa$$ "w0rd" `x`';
  const fare = (collega) => computerFinto({
    nmcli: `case "$*" in
  "connection add"*) echo "Connection '$7' (0b9c3f4e-1d2a-4c7e-9f00-123456789abc) successfully added." ;;
  *"connection up uuid"*) F=""; prev=""; for a in "$@"; do [ "$prev" = passwd-file ] && F="$a"; prev="$a"; done; cp "$F" "$(dirname "$F")/visto"; ${collega ? 'touch "$(dirname "$F")/attiva"' : 'echo "Error: Connection activation failed: Secrets were required, but not provided." >&2; exit 4'} ;;
  *"--active"*) [ -e "$TMPDIR/attiva" ] && echo "0b9c3f4e-1d2a-4c7e-9f00-123456789abc" ;;
esac`,
  });
  const ok = fare(true);
  const out = ok.esegui('wifi-nuova', { rete: 'Bar Sole', sicurezza: 'personale', password }, 'linux');
  assert.deepEqual(S.interpretaWifiNuova(C.leggiUscita(out), 'linux', 'Bar Sole'), { ok: true, confermato: true });
  assert.ok(ok.chiamate('nmcli').every((a) => !a.some((x) => x.includes('w0rd'))), 'la password non sta fra gli argomenti');
  assert.equal(readFileSync(join(ok.dove, 'visto'), 'utf8'), `802-11-wireless-security.psk:${password}\n`);
  assert.ok(!readdirSync(ok.dove).some((f) => /^tmp\./.test(f)), 'il file della password si toglie');
  assert.ok(!ok.chiamate('nmcli').some((a) => a[0] === 'connection' && a[1] === 'delete'));
  const no = fare(false);
  const r = S.interpretaWifiNuova(C.leggiUscita(no.esegui('wifi-nuova', { rete: 'Bar Sole', sicurezza: 'personale', password }, 'linux')), 'linux', 'Bar Sole');
  assert.deepEqual(r, { ok: false, errore: 'nuova-non-collegata' });
  assert.ok(no.chiamate('nmcli').some((a) => a.join(' ') === 'connection delete uuid 0b9c3f4e-1d2a-4c7e-9f00-123456789abc'), 'una password sbagliata non resta salvata');
  // Una rete aperta si collega senza file.
  const aperta = fare(true);
  aperta.esegui('wifi-nuova', { rete: 'Stazione', sicurezza: 'aperta' }, 'linux');
  assert.deepEqual(aperta.chiamate('nmcli')[0], ['--wait', '25', 'device', 'wifi', 'connect', 'Stazione']);
});

test('Mac: una rete nuova si collega con networksetup, la password come argomento a parte', { skip: SENZA_SH }, () => {
  const pc = computerFinto({
    networksetup: `case "$1" in
  -listallhardwareports) printf 'Hardware Port: Wi-Fi\\nDevice: en0\\n' ;;
  -getairportnetwork) echo "Current Wi-Fi Network: Bar; touch x" ;;
esac`,
  });
  const out = pc.esegui('wifi-nuova', { rete: 'Bar; touch x', sicurezza: 'personale', password: 'segreta123' }, 'darwin');
  assert.deepEqual(S.interpretaWifiNuova(C.leggiUscita(out), 'darwin', 'Bar; touch x'), { ok: true, confermato: true });
  assert.deepEqual(pc.chiamate('networksetup').find((a) => a[0] === '-setairportnetwork'), ['-setairportnetwork', 'en0', 'Bar; touch x', 'segreta123']);
  assert.deepEqual(readdirSync(pc.lavoro), []);
});

// ── La porta unica, su un computer finto ──

function finto() {
  const s = { chiamate: [], attuale: 'Casa' };
  return {
    s,
    async radio(p) { s.chiamate.push(['radio', p]); return { ok: true, acceso: p.acceso }; },
    async wifiElenco() {
      s.chiamate.push(['wifiElenco']);
      return { ok: true, acceso: true, attuale: s.attuale, reti: [{ nome: 'Casa', attiva: s.attuale === 'Casa' }],
        scansione: [scan('Casa', 80), scan('Bar Sole', 60), scan('Stazione', 50, 'aperta'), scan('Ditta', 40, 'aziendale')] };
    },
    async wifiCollega(p) { s.chiamate.push(['wifiCollega', p]); return { ok: true, confermato: true }; },
    async wifiNuova(p) { s.chiamate.push(['wifiNuova', p]); if (p.password && p.password !== 'giusta123') return { ok: false, errore: 'nuova-non-collegata' }; return { ok: true, confermato: true }; },
    async portale() { s.chiamate.push(['portale']); return 'http://portale.test/accedi'; },
    apriPortale(url) { s.chiamate.push(['apriPortale', url]); return true; },
  };
}

test('collegarsi a una rete nuova: con la password chiede, sbagliata lo dice, giusta si collega; aperta apre la pagina d\'accesso; aziendale no', async () => {
  archivioVuoto();
  const pc = finto();
  const filo = [];
  const A = require('../../src/main/services/accaduti.js');
  const prima = A.comandoSistema;
  A.comandoSistema = (q, r) => filo.push([q, r]);
  C._perProve.usaComputer(pc);
  try {
    const elenco = await C.comanda({ cosa: 'wifi', elenca: true });
    assert.deepEqual(elenco.nuove.map((r) => r.nome), ['Bar Sole', 'Stazione', 'Ditta']);
    const senza = await C.comanda({ cosa: 'wifi', rete: 'Bar Sole' });
    assert.equal(senza.errore, 'serve-password');
    assert.equal(senza.servePassword, true);
    assert.match(C.perModello(senza), /app Wi-Fi della home/);
    const sbagliata = await C.comanda({ cosa: 'wifi', rete: 'Bar Sole', password: 'sbagliata1' });
    assert.equal(sbagliata.errore, 'nuova-non-collegata');
    assert.equal(sbagliata.servePassword, true);
    const giusta = await C.comanda({ cosa: 'wifi', rete: 'bar sole', password: 'giusta123' });
    assert.deepEqual(giusta, { ok: true, cosa: 'wifi', rete: 'Bar Sole', confermato: true, accesoPrima: false, nuova: true });
    assert.deepEqual(pc.s.chiamate.filter((c) => c[0] === 'wifiNuova').at(-1)[1], { rete: 'Bar Sole', password: 'giusta123', sicurezza: 'personale' });
    const aperta = await C.comanda({ cosa: 'wifi', rete: 'Stazione' });
    assert.equal(aperta.portale, 'http://portale.test/accedi');
    assert.deepEqual(pc.s.chiamate.at(-1), ['apriPortale', 'http://portale.test/accedi']);
    assert.match(C.perModello(aperta), /pagina: Filo l'ha aperta in una scheda/);
    const ditta = await C.comanda({ cosa: 'wifi', rete: 'Ditta', password: 'qualsiasi' });
    assert.equal(ditta.errore, 'rete-non-gestita');
    assert.ok(!pc.s.chiamate.some((c) => c[0] === 'wifiNuova' && c[1].rete === 'Ditta'));
    // Dimenticare vale solo per le conosciute.
    assert.equal((await C.comanda({ cosa: 'wifi', rete: 'Stazione', dimentica: true })).errore, 'nessuna-rete');
    // La password non entra nel filo, da nessuna strada.
    assert.ok(filo.length >= 4);
    assert.ok(filo.every(([q]) => !('password' in q)), JSON.stringify(filo.map(([q]) => q)));
    const malformata = await C.comanda({ cosa: 'wifi', rete: 'Bar Sole', password: 'x'.repeat(70) });
    assert.equal(malformata.errore, 'password-non-valida');
    assert.ok(malformata.servePassword, 'la password si riscrive nell\'app, col motivo');
    assert.ok(!('password' in filo.at(-1)[0]));
    // La chat trova anche una rete nuova, col suo nome; la password non passa dalla chat.
    assert.deepEqual(await C.risolviNome({ cosa: 'wifi', rete: 'stazione' }), { nome: 'Stazione', gia: false, nuovo: true });
    assert.deepEqual(await C.risolviNome({ cosa: 'wifi', rete: 'casa' }), { nome: 'Casa', gia: true });
    // Un nome che non si trova fa leggere anche le nuove: l'esito lo segna, dalla chat e dal comando (#3782).
    assert.equal((await C.risolviNome({ cosa: 'wifi', rete: 'frigorifero' })).esito.candidatiNuovi, true);
    assert.equal((await C.comanda({ cosa: 'wifi', rete: 'frigorifero' })).candidatiNuovi, true);
    // Anche dare un nome lascia il segno: nel racconto il nome vero è quello scelto da chi è vicino.
    // Col nome vuoto l'esito è lo stesso, senza scrivere le impostazioni che qui non ci sono.
    const nome = async (rete) => { const r = await C.comanda({ cosa: 'wifi', rete, rinomina: '' }); return [r.ok, r.rinominato, r.nuova]; };
    assert.deepEqual([await nome('Stazione'), await nome('Casa')], [[true, '', true], [true, '', undefined]]);
  } finally {
    C._perProve.usaComputer(null);
    A.comandoSistema = prima;
    archivioVuoto();
  }
});

test('un nome dato a una rete: la riga in chat dice quale rete e come si chiama, e «Annulla» ridà il nome di prima', () => {
  for (const m of ['esitoAzione', 'cambi', 'righeAttivita', 'storage']) require(`../../src/shared/${m}.js`);
  const R = globalThis.SN_RIGHE_ATTIVITA;
  const K = globalThis.SN_CAMBI;
  assert.equal(R.riga({ type: 'WIFI', _output: { ok: true, cosa: 'wifi', rete: 'TIM-1234', rinominato: 'Casa' } }).text, 'Rinominato · TIM-1234 → Casa');
  assert.match(R.riga({ type: 'WIFI', _output: { ok: true, cosa: 'wifi', rete: 'TIM-1234', rinominato: '' } }).text, /Col nome di Filo · TIM-1234/);
  // Anche un dispositivo Bluetooth rinominato si racconta come nome dato, non come «Collegato».
  assert.equal(R.riga({ type: 'BLUETOOTH', _output: { ok: true, cosa: 'bluetooth', dispositivo: 'WH-1000', rinominato: 'Cuffie' } }).text, 'Rinominato · WH-1000 → Cuffie');
  // Il nome sta nelle impostazioni: il registro dei cambi lo vede e l'annullamento tocca solo quella rete.
  const prima = { wifiNomi: { Bar: 'Il bar' } };
  const dopo = { wifiNomi: { Bar: 'Il bar', 'TIM-1234': 'Casa' } };
  const cambi = K.cambiImpostazioni(prima, dopo);
  assert.deepEqual(cambi.map((c) => c.chiave), ['wifiNomi.TIM-1234']);
  assert.ok(K.annullabile({ cambi }));
  assert.match(String(K.fraseCambio(cambi[0])), /TIM-1234.*Casa/);
  assert.deepEqual(K.annulloImpostazioni({ cambi }, dopo, globalThis.SN_STORAGE.REPLACE_KEYS), { wifiNomi: { Bar: 'Il bar' } });
  // Togliere il nome dato si annulla ridando quello di prima.
  const tolto = K.cambiImpostazioni(dopo, prima);
  assert.deepEqual(K.annulloImpostazioni({ cambi: tolto }, prima, globalThis.SN_STORAGE.REPLACE_KEYS), dopo);
});

test('Windows: la home legge le reti prima del clic solo dopo una lettura riuscita, che resta ricordata; Linux sempre, Mac mai', async () => {
  archivioVuoto();
  assert.equal(await C.precaricabile('wifi', 'win32'), false, 'prima: la posizione si chiede solo a un gesto dell\'utente');
  assert.equal(await C.precaricabile('wifi', 'linux'), true);
  assert.equal(await C.precaricabile('wifi', 'darwin'), false);
  await W.segnaLetta();
  assert.equal(await C.precaricabile('wifi', 'win32'), true, 'dopo la prima lettura riuscita: già all\'apertura della home');
  // Ricordata anche al riavvio: l'archivio che si salva la porta con sé.
  const salvato = JSON.parse(JSON.stringify(W._perProve.archivio()));
  assert.equal(salvato.letta, true);
  globalThis.SN_STORAGE = { getRaw: async (k, def) => (k === 'retiWifi' ? salvato : def), setRaw: async () => {}, getSettings: async () => ({}) };
  W._perProve.azzera();
  assert.equal(await C.precaricabile('wifi', 'win32'), true);
  archivioVuoto();
});

test('la pagina d\'accesso: un rimando la apre lì, una pagina diversa da quella attesa apre la prova, la rete libera e la rete muta no', async () => {
  const risposta = (status, corpo = '', location = null) => ({ status, headers: { get: (h) => (h.toLowerCase() === 'location' ? location : null) }, text: async () => corpo });
  const net = (r) => ({ fetch: async (url, opz) => {
    assert.equal(url, S.PROVA_PORTALE);
    assert.equal(opz.redirect, 'manual', 'il rimando si legge, non si segue');
    if (r instanceof Error) throw r;
    return r;
  } });
  const cerca = (r) => S.cercaPortale({ attesaMs: 0, net: net(r) });
  // Il corpo vero della pagina di Firefox a rete libera: un rimando fisso alla guida di Mozilla, non «success».
  assert.equal(await cerca(risposta(200, `${S.CANONICO}\n`)), null, 'rete libera: niente scheda');
  assert.equal(S.CANONICO, '<meta http-equiv="refresh" content="0;url=https://support.mozilla.org/kb/captive-portal"/>');
  assert.equal(await cerca(risposta(200, 'success\n')), S.PROVA_PORTALE, 'una pagina diversa da quella fissa è la rete che risponde');
  assert.equal(await cerca(risposta(302, '', 'https://accedi.hotel.test/login?x=1')), 'https://accedi.hotel.test/login?x=1');
  assert.equal(await cerca(risposta(302, '', '/entra')), 'http://detectportal.firefox.com/entra', 'un rimando relativo si completa');
  assert.equal(await cerca(risposta(302, '', 'javascript:alert(1)')), S.PROVA_PORTALE, 'un rimando che non è una pagina web apre la prova, che la rete rimanda da sé');
  assert.equal(await cerca(risposta(200, '<html>Benvenuto sul treno</html>')), S.PROVA_PORTALE, 'la rete risponde al posto della prova');
  assert.equal(await cerca(risposta(511, 'success')), S.PROVA_PORTALE);
  assert.equal(await cerca(new Error('ERR_INTERNET_DISCONNECTED')), null, 'senza rete non si apre niente');
});
