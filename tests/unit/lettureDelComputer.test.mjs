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
const L = require(join(SRC, 'main', 'services', 'statoSistema.js'));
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

// La strada vera del comando, col computer finto: legge, ordina e scrive la frase per il modello.
async function detto(letto, q = { cosa: 'wifi', elenca: true }) {
  C._perProve.usaComputer({ async wifiElenco() { return letto; }, async btElenco() { return letto; } });
  try { return C.perModello(await C.comanda(q)); } finally { C._perProve.usaComputer(null); }
}
const linux = (vicine, altro = {}) => S.interpretaWifiElenco(Object.assign(C.leggiUscita(['FILO:acceso=1', 'FILO:blocco=reti', '| 802-11-wireless:u-1:yes:Casa',
  ...(vicine ? ['FILO:blocco=vicine', ...vicine.map((v) => `| ${v}`), 'FILO:blocco=ssid', '| u-1:Casa'] : [])].join('\n')), altro), 'linux');
const mac = (corrente, altre) => S.interpretaWifiElenco(C.leggiUscita(['FILO:acceso=1', 'FILO:blocco=reti', '| Preferred networks on en0:', '| \tCasa', 'FILO:blocco=scansione',
  `| ${JSON.stringify({ SPAirPortDataType: [{ spairport_airport_interfaces: [{ spairport_current_network_information: corrente, spairport_airport_other_local_wireless_networks: altre }] }] })}`].join('\n')), 'darwin');
const punto = (nome, dbm, canale) => ({ _name: nome, spairport_signal_noise: `${dbm} dBm / -92 dBm`, spairport_network_channel: canale });

test('con lo stesso nome su due bande, il segnale detto è quello del punto a cui si è collegati, non del più forte', async () => {
  const atteso = (n) => new RegExp(`- Casa \\(collegato, adesso a 5 GHz\\) \\(segnale ${n}%, trasmette a 2,4 e 5 GHz\\)`);
  assert.match(await detto(linux(['Casa:25:WPA2:5180 MHz:yes', 'Casa:90:WPA2:2437 MHz:no'])), atteso(25));
  assert.match(await detto(linux(['Casa:90:WPA2:2437 MHz:no', 'Casa:25:WPA2:5180 MHz:yes'])), atteso(25), 'in qualunque ordine arrivino');
  assert.match(await detto(mac(punto('Casa', -85, '36 (5GHz, 80MHz)'), [punto('Casa', -50, '6 (2GHz, 20MHz)')])), atteso(30));
  const windows = { codice: 0, interfacce: 1, reti: ['Casa'], vicine: ['Casa'], attuale: 'Casa', mhz: 5180, segnale: 25,
    scansione: [{ Ssid: 'Casa', Segnale: 90, Auth: 7, Sicura: true, Profilo: 'Casa', Mhz: '2412,5180,' }] };
  assert.match(await detto(S.elencoWifiWindows(windows)), atteso(25));
  const una = W.pulisciScansione([{ ssid: 'A', segnale: 30, inUso: true }, { ssid: 'A', segnale: 80 }]);
  assert.equal(una[0].segnale, 30);
  assert.deepEqual(W.pulisciScansione(una), una);
});

test('quando le reti in vista non si leggono il modello sa che mancano e perché, e non conclude che i 5 GHz non ci sono', async () => {
  const nonSiSa = /Se ce n'è una a 5 GHz non si sa/;
  const nascosti = await detto(mac(punto('<redacted>', -60, '36 (5GHz, 80MHz)'), [punto('<redacted>', -50, '6 (2GHz, 20MHz)')]));
  assert.match(nascosti, /macOS nasconde i nomi/);
  assert.match(nascosti, nonSiSa);
  assert.match(nascosti, /collegato a una rete di cui il sistema nasconde il nome: adesso a 5 GHz, segnale 80%/);
  const windows = (visto) => detto(S.elencoWifiWindows({ codice: 0, interfacce: 1, reti: ['Casa'], attuale: null, mhz: 0, visto }));
  assert.match(await windows(5), /permesso della posizione\. Si concede in Impostazioni/);
  assert.match(await windows(-2144067582), /il Wi-Fi è spento/);
  for (const v of [31, 0, undefined]) assert.match(await windows(v), /il sistema non le ha date/);
  assert.match(await detto(linux(null)), nonSiSa);
  const ferma = await detto(linux(null, { tempoScaduto: true }));
  assert.match(ferma, /La lettura si è fermata prima della fine: ne può mancare qualcuna\./);
  assert.match(await detto({ ok: true, acceso: true, parziale: true, dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] },
    { cosa: 'bluetooth', elenca: true }), /ne può mancare qualcuno\./);
  assert.match(await detto(linux(['Casa:70:WPA2::yes'])), /Dove la banda manca, il sistema non l'ha detta/);
  const intera = await detto(linux(['Casa:70:WPA2:5180 MHz:yes']));
  assert.doesNotMatch(intera, /non si sa|mancare|manca/);
});

// Le prove di sopra partono da un'uscita già scritta: qui si guarda che gli script le frequenze e il punto in uso li chiedano.
test('gli script chiedono al sistema la frequenza, il punto in uso e il suo segnale', () => {
  const s = S.script({ PS_INIZIO: '', SH_INIZIO: '', psCompila: (x) => x });
  assert.match(s.linux['wifi-elenco'], /nmcli -t -f SSID,SIGNAL,SECURITY,FREQ,ACTIVE device wifi list/, 'nell\'ordine in cui si rileggono');
  assert.match(s.darwin['wifi-elenco'], /system_profiler SPAirPortDataType -json/);
  for (const cs of [S.CS_WLAN, S.CS_WLAN_ELENCO]) {
    assert.match(cs, /List<Vista> viste = Vede\(h, id, e\);\s+if \(viste != null\) \{\s+Frequenze\(h, id, viste, bssid, e\);/);
    assert.match(cs, /WlanGetNetworkBssList\(h, ref id, IntPtr\.Zero, 3, false, IntPtr\.Zero, out elenco\)/);
    assert.match(cs, /int mhz = Marshal\.ReadInt32\(p, 92\) \/ 1000;/);
    assert.match(cs, /e\.Mhz = mhz; e\.Segnale = Marshal\.ReadInt32\(p, 60\);/);
    assert.match(cs, /Marshal\.Copy\(Sposta\(dati, 560\), bssid, 0, 6\)/);
    assert.match(cs, /if \(c != 0\) \{ e\.Visto = c; return null; \}/);
  }
  for (const k of ['mhz', 'segnale', 'visto']) {
    const campo = `${k[0].toUpperCase()}${k.slice(1)}`;
    assert.ok(s.win32['wifi-elenco'].includes(`Dice '${k}' $e.${campo}`), `lo script passa ${k}`);
    assert.ok(L.SCRIPT_WINDOWS.includes(`$r.${k} = $w.${campo}`), `il lettore della home passa ${k}`);
  }
});

test('la ricevuta della conferma e il diario raccontano la stessa lettura con la stessa frase', () => {
  for (const [type, richiesta, output] of [['WIFI', { elenca: true }, { ok: true, cosa: 'wifi', elenco: [{ nome: 'Casa' }] }],
    ['BLUETOOTH', { elenca: true }, { ok: true, cosa: 'bluetooth', elenco: [{ nome: 'Cuffie' }] }],
    ['BLUETOOTH', { cerca: true }, { ok: true, cosa: 'bluetooth', nuovi: [] }]]) {
    const a = confermata(type, richiesta, output);
    const ricevuta = globalThis.SN_ACTION_LEVELS.describeDone(a);
    assert.ok(ricevuta && globalThis.SN_RIGHE_ATTIVITA.riga(a).text.startsWith(ricevuta), `${type}: «${globalThis.SN_RIGHE_ATTIVITA.riga(a).text}» e «${ricevuta}»`);
  }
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
