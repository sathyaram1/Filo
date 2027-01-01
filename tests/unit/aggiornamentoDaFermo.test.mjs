// #4296 — con una versione pronta e il computer fermo Filo si aggiorna e si riapre da solo. Il motore vero di updater.js,
// con orologio, inattività, impedimenti e aggiornatore finti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const U = require(join(ROOT, 'src', 'main', 'updater.js'));
const MIN = 60 * 1000;

// Un orologio solo per tutto il file: il giro di updater.js è uno, e un'ora che torna indietro la prende per un risveglio.
let ora = Date.now();
let dati;
let installatore;
let notifiche;
beforeEach(() => {
  notifiche = [];
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async () => notifiche.filter((n) => !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: String(notifiche.length + 1) }; notifiche.unshift(e); return e; },
    dismissNotification: async (id) => { const n = notifiche.find((x) => x.id === id); if (n) n.dismissed = true; return notifiche; },
    setNotificationText: async (id, t) => { const n = notifiche.find((x) => x.id === id); if (!n || n.text === t) return false; n.text = t; return true; },
  };
});
const aspetta = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const carte = () => notifiche.filter((n) => !n.dismissed && n.action?.tipo === 'aggiornamento-pronto');
const ricordo = () => JSON.parse(readFileSync(join(dati, 'aggiornamento-pronto.json'), 'utf8'));

function pronta({ cartella = null, ...opzioni } = {}) {
  dati = cartella || cartellaTemporanea('filo-fermo-dati-');
  const cache = join(cartellaTemporanea('filo-fermo-cache-'), 'pending');
  mkdirSync(cache, { recursive: true });
  installatore = join(cache, 'Filo-Setup.exe');
  writeFileSync(installatore, 'MZ installatore finto');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ installatore finto').digest('base64'), isAdminRightsRequired: false }));
  const { finto, registro } = U.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: dati, avvisoVero: false, ...opzioni });
  U.seguiImpostazioni({});
  registro.ora = ora;
  registro.allaChiusura = () => finto.autoInstallOnAppQuit;
  finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: installatore });
  // Il giro ogni mezzo minuto, col computer fermo da quando lo dice la prova.
  registro.passa = async (minuti, { fermo = true } = {}) => {
    let esito = null;
    for (let i = 0; i < minuti * 2; i++) {
      registro.ora += MIN / 2;
      registro.fermoDa = fermo ? registro.fermoDa + MIN / 2 : 0;
      esito = await registro.giro();
      ora = registro.ora;
      if (esito === 'installa') break;
    }
    return esito;
  };
  return registro;
}
const partito = (r) => r.guardiani === 1 && r.chiusure === 1;

test('fermo da 10 minuti: Filo salva, lascia l\'installazione al guardiano e si chiude; prima no', async () => {
  const r = pronta();
  assert.equal(await r.passa(9.5), 'in uso');
  assert.equal(r.guardiani + r.chiusure + r.segni, 0, 'è partito prima dei dieci minuti');
  assert.equal(await r.passa(0.5), 'installa');
  assert.ok(partito(r), 'fermo da dieci minuti non si è aggiornato');
  assert.equal(r.segni, 1, 'si è chiuso senza lasciare come riaprirsi');
  assert.equal(r.avvisi.length, 0);
  assert.equal(r.lanciati.length, 0, 'è partito l\'installatore con la barra');
});

test('l\'attesa scelta nelle Preferenze vale subito', async () => {
  const r = pronta();
  U.seguiImpostazioni({ aggiornamenti: { fermoMinuti: 30 } });
  assert.equal(await r.passa(29.5), 'in uso');
  assert.equal(await r.passa(0.5), 'installa');
});

test('con qualcosa da perdere aspetta, e appena si libera parte', async () => {
  const r = pronta();
  r.impedimento = { codice: 'scaricamento', frase: 'c\'è uno scaricamento non finito' };
  assert.equal(await r.passa(40), 'scaricamento');
  assert.equal(r.segni + r.guardiani + r.chiusure, 0);
  r.impedimento = null;
  assert.equal(await r.passa(0.5), 'installa');
});

test('l\'utente torna all\'ultimo: si rinuncia, e al prossimo momento buono si riprova', async () => {
  for (const quando of ['alSalvataggio', 'alGuardiano']) {
    const r = pronta();
    r[quando] = () => { r.fermoDa = 0; };
    await r.passa(10);
    assert.equal(r.chiusure, 0, `${quando}: Filo si è chiuso in faccia all'utente tornato`);
    assert.ok(r.lasciati > 0, `${quando}: resta il segno, e il guardiano installerebbe lo stesso`);
    assert.equal(ricordo().daFermo, undefined, `${quando}: la rinuncia conta come tentativo fallito`);
    r[quando] = null;
    assert.equal(await r.passa(10), 'installa', quando);
  }
});

test('riaperto dal risveglio, i dieci minuti si contano da quando il computer si è svegliato', async () => {
  const r = pronta();
  await r.passa(1);
  r.ora += 8 * 60 * MIN;
  r.fermoDa += 8 * 60 * MIN;
  assert.equal(await r.giro(), 'in uso', 'è partito davanti a chi ha appena riaperto il portatile');
  assert.equal(await r.passa(10), 'installa');
});

test('installazione fallita: una volta sola per versione, in questa sessione e alla riapertura, e la carta lo dice subito', async () => {
  const r = pronta();
  r.lanciaFallisce = true;
  await r.passa(10);
  assert.equal(r.chiusure, 0);
  assert.equal(r.guardiani, 1);
  assert.equal(await r.passa(60), 'niente', 'riprova da sola all\'infinito');
  assert.equal(r.guardiani, 1);
  await aspetta();
  assert.equal(carte().length, 1, 'fallita, non resta una strada per installarla');

  // L'installatore è partito ma Filo si riapre con la versione di prima.
  const s = pronta();
  assert.equal(await s.passa(10), 'installa');
  const dopo = pronta({ cartella: dati });
  await U.installaAllAvvioSeServe({}, { forza: true });
  assert.equal(await dopo.passa(60), 'niente', 'Filo si chiuderebbe e si riaprirebbe ogni dieci minuti');
  assert.equal(dopo.chiusure, 0);
});

test('se la chiusura non arriva, Filo resta com\'era e lo conta come fallito', async () => {
  const r = pronta();
  await r.passa(10);
  r.scadenza();
  assert.equal(await r.passa(60), 'niente');
  assert.equal(r.guardiani, 1);
  assert.equal((await U.riavviaEAggiorna()).ok, true, 'la strada a mano si è chiusa anche lei');
});

test('la carta compare dopo 24 ore, col motivo, e non prima', async () => {
  const r = pronta();
  r.impedimento = { codice: 'testo', frase: 'c\'è un testo a metà in una scheda', scheda: { id: 7, titolo: 'Modulo PA' } };
  await r.passa(23 * 60);
  await aspetta();
  assert.equal(carte().length, 0);
  await r.passa(61);
  await aspetta();
  assert.match(carte()[0]?.text || '', /0\.2\.234.*testo a metà/);
  assert.deepEqual(U.conStatoAggiornamento(carte())[0].aggiornamento.scheda, { id: 7, titolo: 'Modulo PA' });
});

test('dopo un «non installarlo» quella versione non si installa: né a computer fermo, né alla chiusura, né riaprendo Filo', async () => {
  const appImage = join(cartellaTemporanea('filo-fermo-appimage-'), 'Filo.AppImage');
  writeFileSync(appImage, 'appimage');
  for (const sistema of [{ piattaforma: 'win32' }, { piattaforma: 'linux', appImage }]) {
    const linux = sistema.piattaforma === 'linux';
    const r = pronta(sistema);
    assert.equal(r.allaChiusura(), linux, 'la prova non guarda niente: già prima non si sarebbe installata');
    await U.annullaInstallazione();
    assert.equal(r.allaChiusura(), false, `${sistema.piattaforma}: si installa chiudendo Filo`);
    await r.passa(30);
    assert.equal(r.chiusure + r.guardiani + r.installazioni, 0, `${sistema.piattaforma}: a computer fermo`);

    // electron-updater ritrova il file già scaricato e ridice «scaricato».
    const dopo = pronta({ ...sistema, cartella: dati });
    assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false, `${sistema.piattaforma}: riaprendo Filo`);
    assert.equal(dopo.lanciati.length, 0);
    assert.equal(dopo.allaChiusura(), false, `${sistema.piattaforma}: alla chiusura dopo`);
    assert.equal(await dopo.passa(30), 'niente');
  }
  // La prova sa dire quando parte: senza il rifiuto, riaprendo Filo su Windows si installa.
  const senza = pronta();
  await U.installaAllAvvioSeServe({}, { forza: true });
  assert.equal(senza.lanciati.length, 1);
});

test('senza rete, o finché c\'è altro da aspettare, le pagine non sentono il finto «stai per chiudere»', async () => {
  let rete = false;
  const r = pronta({ ritirate: async () => { if (!rete) throw new Error('senza rete'); return []; } });
  const chiesti = [];
  const salvato = { codice: 'non-salvato', frase: 'una pagina ha un lavoro non salvato' };
  r.impedimento = ({ ultimo = false } = {}) => { chiesti.push(ultimo); return ultimo ? salvato : null; };
  assert.equal(await r.passa(15), 'rinuncia');
  assert.equal(chiesti.includes(true), false, 'le pagine che si coprono alla chiusura restano coperte');
  rete = true;
  await r.passa(1);
  assert.equal(chiesti.includes(true), true);
  assert.equal(r.guardiani + r.chiusure, 0, 'si è chiuso sopra un lavoro non salvato');
  r.impedimento = null;
  assert.equal(await r.passa(0.5), 'installa');
});

test('non parte a interruttore spento, con una versione ritirata, su Mac e dove il file non si riscrive', async () => {
  const mai = async (r, cosa) => {
    await r.passa(30);
    assert.equal(r.chiusure + r.guardiani + r.installazioni, 0, cosa);
  };
  const spento = pronta();
  U.seguiImpostazioni({ aggiornamenti: { automatici: false } });
  await mai(spento, 'interruttore spento');
  await mai(pronta({ ritirate: ['0.2.234'] }), 'ritirata');
  await mai(pronta({ piattaforma: 'darwin' }), 'Mac');
  await mai(pronta({ piattaforma: 'linux' }), 'Linux senza AppImage riscrivibile');
});

test('su Linux l\'AppImage riscrivibile si aggiorna e si riapre da sola', async () => {
  const appImage = join(cartellaTemporanea('filo-fermo-appimage-'), 'Filo.AppImage');
  writeFileSync(appImage, 'appimage');
  const r = pronta({ piattaforma: 'linux', appImage });
  assert.equal(await r.passa(10), 'installa');
  assert.deepEqual([r.installazioni, r.riaperture, r.argomentiRiapertura, r.chiusure], [1, [appImage], ['--updated'], 1]);
});
