// #3013 — Filo aperto per giorni ricontrolla le versioni nuove: ogni `ogniOre` e al risveglio dalla sospensione, con la
// stessa strada dell'avvio. Aggiornatore finto e orologio finto; la piattaforma si inietta.

import { test, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const U = require(join(ROOT, 'src', 'main', 'updater.js'));
const R = require(join(ROOT, 'src', 'main', 'aggiornamentoRegole.js'));

const ORA = 3600 * 1000;
const MIN = 60 * 1000;

let carte;
function memoriaFinta() {
  carte = [];
  let id = 0;
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async ({ includeDismissed = false } = {}) => carte.filter((n) => includeDismissed || !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: `n${++id}`, dismissed: false }; carte.unshift(e); return e; },
    dismissNotification: async (nid, { acted = false } = {}) => {
      const n = carte.find((x) => x.id === nid);
      if (n) Object.assign(n, { dismissed: true, acted });
      return carte;
    },
  };
}
const vive = () => carte.filter((n) => !n.dismissed);
const diTipo = (t) => vive().filter((n) => n.action?.tipo === t);

// Il feed si cambia a metà prova: `versione` null non ha niente di nuovo, `rotto` è la rete assente.
// Lo scaricamento finisce quando la prova chiama `finisci()`, come uno vero che dura minuti, e lascia l'installatore.
function aggiornatoreFinto(versione = '0.3.0') {
  const ascolta = {};
  const cache = cartellaTemporanea('filo-agg-aperto-');
  const u = {
    feed: { versione, rotto: false },
    controlli: 0,
    scaricamenti: 0,
    finisci: null,
    on(e, f) { (ascolta[e] ||= []).push(f); return u; },
    removeListener(e, f) { ascolta[e] = (ascolta[e] || []).filter((x) => x !== f); return u; },
    emit(e, ...a) { for (const f of [...(ascolta[e] || [])]) f(...a); },
    async checkForUpdates() {
      u.controlli += 1;
      u.emit('checking-for-update');
      if (u.feed.rotto) {
        const e = new Error('net::ERR_INTERNET_DISCONNECTED');
        u.emit('error', e);
        throw e;
      }
      if (!u.feed.versione) { u.emit('update-not-available', {}); return {}; }
      const info = { version: u.feed.versione, tag: `v${u.feed.versione}` };
      u.emit('update-available', info);
      return { updateInfo: info };
    },
    downloadUpdate() {
      u.scaricamenti += 1;
      const v = u.feed.versione;
      // 'muto': si rompe senza l'evento d'errore; 'evento': con l'evento, come l'installazione che su Mac si ferma.
      if (u.scaricoRotto) {
        const e = new Error('scaricamento non riuscito');
        if (u.scaricoRotto === 'evento') u.emit('error', e);
        return Promise.reject(e);
      }
      u.emit('download-progress', { percent: 12 });
      return new Promise((ok) => {
        u.finisci = () => {
          u.finisci = null;
          const file = join(cache, `Filo-Setup-${v}.exe`);
          writeFileSync(file, `installatore finto ${v}`);
          u.emit('update-downloaded', { version: v, sha512: `sha-${v}`, downloadedFile: file });
          ok([]);
        };
      });
    },
  };
  return u;
}

const calma = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
async function avanza(ms) {
  mock.timers.tick(ms);
  await calma();
}

async function avvia(u, { automatici = true, ogniOre } = {}) {
  await U.avviaAggiornatore(u, { automatici, chiesta: null, ...(ogniOre ? { ogniOre } : {}) });
  await calma();
}

function conPiattaforma(p, fn) {
  const vera = process.platform;
  Object.defineProperty(process, 'platform', { value: p, configurable: true });
  return Promise.resolve().then(fn).finally(() => {
    Object.defineProperty(process, 'platform', { value: vera, configurable: true });
  });
}
const SISTEMI = ['win32', 'darwin', 'linux'];

// Un orologio finto solo per tutto il file: in Node 22 cancellare un timer di una sessione finta già chiusa (quello
// che l'aggiornatore toglie a ogni avvio) inceppa la sessione nuova.
// La piattaforma si inietta: di serie Windows, dove la carta «Riavvia e aggiorna» c'è sempre.
const casualeVero = Math.random;
const piattaformaVera = process.platform;
before(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-07T18:37:00Z') });
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
});
after(() => {
  mock.timers.reset();
  Object.defineProperty(process, 'platform', { value: piattaformaVera, configurable: true });
});
beforeEach(() => {
  memoriaFinta();
  // Lo scarto a caso sta a metà: cinque minuti sopra l'intervallo.
  Math.random = () => 0.5;
});
afterEach(() => { Math.random = casualeVero; });

test('passato l\'intervallo il controllo riparte da solo, prima no', async () => {
  const u = aggiornatoreFinto(null);
  await avvia(u);
  assert.equal(u.controlli, 1, 'all\'avvio un controllo');
  await avanza(3 * ORA + 5 * MIN - 1);
  assert.equal(u.controlli, 1, 'ha ricontrollato prima delle 3 ore');
  await avanza(1);
  assert.equal(u.controlli, 2, 'Filo aperto da 3 ore non ha ricontrollato');
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.controlli, 3, 'il giro non si ripete: dopo il primo Filo non controlla più');
});

test('il controllo a Filo aperto trova la versione nuova e la scarica come all\'avvio', async () => {
  const u = aggiornatoreFinto(null);
  await avvia(u);
  u.feed.versione = '0.3.2';
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.scaricamenti, 1, 'la versione uscita mentre Filo era aperto non si è scaricata');
  u.finisci();
  await calma();
  const pronte = diTipo('aggiornamento-pronto');
  assert.equal(pronte.length, 1, 'nessuna carta «Riavvia e aggiorna» nella home');
  assert.equal(pronte[0].action.versione, '0.3.2');
});

test('l\'intervallo si sceglie: di serie 3 ore, e cambiato in Preferenze vale subito', async () => {
  const u = aggiornatoreFinto(null);
  await avvia(u, { ogniOre: R.oreScelte(null) });
  U.seguiImpostazioni({ aggiornamenti: { ogniOre: 1 } });
  await avanza(1 * ORA + 5 * MIN);
  assert.equal(u.controlli, 2, 'scelto «ogni ora», dopo un\'ora non ha ricontrollato');
  U.seguiImpostazioni({ aggiornamenti: { ogniOre: 24 } });
  await avanza(23 * ORA);
  assert.equal(u.controlli, 2, 'scelto «ogni 24 ore» controlla ancora prima');
  await avanza(1 * ORA + 5 * MIN);
  assert.equal(u.controlli, 3);
});

test('al risveglio dalla sospensione si ricontrolla, ma non se l\'ultimo controllo riuscito è recente', async () => {
  const u = aggiornatoreFinto(null);
  await avvia(u);
  // Sospeso dieci minuti dopo l'apertura: il controllo dell'avvio basta.
  await avanza(10 * MIN);
  U.alRisveglio();
  await avanza(R.ATTESA_RISVEGLIO_MS);
  assert.equal(u.controlli, 1, 'ha ricontrollato al risveglio anche con un controllo riuscito di dieci minuti prima');
  // Due ore di sospensione: l'orologio va avanti, il giro delle 3 ore non è ancora scaduto.
  mock.timers.setTime(Date.now() + 2 * ORA);
  u.feed.versione = '0.3.2';
  U.alRisveglio();
  await avanza(R.ATTESA_RISVEGLIO_MS - 1);
  assert.equal(u.controlli, 1, 'al risveglio controlla subito, prima che torni la rete');
  await avanza(1);
  assert.equal(u.controlli, 2, 'al risveglio dalla sospensione Filo non ha ricontrollato');
  assert.equal(u.scaricamenti, 1, 'la versione trovata al risveglio non si è scaricata');
});

test('al risveglio si ricontrolla se l\'ultimo controllo non era riuscito, anche se recente', async () => {
  const u = aggiornatoreFinto(null);
  u.feed.rotto = true;
  await avvia(u);
  u.feed.rotto = false;
  await avanza(5 * MIN);
  U.alRisveglio();
  await avanza(R.ATTESA_RISVEGLIO_MS);
  assert.equal(u.controlli, 2);
});

test('con uno scaricamento in corso il giro e il risveglio non ne avviano un secondo', async () => {
  const u = aggiornatoreFinto('0.3.0');
  await avvia(u);
  assert.equal(u.scaricamenti, 1);
  await avanza(3 * ORA + 5 * MIN);
  mock.timers.setTime(Date.now() + ORA);
  U.alRisveglio();
  await avanza(R.ATTESA_RISVEGLIO_MS);
  assert.equal(u.scaricamenti, 1, 'durante lo scaricamento ne è partito un secondo');
  u.finisci();
  await calma();
  assert.equal(diTipo('aggiornamento-pronto').length, 1);
  // Finito lo scaricamento il giro riprende.
  await avanza(3 * ORA + 5 * MIN);
  assert.ok(u.controlli >= 2, 'finito lo scaricamento il giro non è ripartito');
});

test('una versione già pronta ritrovata dal giro non si riscarica', async () => {
  const u = aggiornatoreFinto('0.3.0');
  await avvia(u);
  u.finisci();
  await calma();
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.controlli, 2);
  assert.equal(u.scaricamenti, 1, 'la stessa versione pronta si è riscaricata (e rifarebbe l\'avviso a ogni giro)');
  assert.equal(diTipo('aggiornamento-pronto').length, 1);
});

test('con una versione pronta e una più nuova nel feed si scarica la più nuova e resta una carta sola, sua', async () => {
  const u = aggiornatoreFinto('0.3.1');
  await avvia(u);
  u.finisci();
  await calma();
  assert.deepEqual(diTipo('aggiornamento-pronto').map((n) => n.action.versione), ['0.3.1']);
  u.feed.versione = '0.3.2';
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.scaricamenti, 2, 'la versione più nuova non si è scaricata');
  assert.equal((await U.statoAggiornamento()).fase, 'scarica', 'mentre scarica la più nuova Filo non lo sa');
  u.finisci();
  await calma();
  assert.deepEqual(diTipo('aggiornamento-pronto').map((n) => n.action.versione), ['0.3.2'], 'due carte, o la carta della versione vecchia');
  assert.equal(vive().length, 1, `carte in più: ${JSON.stringify(vive().map((n) => n.action))}`);
});

// Su Mac e Linux un errore dopo una versione trovata era preso per l'installazione bloccata: toglieva la carta.
test('un controllo a Filo aperto che non riesce non mostra niente, su ogni sistema', async () => {
  for (const p of SISTEMI) {
    await conPiattaforma(p, async () => {
      memoriaFinta();
      const u = aggiornatoreFinto('0.3.0');
      // Spento: la carta «Installa» della versione trovata all'avvio resta com'è anche se il giro dopo non riesce.
      await avvia(u, { automatici: false });
      const prima = JSON.stringify(vive());
      assert.equal(diTipo(U.TIPO_DISPONIBILE).length, 1, p);
      u.feed.rotto = true;
      await avanza(3 * ORA + 5 * MIN);
      assert.equal(u.controlli, 2, p);
      assert.equal(JSON.stringify(vive()), prima, `${p}: il controllo fallito ha cambiato le carte della home`);
      const [carta] = U.conStatoAggiornamento(diTipo(U.TIPO_DISPONIBILE));
      assert.ok(!carta.aggiornamento, `${p}: la carta mostra un errore: ${JSON.stringify(carta.aggiornamento)}`);
      // Torna la rete: il giro dopo controlla di nuovo, senza che l'utente faccia niente.
      u.feed.rotto = false;
      await avanza(3 * ORA + 5 * MIN);
      assert.equal(u.controlli, 3, p);
    });
  }
});

test('acceso, un controllo fallito dopo una versione pronta lascia la sua carta, su ogni sistema', async () => {
  for (const p of SISTEMI) {
    await conPiattaforma(p, async () => {
      memoriaFinta();
      const u = aggiornatoreFinto('0.3.0');
      await avvia(u);
      u.finisci();
      await calma();
      const prima = JSON.stringify(vive());
      u.feed.rotto = true;
      await avanza(3 * ORA + 5 * MIN);
      assert.equal(u.controlli, 2, `${p}: il giro non è partito`);
      assert.equal(JSON.stringify(vive()), prima, `${p}: il controllo fallito ha cambiato le carte della home`);
      assert.equal((await U.statoAggiornamento()).versione, '0.3.0', `${p}: la versione pronta non c'è più`);
    });
  }
});

test('annullato lo scaricamento di una versione, il giro non lo fa ripartire', async () => {
  const u = aggiornatoreFinto('0.3.0');
  await avvia(u, { automatici: false });
  await U.installaAggiornamento();
  await calma();
  assert.equal(u.scaricamenti, 1);
  const r = await U.annullaInstallazione();
  assert.equal(r.annullato, true);
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.controlli, 2, 'il giro non è partito');
  assert.equal(u.scaricamenti, 1, 'il giro ha fatto ripartire lo scaricamento annullato');
  assert.equal(diTipo(U.TIPO_DISPONIBILE).length, 1, 'la carta «Installa» della versione non c\'è più');
});

test('spento, con «Installa» già premuto, una versione più nuova trovata a Filo aperto prende il posto della pronta: una carta, e la richiesta passa a lei', async () => {
  const u = aggiornatoreFinto('0.3.1');
  await avvia(u, { automatici: false });
  await U.installaAggiornamento();
  await calma();
  u.finisci();
  await calma();
  assert.deepEqual(vive().map((n) => `${n.action.tipo} ${n.action.versione}`), ['aggiornamento-pronto 0.3.1']);
  u.feed.versione = '0.3.2';
  await avanza(3 * ORA + 5 * MIN);
  assert.equal(u.scaricamenti, 2, 'la versione più nuova non si è scaricata');
  assert.deepEqual(vive().map((n) => `${n.action.tipo} ${n.action.versione}`), [`${U.TIPO_DISPONIBILE} 0.3.2`], 'due carte, o la carta della vecchia');
  assert.equal(U.conStatoAggiornamento(vive())[0].aggiornamento?.percento, 12, 'la carta della più nuova non mostra lo scaricamento');
  u.finisci();
  await calma();
  assert.deepEqual(vive().map((n) => `${n.action.tipo} ${n.action.versione}`), ['aggiornamento-pronto 0.3.2']);
  const st = await U.statoAggiornamento();
  assert.equal(st.versione, '0.3.2');
  assert.equal(st.riavvio, true);
});

test('uno scaricamento che non riesce, con o senza l\'evento d\'errore, non ferma i controlli a Filo aperto', async () => {
  for (const [automatici, modo] of [[true, 'muto'], [true, 'evento'], [false, 'muto'], [false, 'evento']]) {
    memoriaFinta();
    const u = aggiornatoreFinto('0.3.0');
    u.scaricoRotto = modo;
    await avvia(u, { automatici });
    if (!automatici) { await U.installaAggiornamento(); await calma(); }
    const caso = `${automatici ? 'acceso' : 'spento con «Installa»'}, ${modo}`;
    assert.equal(u.scaricamenti, 1, caso);
    assert.notEqual((await U.statoAggiornamento()).fase, 'scarica', `${caso}: Filo crede di scaricare ancora`);
    u.scaricoRotto = false;
    await avanza(3 * ORA + 5 * MIN);
    assert.equal(u.controlli, automatici ? 2 : 2, `${caso}: il giro non è partito`);
    assert.equal(u.scaricamenti, 2, `${caso}: il giro dopo non ha riprovato lo scaricamento`);
  }
});

test('su Mac e Linux una versione che non si installa da sola non si riscarica a ogni giro', async () => {
  for (const p of ['darwin', 'linux']) {
    await conPiattaforma(p, async () => {
      memoriaFinta();
      const u = aggiornatoreFinto('0.3.0');
      u.scaricoRotto = 'evento';
      await avvia(u);
      assert.equal(u.scaricamenti, 1, p);
      const avvisi = vive().filter((n) => n.action?.tipo === `aggiornamento-${p === 'darwin' ? 'mac' : 'linux'}`);
      assert.equal(avvisi.length, 1, `${p}: manca l'avviso che dice cosa fare`);
      await avanza(3 * ORA + 5 * MIN);
      await avanza(3 * ORA + 5 * MIN);
      assert.equal(u.controlli, 3, p);
      assert.equal(u.scaricamenti, 1, `${p}: la stessa versione si riscarica a ogni giro`);
      // Una più nuova sì: magari lei si installa.
      u.feed.versione = '0.3.1';
      await avanza(3 * ORA + 5 * MIN);
      assert.equal(u.scaricamenti, 2, `${p}: la versione più nuova non si è scaricata`);
    });
  }
});

test('Filo ascolta il risveglio del computer all\'avvio dell\'aggiornatore', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'updater.js'), 'utf8');
  const corpo = src.slice(src.indexOf('function initAutoUpdater('), src.indexOf('\n}\n', src.indexOf('function initAutoUpdater(')));
  assert.match(corpo, /powerMonitor\.on\(\s*'resume',\s*alRisveglio\s*\)/, 'il risveglio dalla sospensione non fa più ricontrollare');
});

test('l\'intervallo si chiede anche a Filo, a parole', async () => {
  await import('../../src/shared/constants.js');
  await import('../../src/shared/preferences.js');
  const s = globalThis.SN_PREF.PREF_SETTERS.find((x) => (x.scrive || []).includes('aggiornamenti.ogniOre'));
  assert.ok(s, 'chiedendolo a Filo l\'intervallo non si cambia');
  for (const [frase, ore] of [['ogni ora', 1], ['ogni 6 ore', 6], ['12', 12], ['un giorno', 24]]) {
    assert.equal(s.build(frase, {})?.partial?.aggiornamenti?.ogniOre, ore, `«${frase}»`);
  }
  for (const frase of ['2 ore', '0', 'spesso', '']) {
    const r = s.build(frase, {});
    assert.ok(!r || r.rifiuto, `«${frase}» è passato: ${JSON.stringify(r)}`);
  }
});

test('regole: intervallo con scarto a caso, scelta valida, risveglio', () => {
  assert.equal(R.attesaControllo(3, 0), 3 * ORA);
  assert.equal(R.attesaControllo(3, 1), 3 * ORA + R.SCARTO_MS);
  assert.ok(R.SCARTO_MS >= 5 * MIN && R.SCARTO_MS <= 15 * MIN, 'lo scarto è di qualche minuto');
  assert.equal(R.oreScelte(null), 3);
  assert.equal(R.oreScelte({ aggiornamenti: { ogniOre: 6 } }), 6);
  assert.equal(R.oreScelte({ aggiornamenti: { ogniOre: 0 } }), 3, 'un intervallo nullo controllerebbe senza sosta');
  assert.equal(R.oreScelte({ aggiornamenti: { ogniOre: '12' } }), 12);
  assert.equal(R.controllaAlRisveglio({ ultimoRiuscito: null, ora: 1000 }), true);
  assert.equal(R.controllaAlRisveglio({ ultimoRiuscito: 0, ora: 29 * MIN }), false);
  assert.equal(R.controllaAlRisveglio({ ultimoRiuscito: 0, ora: 30 * MIN }), true);
});
