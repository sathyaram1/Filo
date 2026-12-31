// #2396 — i dispositivi Bluetooth mai abbinati: chi è nuovo e in che ordine (dispositiviVicini.js), come si leggono le
// ricerche dei tre sistemi, e l'abbinamento con un finto sistema che chiede il codice (bluetoothNuovi.js).
// Che gli script funzionino su un computer vero lo dice il report: qui non c'è un Bluetooth.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'sistema']) require(`../../src/shared/${m}.js`);
const C = require('../../src/main/services/comandiSistema.js');
const N = require('../../src/main/services/bluetoothNuovi.js');
const V = require('../../src/main/services/dispositiviVicini.js');

const d = (indirizzo, nome, altro = {}) => ({ indirizzo, nome, le: false, ...altro });

test('nuovi: fuori gli abbinati (in qualunque forma d\'indirizzo), gli LE senza nome o che non si collegano, un indirizzo una volta', () => {
  const trovati = [
    d('0011223344aa', 'Cuffie già abbinate'),
    d('aabbccddeeff', 'Cassa JBL Go'),
    d('112233445566', '', { le: true }),
    d('223344556677', 'Sensore', { le: true, collegabile: false }),
    d('334455667788', 'Orologio', { le: true, collegabile: true }),
    d('445566778899', ''),
    d('445566778899', 'Tastiera K380'),
    d('5566778899aa', 'Doppione'),
    d('5566778899aa', ''),
    d('xyz', 'Indirizzo rotto'),
  ];
  const out = V.separaNuovi(trovati, [{ indirizzo: '00:11:22:33:44:AA' }]);
  assert.deepEqual(out.map((x) => x.indirizzo), ['aabbccddeeff', '334455667788', '445566778899', '5566778899aa']);
  // Fra due righe dello stesso indirizzo vince quella che dice il nome.
  assert.equal(out.find((x) => x.indirizzo === '445566778899').nome, 'Tastiera K380');
  assert.equal(out.find((x) => x.indirizzo === '5566778899aa').nome, 'Doppione');
  assert.deepEqual(V.separaNuovi(null), []);
});

test('ordine dei nuovi: chi dice il nome prima, poi il segnale più forte (il più vicino), poi il nome', () => {
  const out = V.ordinaNuovi([
    d('a', 'Zeta', { segnale: -80 }),
    d('b', 'Dispositivo Bluetooth BB', { senzaNome: true, segnale: -30 }),
    d('c', 'Alfa'),
    d('e', 'Cuffie', { segnale: -45 }),
    d('f', 'Beta'),
  ]);
  assert.deepEqual(out.map((x) => x.indirizzo), ['e', 'a', 'c', 'f', 'b']);
});

// Come Dice dello script: ogni carattere oltre l'ASCII, e la barra rovescia, esce come \uXXXX.
const dice = (s) => s.replace(/[^ -~]|\\/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

test('la ricerca di Windows: una riga JSON per dispositivo, indirizzi validi, e una ricerca fermata a metà vale', () => {
  const testo = [
    'FILO:acceso=1',
    `FILO:trovato=${dice(JSON.stringify({ indirizzo: 'aabbccddeeff', nome: 'Cassa è "x"', le: false, segnale: -50, classe: 0x240404, collegabile: null }))}`,
    `FILO:trovato=${JSON.stringify({ indirizzo: 'zz', nome: 'Rotto' })}`,
    'FILO:trovato={non json',
    '| FILO:trovato={"indirizzo":"001122334455","nome":"finto"}',
  ].join('\n');
  const u = C.leggiUscita(testo);
  u.tempoScaduto = true;
  const r = N.interpretaCerca(u, 'win32');
  assert.equal(r.ok, true);
  assert.equal(r.parziale, true);
  assert.deepEqual(r.dispositivi, [{ indirizzo: 'aabbccddeeff', nome: 'Cassa è "x"', le: false, segnale: -50, classe: 0x240404 }]);
  assert.deepEqual(N.interpretaCerca(C.leggiUscita('FILO:acceso=0'), 'win32'), { ok: true, acceso: false, dispositivi: [] });
  assert.deepEqual(N.interpretaCerca(C.leggiUscita('FILO:errore=nessuna-radio'), 'win32'), { ok: false, errore: 'nessuna-radio' });
});

test('la ricerca di Linux: il nome è «Name:» (l\'Alias senza nome è l\'indirizzo), il segnale, la classe e l\'icona di BlueZ', () => {
  const testo = [
    'FILO:acceso=1',
    'FILO:trovato=AA:BB:CC:DD:EE:FF',
    '| \tName: Cassa Trevi',
    '| \tClass: 0x240414',
    '| \tIcon: audio-card',
    '| \tRSSI: 0xffffffc4 (-60)',
    'FILO:trovato=11:22:33:44:55:66',
    '| \tAddressType: random',
    '| \tRSSI: -70',
  ].join('\n');
  const r = N.interpretaCerca(C.leggiUscita(testo), 'linux');
  assert.deepEqual(r.dispositivi, [
    { indirizzo: 'AA:BB:CC:DD:EE:FF', nome: 'Cassa Trevi', le: false, segnale: -60, classe: 0x240414, iconaSistema: 'audio-card' },
    { indirizzo: '11:22:33:44:55:66', nome: '', le: true, segnale: -70 },
  ]);
});

test('la ricerca di Mac: i trovati di blueutil meno gli abbinati, e senza blueutil il rimando alle impostazioni', () => {
  const testo = [
    'FILO:uscita=0', 'FILO:acceso=1',
    'FILO:blocco=trovati',
    `| ${JSON.stringify([{ address: 'aa-bb-cc-dd-ee-ff', name: 'Cassa' }, { address: '00-11-22-33-44-55', name: 'Già mia' }])}`,
    'FILO:blocco=abbinati',
    `| ${JSON.stringify([{ address: '00-11-22-33-44-55', name: 'Già mia' }])}`,
  ].join('\n');
  const r = N.interpretaCerca(C.leggiUscita(testo), 'darwin');
  assert.deepEqual(r.dispositivi, [{ indirizzo: 'aa-bb-cc-dd-ee-ff', nome: 'Cassa', le: false }]);
  const manca = N.interpretaCerca(C.leggiUscita('FILO:errore=manca-blueutil'), 'darwin');
  const s = C.spiega(manca.errore, { cosa: 'bluetooth', cerca: true, piattaforma: 'darwin' });
  assert.match(s.dove, /impostazioni Bluetooth del Mac/);
  assert.equal(s.apri, 'mac-bluetooth-dispositivi');
});

test('bluetoothctl: le richieste dell\'agente si riconoscono solo a inizio riga, anche colorate', () => {
  assert.deepEqual(N.richiestaAgente('[agent] Confirm passkey 012345 (yes/no): '), { tipo: 'ConfirmPinMatch', pin: '012345' });
  assert.deepEqual(N.richiestaAgente('\u001b[0;94m[agent]\u001b[0m Enter PIN code: '), { tipo: 'ProvidePin', pin: '' });
  assert.deepEqual(N.richiestaAgente('[agent] Enter passkey (number in 0-999999): '), { tipo: 'ProvidePin', pin: '' });
  assert.deepEqual(N.richiestaAgente('[agent] Passkey: 123456'), { tipo: 'DisplayPin', pin: '123456' });
  assert.deepEqual(N.richiestaAgente('[agent] Authorize service 0000110d (yes/no): '), { tipo: 'ConfirmOnly', pin: '' });
  // Il nome di un dispositivo che finge una richiesta resta un nome.
  assert.equal(N.richiestaAgente('[CHG] Device AA:BB:CC:DD:EE:FF Name: [agent] Confirm passkey 999999'), null);
  assert.equal(N.richiestaAgente('Pairing successful'), null);
});

test('esito dell\'abbinamento: abbinato, rifiutato dall\'utente, senza risposta, o non riuscito', () => {
  const u = (t) => C.leggiUscita(t);
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=Paired'), 'win32'), { ok: true });
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=AlreadyPaired'), 'win32'), { ok: true });
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=RejectedByHandler'), 'win32', { annullato: true }), { ok: false, errore: 'abbina-annullato' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=RejectedByHandler'), 'win32', { annullato: true, scaduto: true }), { ok: false, errore: 'abbina-senza-risposta' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=AuthenticationTimeout'), 'win32'), { ok: false, errore: 'bt-non-abbinato' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:stato=AccessDenied'), 'win32'), { ok: false, errore: 'abbina-negato' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:pronto=1\nFILO:abbinato=1'), 'linux'), { ok: true });
  assert.deepEqual(N.interpretaAbbina(u('FILO:abbinato=0'), 'linux', { annullato: true }), { ok: false, errore: 'abbina-annullato' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:abbinato=0'), 'darwin'), { ok: false, errore: 'bt-non-abbinato' });
  assert.deepEqual(N.interpretaAbbina(u('FILO:errore=manca-bluetoothctl'), 'linux'), { ok: false, errore: 'manca-bluetoothctl' });
});

test('richieste: «cerca» e «abbina» si capiscono dalla chat e dai tasti, e gli script prendono l\'indirizzo solo dall\'ambiente', () => {
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', cerca: 'sì' }), { cosa: 'bluetooth', cerca: true });
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'Cassa', abbina: true }), { cosa: 'bluetooth', nome: 'Cassa', abbina: true });
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', indirizzo: 'aabbccddeeff', abbina: true }), { cosa: 'bluetooth', nome: '', indirizzo: 'aabbccddeeff', abbina: true });
  // Il Wi-Fi non cerca né abbina.
  assert.ok(C.normalizzaRichiesta({ cosa: 'wifi', cerca: true }).errore);
  assert.deepEqual(C.costruisci('bt-abbina', { indirizzo: 'aabbccddeeff', le: true }, 'win32').env, { FILO_SIS_INDIRIZZO: 'aabbccddeeff', FILO_SIS_LE: '1' });
  assert.deepEqual(C.costruisci('bt-abbina', { indirizzo: 'AA:BB:CC:DD:EE:FF', le: true }, 'linux').env, { FILO_SIS_INDIRIZZO: 'AA:BB:CC:DD:EE:FF' });
  assert.throws(() => C.costruisci('bt-abbina', { indirizzo: 'AA:BB; rm -rf /' }, 'linux'));
  assert.throws(() => C.costruisci('bt-abbina', { indirizzo: 'aabbccddeeff', le: 'sì' }, 'win32'));
  for (const p of ['win32', 'linux', 'darwin']) {
    assert.ok(C.SCRIPT[p]['bt-cerca'] && C.SCRIPT[p]['bt-abbina'], `${p}: manca uno script dei nuovi`);
    assert.equal(C.costruisci('bt-cerca', {}, p).script, C.SCRIPT[p]['bt-cerca']);
  }
  // Su Linux le parole di bluetoothctl (con i nomi scelti da altri) vanno su stderr: su stdout scrive solo Filo.
  assert.match(C.SCRIPT.linux['bt-abbina'], /bluetoothctl >&2 2>\/dev\/null/);
  assert.match(C.SCRIPT.linux['bt-abbina'], /grep -q '\^\[\[:space:\]\]\*Paired: yes\$'/);
  // Windows: il gestore del codice non referenzia WinRT (compila col PowerShell 5.1 di serie) e aspetta la risposta su stdin.
  assert.doesNotMatch(N.CS_ASCOLTO, /using Windows\./);
  assert.match(C.SCRIPT.win32['bt-abbina'], /\[Console\]::In\.ReadLine\(\)/);
});

// ── Il flusso, con un sistema finto ──

function finto({ trovati, abbinati = [], chiede = null, esito = { ok: true } } = {}) {
  const chiamate = [];
  const computer = {
    async btCerca() { chiamate.push(['btCerca']); return { ok: true, acceso: true, dispositivi: trovati.map((x) => ({ ...x })) }; },
    async btElenco() { return { ok: true, acceso: true, dispositivi: abbinati }; },
    async btAbbina(p, { chiedi }) {
      chiamate.push(['btAbbina', p]);
      if (chiede) {
        const r = await chiedi(chiede);
        chiamate.push(['risposta', r]);
        if (!r.si) return { ok: false, errore: r.scaduto ? 'abbina-senza-risposta' : 'abbina-annullato' };
      }
      return esito;
    },
    async btCollega(p) { chiamate.push(['btCollega', p]); return { ok: true, collegato: true }; },
  };
  const aiuti = {
    computer,
    fallito: (errore, contesto) => ({ ok: false, cosa: 'bluetooth', ...C.spiega(errore, contesto) }),
    annunciaCambio: () => {},
    rifinisci: C.rifinisciDispositivi,
    normalizzaIndirizzo: (x) => C.normalizzaIndirizzo(x, 'win32'),
    scegliDispositivo: C.scegliDispositivo,
  };
  return { aiuti, chiamate };
}

function preparaArchivio(t) {
  const prima = globalThis.SN_STORAGE;
  globalThis.SN_STORAGE = { getRaw: async () => null, setRaw: async () => {}, getSettings: async () => ({}) };
  V._perProve.azzera();
  N._perProve.azzera();
  const annunci = [];
  N._perProve.usaAnnuncio((x) => annunci.push(x));
  t.after(() => { globalThis.SN_STORAGE = prima; N._perProve.usaAnnuncio(null); N._perProve.azzera(); V._perProve.azzera(); });
  return annunci;
}

test('cerca: i nuovi senza gli abbinati, ordinati, con nome e icona; abbina per nome, chiede il codice alla home e collega', async (t) => {
  const annunci = preparaArchivio(t);
  const { aiuti, chiamate } = finto({
    trovati: [d('0011223344aa', 'Già mia'), d('aabbccddeeff', 'JBL Go 3', { segnale: -70, classe: 0x240414 }), d('ffeeddccbbaa', 'WH-1000XM4', { segnale: -40, classe: 0x240404 })],
    abbinati: [d('0011223344aa', 'Già mia')],
    chiede: { tipo: 'ConfirmPinMatch', pin: '123456' },
  });
  const r = await N.cerca({ cosa: 'bluetooth', cerca: true }, aiuti);
  assert.equal(r.ok, true);
  assert.deepEqual(r.nuovi.map((x) => [x.nome, x.icona, x.nuovo]), [['WH-1000XM4', 'cuffie', true], ['JBL Go 3', 'cassaPiccola', true]]);
  // La home risponde «sì» al codice che le arriva.
  const abbinata = N.abbina({ cosa: 'bluetooth', nome: 'jbl go', abbina: true }, aiuti);
  await new Promise((res) => setTimeout(res, 20));
  const domanda = annunci.find((a) => a.fase === 'chiede');
  assert.ok(domanda, 'la domanda del codice non è arrivata alla home');
  assert.deepEqual([domanda.tipo, domanda.pin, domanda.nome], ['ConfirmPinMatch', '123456', 'JBL Go 3']);
  // Una risposta per un altro giro non vale.
  assert.equal(N.risposta({ giro: 'altro', si: true }).ok, false);
  assert.equal(N.risposta({ giro: domanda.giro, si: true }).ok, true);
  const esito = await abbinata;
  assert.equal(esito.ok, true);
  assert.equal(esito.abbinato, true);
  assert.equal(esito.collegato, true);
  assert.equal(esito.indirizzo, 'aabbccddeeff');
  assert.deepEqual(chiamate.find((c) => c[0] === 'btAbbina')[1], { indirizzo: 'aabbccddeeff', le: false });
  assert.deepEqual(chiamate.find((c) => c[0] === 'btCollega')[1], { indirizzo: 'aabbccddeeff', collega: true });
  assert.ok(annunci.some((a) => a.fase === 'fine' && a.ok === true));
  // Abbinato, non è più fra i nuovi da abbinare.
  const t2 = await N.trovaNuovo({ indirizzo: 'aabbccddeeff' }, aiuti);
  assert.equal(t2.d, undefined);
});

test('abbina: il «no» dell\'utente annulla, un codice scritto male non vale, e un nome che non c\'è dice i nuovi in vista', async (t) => {
  const annunci = preparaArchivio(t);
  const { aiuti } = finto({ trovati: [d('aabbccddeeff', 'Tastiera K380')], chiede: { tipo: 'ProvidePin', pin: '' } });
  const p = N.abbina({ cosa: 'bluetooth', nome: 'tastiera', abbina: true }, aiuti);
  await new Promise((res) => setTimeout(res, 20));
  const domanda = annunci.find((a) => a.fase === 'chiede');
  assert.equal(N.risposta({ giro: domanda.giro, si: true, pin: '12 34; x' }).ok, false);
  assert.equal(N.risposta({ giro: domanda.giro, si: false }).ok, true);
  const r = await p;
  assert.equal(r.ok, false);
  assert.equal(r.errore, 'abbina-annullato');
  assert.match(r.frase, /annullato/);
  const nessuno = await N.abbina({ cosa: 'bluetooth', nome: 'frigorifero', abbina: true }, aiuti);
  assert.equal(nessuno.ok, false);
  assert.equal(nessuno.errore, 'nessun-nuovo');
  assert.deepEqual(nessuno.candidati, ['Tastiera K380']);
  assert.equal(nessuno.candidatiNuovi, true, 'i nomi sono di dispositivi mai abbinati');
});

// ── Il dialogo vero col sistema (#2396.1) ──

// Un bluetoothctl che fa la domanda del copione a pezzi e senza andare a capo, come quello vero, legge la risposta, e resta
// aperto finché non gli chiudono l'ingresso: senza la risposta, o senza la chiusura, l'abbinamento non finisce.
const BLUETOOTHCTL = String.raw`#!/usr/bin/env bash
Q="$(cd "$(dirname "$0")" && pwd)"
case "$1" in
  info) [ -f "$Q/abbinato" ] && printf '\tPaired: yes\n' || printf '\tPaired: no\n'; exit 0 ;;
  trust) echo "$2" >> "$Q/fidati"; exit 0 ;;
esac
while read -r riga; do
  echo "$riga" >> "$Q/comandi"
  case "$riga" in pair*) break ;; esac
done
printf '[NEW] Device AA:BB:CC:DD:EE:FF Cuffie\nAttempting to pair with AA:BB:CC:DD:EE:FF\n'
if [ -f "$Q/mostra" ]; then cat "$Q/mostra"; else
  while IFS= read -r pezzo; do printf '%s' "$pezzo"; sleep 0.2; done < "$Q/domanda"
  read -r risposta
  echo "$risposta" > "$Q/risposta"
fi
if [ "$risposta" = "$(cat "$Q/giusta" 2>/dev/null)" ]; then touch "$Q/abbinato"; echo 'Pairing successful'
else echo 'Failed to pair: org.bluez.Error.AuthenticationRejected'; fi
cat > /dev/null
touch "$Q/chiuso"
`;

async function conBluetoothctl(file, chiedi) {
  const q = cartellaTemporanea('filo-bluetoothctl');
  fs.writeFileSync(path.join(q, 'bluetoothctl'), BLUETOOTHCTL, { mode: 0o755 });
  for (const [nome, testo] of Object.entries(file)) fs.writeFileSync(path.join(q, nome), testo);
  const prima = process.env.PATH;
  process.env.PATH = `${q}${path.delimiter}${prima}`;
  const leggi = (nome) => { try { return fs.readFileSync(path.join(q, nome), 'utf8').trim(); } catch (_) { return null; } };
  try {
    const esito = await N.abbinaSulComputer({ indirizzo: 'AA:BB:CC:DD:EE:FF' }, { chiedi });
    return { esito, leggi };
  } finally { process.env.PATH = prima; }
}

const soloLinux = { skip: process.platform === 'linux' ? false : 'bluetoothctl c\'è solo su Linux', timeout: 30_000 };

test('bluetoothctl, dalla domanda alla risposta: una conferma spezzata a metà riga arriva intera, e il sì o il no tornano al sistema', soloLinux, async () => {
  const domanda = '[agent] Confirm pass\nkey 0129\n13 (yes/no): \n';
  const chieste = [];
  const si = await conBluetoothctl({ domanda, giusta: 'yes' }, async (c) => { chieste.push(c); return { si: true }; });
  assert.deepEqual(si.esito, { ok: true });
  assert.deepEqual(chieste, [{ tipo: 'ConfirmPinMatch', pin: '012913' }]);
  assert.equal(si.leggi('risposta'), 'yes');
  assert.deepEqual(si.leggi('comandi').split('\n'), ['agent KeyboardDisplay', 'default-agent', 'pair AA:BB:CC:DD:EE:FF']);
  assert.equal(si.leggi('fidati'), 'AA:BB:CC:DD:EE:FF');
  assert.notEqual(si.leggi('chiuso'), null, 'l\'ingresso non si è chiuso alla fine');

  const no = await conBluetoothctl({ domanda, giusta: 'yes' }, async () => ({ si: false }));
  assert.deepEqual(no.esito, { ok: false, errore: 'abbina-annullato' });
  assert.equal(no.leggi('risposta'), 'no');
  assert.equal(no.leggi('fidati'), null);

  const tardi = await conBluetoothctl({ domanda, giusta: 'yes' }, async () => ({ si: false, scaduto: true }));
  assert.deepEqual(tardi.esito, { ok: false, errore: 'abbina-senza-risposta' });
});

test('bluetoothctl: un codice da scrivere arriva al sistema com\'è, uno da mostrare non aspetta risposta', soloLinux, async () => {
  const chieste = [];
  const chiedi = async (c) => { chieste.push(c); return { si: true, pin: '0042' }; };
  const scritto = await conBluetoothctl({ domanda: '[agent] Enter PIN\n code: \n', giusta: '0042' }, chiedi);
  assert.deepEqual(scritto.esito, { ok: true });
  assert.equal(scritto.leggi('risposta'), '0042');
  const mostrato = await conBluetoothctl({ mostra: '[agent] Passkey: 482913\n', giusta: '' }, chiedi);
  assert.deepEqual(mostrato.esito, { ok: true });
  assert.equal(mostrato.leggi('risposta'), null);
  assert.deepEqual(chieste, [{ tipo: 'ProvidePin', pin: '' }, { tipo: 'DisplayPin', pin: '482913' }]);
});

// Il lato Windows si prova dal dialogo in giù: le righe che lo script stampa entrano, le risposte escono sul suo ingresso.
test('Windows: la richiesta del codice passa alla home, e la risposta torna allo script nella forma che legge', async () => {
  const prova = async (tipo, pin, risposta) => {
    const chieste = [];
    const scritte = [];
    const { stato, suVoce } = N.dialogo('win32', async (c) => { chieste.push(c); return risposta; });
    const ingresso = { scrivi: (s) => scritte.push(s), chiudi: () => {} };
    suVoce('chiede', tipo, ingresso);
    assert.equal(chieste.length, 0, 'la domanda parte prima del codice');
    suVoce('pin', pin, ingresso);
    await new Promise((r) => setImmediate(r));
    return { chieste, scritte, stato };
  };
  assert.deepEqual(await prova('ConfirmPinMatch', '482913', { si: true }),
    { chieste: [{ tipo: 'ConfirmPinMatch', pin: '482913' }], scritte: ['si'], stato: { annullato: false, scaduto: false } });
  assert.deepEqual(await prova('ConfirmPinMatch', '482913', { si: false }),
    { chieste: [{ tipo: 'ConfirmPinMatch', pin: '482913' }], scritte: ['no'], stato: { annullato: true, scaduto: false } });
  assert.deepEqual(await prova('ProvidePin', '', { si: true, pin: '0042' }),
    { chieste: [{ tipo: 'ProvidePin', pin: '' }], scritte: ['pin:0042'], stato: { annullato: false, scaduto: false } });
  assert.deepEqual((await prova('ProvidePin', '', { si: false, scaduto: true })).stato, { annullato: true, scaduto: true });
  assert.deepEqual((await prova('DisplayPin', '1234', { si: true })).scritte, []);
  assert.deepEqual((await prova('AltroTipo', '1234', { si: true })).chieste, []);
  // Le tre forme sono quelle che il gestore C# riconosce.
  assert.match(N.CS_ASCOLTO, /risposta == "si"/);
  assert.match(N.CS_ASCOLTO, /StartsWith\("pin:"\)/);
});

test('il codice di abbinamento: una regola sola per il main e la home', () => {
  const S = globalThis.SN_SISTEMA;
  assert.deepEqual(['ConfirmPinMatch', 'ProvidePin', 'DisplayPin', 'ConfirmOnly', ''].map(S.codiceDaMostrare), [true, true, true, false, false]);
  assert.deepEqual([' 0042 ', 'aB9', '12 34', '', null, '1'.repeat(16), '1'.repeat(17)].map(S.codiceScritto),
    ['0042', 'aB9', null, null, null, '1'.repeat(16), null]);
  const leggi = (f) => fs.readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
  for (const f of ['main/services/bluetoothNuovi.js', 'pages/dashboard/dashboard-bluetooth.js']) {
    const js = leggi(f);
    assert.match(js, /codiceDaMostrare\(/, `${f}: decide da sé quali codici si mostrano`);
    assert.match(js, /codiceScritto\(/, `${f}: decide da sé la forma di un codice scritto`);
    assert.doesNotMatch(js, /=== '(ConfirmPinMatch|ProvidePin|DisplayPin)'|\{1,16\}\$/, `${f}: una copia della regola del codice`);
  }
});

test('la descrizione di Filo non dice insieme che abbina i dispositivi nuovi e che non li abbina', () => {
  require('../../src/shared/capabilities.js');
  const voce = globalThis.SN_CAPABILITIES.CAPABILITIES.find((c) => c.id === 'system-control');
  assert.match(voce.desc, /cerca i dispositivi nuovi che il computer vede e li abbina/);
  assert.doesNotMatch(voce.doesNot, /non abbina|si aggiungono dalle impostazioni/i);
});

test('per il modello: i nuovi in busta coi nomi veri, il Bluetooth spento, e l\'abbinamento fatto', () => {
  const nuovi = C.perModello({ ok: true, cosa: 'bluetooth', nuovi: [{ nome: 'WH-1000XM4', mostrato: 'Cuffie Sony' }] });
  assert.match(nuovi, /non ancora abbinati/);
  assert.match(nuovi, /Cuffie Sony \(nome vero: WH-1000XM4\)/);
  assert.match(nuovi, /NOMI_DISPOSITIVI/);
  assert.match(C.perModello({ ok: true, cosa: 'bluetooth', nuovi: [], spento: true }), /Bluetooth spento/);
  assert.match(C.perModello({ ok: true, cosa: 'bluetooth', nuovi: [] }), /modalità abbinamento/);
  assert.match(C.perModello({ ok: true, cosa: 'bluetooth', abbinato: true, collegato: true, dispositivo: 'JBL Go 3' }), /Abbinato e collegato/);
  // I nomi dei nuovi li ha scelti chi li possiede: contano come letti da fuori.
  assert.deepEqual(globalThis.SN_SISTEMA.nomiLetti({ nuovi: [{ nome: 'Cassa' }] }), ['Cassa']);
});
