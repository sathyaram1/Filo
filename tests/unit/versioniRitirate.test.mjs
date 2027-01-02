// #2120 — una versione ritirata dall'owner non si scarica e non si installa, nemmeno già pronta; al suo posto l'ultima
// buona sopra quella in uso, mai sotto. L'AppUpdater e il GitHubProvider sono quelli veri: finti github.com, Firestore
// e l'installatore.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const R = require(join(ROOT, 'src', 'main', 'aggiornamentoRegole.js'));
const U = require(join(ROOT, 'src', 'main', 'updater.js'));
const A = require(join(ROOT, 'src', 'main', 'ancoraRilascio.js'));
const { BaseUpdater } = require('electron-updater/out/BaseUpdater.js');
const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider');

const IN_USO = '0.3.10';
const contenuto = (v) => `MZ installatore ${v}`;
const sha = (v) => createHash('sha512').update(contenuto(v)).digest('base64');

class Aggiornatore extends BaseUpdater {
  constructor({ mondo, piattaforma }) {
    const allaChiusura = [];
    super(null, { version: mondo.inUso, isPackaged: true, whenReady: async () => {}, onQuit: (f) => allaChiusura.push(f), quit() {} });
    this._logger = { info() {}, warn() {}, error() {}, debug() {} };
    Object.assign(this, { allaChiusura, scaricate: [], installate: [], mondo });
    const executor = {
      async request(o) {
        const p = String(o.path);
        const tag = `v${mondo.ultima}`;
        if (p.endsWith('/releases/latest')) return JSON.stringify({ tag_name: tag });
        if (p.endsWith('/releases.atom')) {
          return '<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><entry>'
            + `<link rel="alternate" type="text/html" href="https://github.com/sathyaram1/Filo/releases/tag/${tag}"/>`
            + `<title>${tag}</title><content type="html">note</content></entry></feed>`;
        }
        const m = /\/releases\/download\/v([\d.]+)\/latest[^/]*\.yml$/.exec(p);
        if (m && mondo.suGitHub.includes(m[1])) {
          return `version: ${m[1]}\nfiles:\n  - url: Filo-Setup.exe\n    sha512: ${sha(m[1])}\n    size: 20\n`
            + `path: Filo-Setup.exe\nsha512: ${sha(m[1])}\nreleaseDate: '2026-12-21T11:00:00.000Z'\n`;
        }
        throw Object.assign(new Error(`HttpError: 404 ${p}`), { statusCode: 404 });
      },
    };
    this.github = new GitHubProvider({ provider: 'github', owner: 'sathyaram1', repo: 'Filo' }, this,
      { executor, isUseMultipleRangeRequest: false, platform: piattaforma });
  }

  async getUpdateInfoAndProvider() {
    return { info: await this.github.getLatestVersion(), provider: this.github };
  }

  async doDownloadUpdate({ updateInfoAndProvider }) {
    const v = updateInfoAndProvider.info.version;
    if (this.mondo.duranteLoScarico) await this.mondo.duranteLoScarico();
    this.scaricate.push(v);
    this.inCache = v;
    const cache = cartellaTemporanea('filo-ritirate-cache-');
    const file = join(cache, 'Filo-Setup.exe');
    writeFileSync(file, contenuto(v));
    writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: sha(v), isAdminRightsRequired: false }));
    this.dispatchUpdateDownloaded({ ...updateInfoAndProvider.info, downloadedFile: file });
    this.addQuitHandler();
    return [file];
  }

  install() { this.installate.push(this.inCache); return true; }
  // Un controllo a Filo aperto: una ritirata senza sostituta esce come errore, e il giro di updater.js la inghiotte.
  async giro() { await this.checkForUpdates().catch(() => {}); }
  // L'uscita di Filo: before-quit aspetta, poi electron-updater decide.
  async chiudi() { await U.primaDellaChiusura(); for (const f of this.allaChiusura) f(0); }
}

let carte = [];
function memoriaFinta() {
  carte = [];
  let id = 0;
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async ({ includeDismissed = false } = {}) => carte.filter((n) => includeDismissed || !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: `n${++id}`, dismissed: false }; carte.unshift(e); return e; },
    setNotificationText: async (nid, t) => { const n = carte.find((x) => x.id === nid); if (!n || n.text === t) return false; n.text = t; return true; },
    dismissNotification: async (nid, { acted = false } = {}) => {
      const n = carte.find((x) => x.id === nid);
      if (n) Object.assign(n, { dismissed: true, acted });
      return carte;
    },
  };
}
const vive = (tipo) => carte.filter((n) => !n.dismissed && (!tipo || n.action?.tipo === tipo)).map((n) => n.action.versione);
const calma = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };

// Una versione pronta ha la sua carta solo dopo un giorno passato senza un momento buono (#4296).
const dopoUnGiorno = async (registro) => {
  registro.ora += 24 * 3600 * 1000;
  await registro.giro();
  await calma();
};

async function avvia({ piattaforma = 'win32', modo, automatici = true, ...m } = {}) {
  const mondo = { inUso: IN_USO, ultima: '0.3.12', suGitHub: ['0.3.9', '0.3.10', '0.3.11', '0.3.12'], ritirate: [], ...m };
  mondo.pubblicate ||= [...mondo.suGitHub].reverse();
  mondo.ancorate ||= mondo.pubblicate;
  const dati = cartellaTemporanea('filo-ritirate-dati-');
  const appImage = join(dati, 'Filo.AppImage');
  const { registro } = U.perProva({
    piattaforma, versione: mondo.inUso, cartella: dati, appImage, avvisoVero: false,
    ancora: async (tag) => ({ letta: true, altre: true, impronte: mondo.ancorate.includes(tag.slice(1)) ? { 'Filo-Setup.exe': sha(tag.slice(1)) } : null }),
    ritirate: async () => mondo.ritirate,
    pubblicate: async () => mondo.pubblicate,
  });
  if (!m.stessaMemoria) memoriaFinta();
  const u = new Aggiornatore({ mondo, piattaforma });
  await U.avviaAggiornatore(u, { automatici, chiesta: m.chiesta || null, modo });
  await calma();
  const file = join(dati, 'aggiornamento-pronto.json');
  return { u, registro, mondo, ricordo: () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) };
}

afterEach(() => { U.perProva({ piattaforma: 'win32' }); delete globalThis.SN_FILO_MEMORY; });

const SISTEMI = [
  { nome: 'Windows', piattaforma: 'win32' },
  { nome: 'Windows, installa alla chiusura', piattaforma: 'win32', modo: 'chiusura' },
  { nome: 'Linux', piattaforma: 'linux' },
];
const perOgniSistema = (fn) => async () => {
  for (const { nome, ...s } of SISTEMI) {
    try { await fn(s); } catch (e) { e.message = `${nome}: ${e.message}`; throw e; }
  }
};

// ── Le regole ──

test('un numero di versione si legge con o senza v e spazi; il resto non è una versione', () => {
  for (const v of ['0.3.12', 'v0.3.12', '  0.3.12 ', '00.3.12']) assert.equal(R.versionePulita(v), '0.3.12', v);
  for (const v of ['', '   ', null, undefined, '0.3', '0.3.12-beta', '0.3.12.1', '0,3,12', '<b>0.3.12</b>', '🙂', '1'.repeat(5000)]) {
    assert.equal(R.versionePulita(v), null, String(v).slice(0, 20));
  }
});

test('l\'elenco: voci storpiate ignorate, doppioni uniti, dalla più nuova', () => {
  const doc = (...v) => ({ fields: { versioni: { arrayValue: { values: v } } } });
  assert.deepEqual(R.ritirateDelDocumento(doc({ stringValue: '0.3.9' }, { stringValue: 'v0.3.12' }, { stringValue: '0.3.12' }, { integerValue: '3' }, { stringValue: 'x' })), ['0.3.12', '0.3.9']);
  for (const d of [null, {}, { fields: {} }, { fields: { versioni: { arrayValue: {} } } }]) assert.deepEqual(R.ritirateDelDocumento(d), []);
});

test('la sostituta sta fra la ritirata e quella in uso, mai sotto', () => {
  const s = (o) => R.sostituteDi({ ritirata: '0.3.12', ancorate: ['0.3.13', '0.3.12', '0.3.11', '0.3.10', '0.3.9'], ritirate: ['0.3.12'], versioneInUso: '0.3.9', ...o });
  assert.deepEqual(s(), ['0.3.11', '0.3.10']);
  assert.deepEqual(s({ ritirate: ['0.3.12', '0.3.11'] }), ['0.3.10']);
  assert.deepEqual(s({ versioneInUso: '0.3.12' }), []);
});

// ── Le letture ──

const risposta = (status, json) => async () => ({ status, ok: status === 200, json: async () => json });

test('l\'elenco che non c\'è vuol dire nessuna ritirata; quello che non si legge non è un elenco vuoto', async () => {
  assert.deepEqual(await A.leggiRitirate(500, risposta(404)), []);
  assert.deepEqual(await A.leggiRitirate(500, risposta(200, { fields: { versioni: { arrayValue: { values: [{ stringValue: '0.3.12' }] } } } })), ['0.3.12']);
  for (const s of [401, 403, 429, 500, 503]) assert.equal(await A.leggiRitirate(500, risposta(s)), null, String(s));
  assert.equal(await A.leggiRitirate(500, async () => { throw new Error('rete'); }), null);
  assert.equal(await A.leggiRitirate(30, () => new Promise(() => {})), null, 'una rete muta ferma l\'avvio');
});

test('le versioni pubblicate si leggono tutte, pagina per pagina, o niente', async () => {
  const pagine = [
    { documents: [{ name: 'x/ancoreRilascio/v0.3.9' }, { name: 'x/ancoreRilascio/v0.3.11' }], nextPageToken: 'a b' },
    { documents: [{ name: 'x/ancoreRilascio/v0.3.12' }, { name: 'x/ancoreRilascio/prova' }] },
  ];
  const chieste = [];
  const leggi = async (url) => { chieste.push(url); return { status: 200, ok: true, json: async () => pagine[chieste.length - 1] }; };
  assert.deepEqual(await A.leggiPubblicate(leggi), ['0.3.12', '0.3.11', '0.3.9']);
  assert.match(chieste[1], /pageToken=a%20b/);
  let n = 0;
  assert.equal(await A.leggiPubblicate(async () => (n++ ? { status: 500, ok: false } : { status: 200, ok: true, json: async () => pagine[0] })), null);
});

// ── Una versione ritirata non arriva ──

test('senza ritiri l\'ultima si scarica e si installa come sempre', perOgniSistema(async (s) => {
  const { u, registro } = await avvia(s);
  assert.deepEqual(u.scaricate, ['0.3.12']);
  if (s.piattaforma === 'linux' || s.modo) {
    await u.chiudi();
    assert.deepEqual(u.installate, ['0.3.12']);
  } else {
    assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), true);
    assert.equal(registro.lanciati.length, 1);
  }
}));

test('l\'ultima è ritirata: arriva l\'ultima buona più nuova di quella in uso', perOgniSistema(async (s) => {
  const { u, registro, ricordo } = await avvia({ ...s, ritirate: ['0.3.12'] });
  assert.deepEqual(u.scaricate, ['0.3.11']);
  await dopoUnGiorno(registro);
  assert.deepEqual(vive('aggiornamento-pronto'), ['0.3.11']);
  if (s.piattaforma === 'win32') assert.equal(ricordo().versione, '0.3.11');
  // Corretta e ripubblicata: il giro dopo legge di nuovo l'ultima vera.
  u.mondo.ultima = '0.3.13';
  for (const e of [u.mondo.suGitHub, u.mondo.pubblicate, u.mondo.ancorate]) if (!e.includes('0.3.13')) e.unshift('0.3.13');
  await u.giro();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.11', '0.3.13']);
}));

test('la sostituta passa gli stessi controlli: senza àncora o tolta da GitHub non si installa', async () => {
  const senzaAncora = await avvia({ ritirate: ['0.3.12'], ancorate: ['0.3.12'] });
  assert.deepEqual(senzaAncora.u.scaricate, []);
  const tolta = await avvia({ ritirate: ['0.3.13', '0.3.14'], ultima: '0.3.14', suGitHub: ['0.3.10', '0.3.11', '0.3.14'], pubblicate: ['0.3.14', '0.3.13', '0.3.12', '0.3.11', '0.3.10'] });
  assert.deepEqual(tolta.u.scaricate, ['0.3.11'], 'la 0.3.12 non è più su GitHub: tocca a quella prima');
});

test('ritirata senza una buona in mezzo: niente scaricamento, niente carta, e mai un ritorno indietro', perOgniSistema(async (s) => {
  for (const automatici of [true, false]) {
    const { u, registro } = await avvia({ ...s, automatici, inUso: '0.3.11', ritirate: ['0.3.12'] });
    assert.deepEqual(vive(), [], 'una carta promette la versione ritirata');
    const c = await U.aggiornaDaChat({ riavvio: true });
    assert.equal(c.esito, 'aggiornato', c.frase);
    await calma();
    assert.deepEqual(u.scaricate, []);
    await u.chiudi();
    assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false);
    assert.deepEqual([u.installate, registro.lanciati], [[], []]);
  }
}));

test('se l\'elenco delle ritirate non si legge non si scarica niente, e «aggiornati» dice di riprovare', async () => {
  const { u, mondo } = await avvia({ ritirate: null });
  assert.deepEqual(u.scaricate, []);
  assert.equal((await U.aggiornaDaChat()).esito, 'errore');
  mondo.ritirate = [];
  await u.giro();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.12']);
});

// ── Già scaricata ──

test('ritirata dopo lo scaricamento: carta e ricordo spariscono, e non si installa da nessuna strada', perOgniSistema(async (s) => {
  const { u, registro, mondo, ricordo } = await avvia(s);
  await dopoUnGiorno(registro);
  assert.deepEqual(vive('aggiornamento-pronto'), ['0.3.12']);
  mondo.ritirate = ['0.3.12', '0.3.11'];
  await u.giro();
  await calma();
  assert.deepEqual(vive(), []);
  assert.equal(ricordo(), null);
  assert.equal((await U.riavviaEAggiorna()).ok, false);
  await u.chiudi();
  assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false);
  assert.deepEqual([u.installate, registro.lanciati], [[], []]);
}));

test('ritirata mentre si scarica: non diventa pronta', async () => {
  const { u, mondo } = await avvia({ automatici: false });
  mondo.duranteLoScarico = async () => { mondo.ritirate = ['0.3.12']; await U.aggiornaRitirate(); };
  await U.installaAggiornamento();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.12']);
  assert.deepEqual(vive('aggiornamento-pronto'), []);
  await u.chiudi();
  assert.deepEqual(u.installate, []);
});

test('all\'avvio: ritirata nella notte non parte; con l\'elenco illeggibile aspetta senza contare un tentativo', async () => {
  const { registro, mondo, ricordo } = await avvia();
  const prima = ricordo();
  mondo.ritirate = null;
  assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false);
  assert.deepEqual(ricordo(), prima);
  mondo.ritirate = ['0.3.12'];
  assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false);
  assert.equal(ricordo(), null);
  assert.deepEqual(vive(), []);
  mondo.ritirate = [];
  assert.equal(await U.installaAllAvvioSeServe({}, { forza: true }), false);
  assert.deepEqual(registro.lanciati, []);
});

test('un installatore cambiato mentre si aspetta l\'elenco non parte, né all\'avvio né da «Riavvia e aggiorna»', async () => {
  for (const [strada, installa] of [
    ['avvio', () => U.installaAllAvvioSeServe({}, { forza: true })],
    ['pulsante', () => U.riavviaEAggiorna()],
  ]) {
    for (const cambiato of [false, true]) {
      const { registro, mondo, ricordo } = await avvia();
      const { file } = ricordo();
      Object.defineProperty(mondo, 'ritirate', { get() { if (cambiato) writeFileSync(file, 'MZ un altro programma'); return []; } });
      await installa();
      assert.equal(registro.lanciati.length, cambiato ? 0 : 1, `${strada}, cambiato: ${cambiato}`);
    }
  }
});

test('alla chiusura l\'elenco si rilegge: ritirata o illeggibile, non si installa', async () => {
  for (const [ritirate, attese] of [[[], ['0.3.12']], [['0.3.12'], []], [null, []]]) {
    for (const s of SISTEMI.slice(1)) {
      const { u, mondo } = await avvia({ piattaforma: s.piattaforma, modo: s.modo });
      mondo.ritirate = ritirate;
      await u.chiudi();
      assert.deepEqual(u.installate, attese, `${s.nome}, ritirate: ${JSON.stringify(ritirate)}`);
    }
  }
  // Su Windows, di serie, alla chiusura non si installa: niente attesa.
  await avvia();
  assert.equal(U.primaDellaChiusura(), null);
});

test('«Riavvia e aggiorna» su una ritirata o senza rete resta aperto e dice perché', async () => {
  const { registro, mondo } = await avvia();
  mondo.ritirate = null;
  assert.match((await U.riavviaEAggiorna()).frase, /manca la rete.*Riprova/);
  mondo.ritirate = ['0.3.12'];
  assert.match((await U.riavviaEAggiorna()).frase, /0\.3\.12 è stata ritirata/);
  assert.deepEqual([registro.lanciati, registro.chiusure], [[], 0]);
});

// ── Le carte dopo un ritiro: quella tolta da Filo torna, quella chiusa dall'utente no ──

const cambia = async (u, mondo, m) => { Object.assign(mondo, m); await u.giro(); await calma(); };

test('da solo spento: ritirata l\'ultima, torna la carta «Installa» di quella buona; rimessa, torna la sua', async () => {
  const { u, mondo } = await avvia({ automatici: false, ultima: '0.3.11' });
  const proposte = () => vive('aggiornamento-disponibile');
  assert.deepEqual(proposte(), ['0.3.11']);
  await cambia(u, mondo, { ultima: '0.3.12' });
  assert.deepEqual(proposte(), ['0.3.12']);
  await cambia(u, mondo, { ritirate: ['0.3.12'] });
  assert.deepEqual(proposte(), ['0.3.11'], 'la buona è rimasta senza carta');
  await cambia(u, mondo, { ritirate: [] });
  assert.deepEqual(proposte(), ['0.3.12'], 'la rimessa è rimasta senza carta');

  // Chiusa dall'utente, non torna nemmeno dopo un ritiro e un ripensamento.
  await globalThis.SN_FILO_MEMORY.dismissNotification(carte.find((n) => !n.dismissed).id);
  await cambia(u, mondo, { ritirate: ['0.3.12', '0.3.11'] });
  await cambia(u, mondo, { ritirate: [] });
  assert.deepEqual(proposte(), []);
});

test('la carta «Riavvia e aggiorna» torna con la versione rimessa, e chiusa dall\'utente non diventa «Installa»', async () => {
  const { u, registro, mondo } = await avvia();
  await dopoUnGiorno(registro);
  await cambia(u, mondo, { ritirate: ['0.3.12', '0.3.11'] });
  assert.deepEqual(vive(), []);
  await cambia(u, mondo, { ritirate: [] });
  assert.deepEqual(vive('aggiornamento-pronto'), ['0.3.12']);

  const b = await avvia({ automatici: false });
  await U.installaAggiornamento();
  await calma();
  assert.deepEqual(vive(), ['0.3.12']);
  await globalThis.SN_FILO_MEMORY.dismissNotification(carte.find((n) => !n.dismissed).id);
  await U.avvisaVersioneNuova('0.3.12');
  assert.deepEqual(vive(), []);
  assert.deepEqual(b.u.scaricate, ['0.3.12']);
});

test('Mac: la versione rimessa ha di nuovo l\'avviso per scaricarla, anche nella stessa sessione', async () => {
  memoriaFinta();
  let ritirate = [];
  const { finto } = U.perProva({ piattaforma: 'darwin', versione: IN_USO, avvisoVero: false, ritirate: async () => ritirate });
  const offre = async () => {
    finto.emit('update-available', { version: '0.3.12', tag: 'v0.3.12', files: [{ url: 'Filo.zip', sha512: 'x' }] });
    await calma();
    finto.emit('error', new Error('firma rifiutata'));
    await calma();
  };
  await offre();
  assert.deepEqual(vive('aggiornamento-mac'), ['0.3.12']);
  // Con l'avviso già lì, «Installa» sulla stessa versione sarebbe una seconda carta che non può funzionare.
  await U.avvisaVersioneNuova('0.3.12');
  assert.deepEqual(vive(), ['0.3.12']);
  ritirate = ['0.3.12'];
  await U.aggiornaRitirate();
  assert.deepEqual(vive(), []);
  ritirate = [];
  await U.aggiornaRitirate();
  let scaricamenti = 0;
  finto.downloadUpdate = async () => { scaricamenti += 1; };
  await offre();
  assert.equal(scaricamenti, 1, 'la sessione la crede ancora ferma');
  assert.deepEqual(vive('aggiornamento-mac'), ['0.3.12']);
});

test('ritirata una versione chiesta con «Installa»: la richiesta se ne va intera, e la sostituta aspetta il suo «Installa»', perOgniSistema(async (s) => {
  const { u, mondo, registro } = await avvia({ ...s, automatici: false });
  await U.installaAggiornamento();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.12']);
  await cambia(u, mondo, { ritirate: ['0.3.12'] });
  assert.deepEqual(u.scaricate, ['0.3.12'], 'la sostituta si scarica senza che l\'utente l\'abbia chiesta');
  assert.deepEqual(vive(), ['0.3.11']);
  assert.deepEqual(vive('aggiornamento-disponibile'), ['0.3.11']);
  const [carta] = U.conStatoAggiornamento(carte.filter((n) => !n.dismissed));
  assert.equal(carta.aggiornamento, undefined, 'la carta promette un\'installazione che nessuno ha chiesto');
  await u.chiudi();
  assert.deepEqual([u.installate, registro.lanciati], [[], []]);

  // Il suo «Installa» fa tutto il giro.
  await U.installaAggiornamento();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.12', '0.3.11']);
  assert.match(carte.find((n) => !n.dismissed).text, /installa/i);
  if (s.piattaforma === 'linux' || s.modo) { await u.chiudi(); assert.deepEqual(u.installate, ['0.3.11']); }
}));

test('«Installa» premuto mentre il controllo scopre il ritiro vale per la versione che trova', async () => {
  // La richiesta di un avvio prima c'è ancora: il controllo dell'avvio, senza rete, non ha potuto toglierla.
  const { u, mondo } = await avvia({ piattaforma: 'linux', automatici: false, chiesta: '0.3.12', ritirate: null });
  mondo.ritirate = ['0.3.12'];
  const r = await U.installaAggiornamento();
  await calma();
  assert.equal(r.versione, '0.3.11');
  await u.chiudi();
  assert.deepEqual(u.installate, ['0.3.11']);
});

// ── Chi ce l'ha già ──

test('chi usa una versione ritirata lo sa una volta sola, e la carta segue la verità', async () => {
  const { u, registro, mondo } = await avvia({ inUso: '0.3.12', ritirate: ['0.3.12'] });
  assert.deepEqual(vive('versione-ritirata'), ['0.3.12']);
  assert.equal(registro.avvisi.filter((t) => /ritirata/.test(t)).length, 1);
  assert.deepEqual(u.scaricate, [], 'tornata a una versione più vecchia');
  const giro = async (ritirate) => { mondo.ritirate = ritirate; await u.giro(); await calma(); };
  await giro(['0.3.12']);
  assert.equal(carte.length, 1);

  U.seguiImpostazioni({ aggiornamenti: { automatici: false } });
  await calma();
  assert.match(carte[0].text, /con «Installa»/, 'la carta promette ancora lo scaricamento da solo');

  // Rimessa: sparisce. Ritirata davvero: torna. Chiusa da chi legge: non torna.
  await giro([]);
  assert.deepEqual(vive(), []);
  await giro(['0.3.12']);
  assert.deepEqual(vive('versione-ritirata'), ['0.3.12']);
  await globalThis.SN_FILO_MEMORY.dismissNotification(carte[0].id);
  await giro(['0.3.12']);
  assert.deepEqual(vive(), []);
});

test('chi usa una ritirata riceve la correzione appena esce, e aggiornato l\'avviso se ne va', async () => {
  const { u, mondo } = await avvia({ inUso: '0.3.12', ritirate: ['0.3.12'] });
  const c = await U.aggiornaDaChat();
  assert.equal(c.esito, 'ritirata');
  assert.match(c.frase, /0\.3\.12.*ritirata/);
  assert.doesNotMatch(c.frase, /è aggiornato/);
  mondo.ultima = '0.3.13';
  for (const e of [mondo.suGitHub, mondo.pubblicate, mondo.ancorate]) if (!e.includes('0.3.13')) e.unshift('0.3.13');
  await u.giro();
  await calma();
  assert.deepEqual(u.scaricate, ['0.3.13']);
  await U.togliAvvisiSuperati('0.3.13');
  assert.deepEqual(vive(), []);
});

test('la frase dell\'avviso non promette da solo dove Filo non si installa da solo', () => {
  const f = (o) => R.fraseRitirata({ versione: '0.3.12', ...o });
  assert.match(f({ piattaforma: 'win32' }), /la scarico da solo/);
  assert.match(f({ piattaforma: 'darwin' }), /l'avviso per scaricarla/);
  assert.match(f({ piattaforma: 'linux', appImageScrivibile: false }), /l'avviso per scaricarla/);
  assert.match(f({ piattaforma: 'win32', automatici: false }), /«Installa»/);
});

// ── La regola sul server ──

test('la regola: la leggono tutti, la scrive solo l\'owner, a parte dall\'àncora; il filtro accetta quello che Filo scrive', () => {
  const regole = readFileSync(join(ROOT, 'firestore.rules'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const blocco = new RegExp(`match /${R.DOC_RITIRATE} \\{([\\s\\S]*?)\\n    \\}`).exec(regole);
  assert.ok(blocco, 'nessuna regola per il documento che Filo legge');
  assert.deepEqual([...blocco[1].matchAll(/allow ([^;]+);/g)].map((m) => m[1]), [
    'read: if true',
    'create, update: if isAdmin() && versioniRitirateValide(request.resource.data) && aperto()',
    'delete: if isAdmin() && aperto()',
  ]);
  const forma = new RegExp(/versioni\.join\(' '\)\.matches\('([^']+)'\)/.exec(regole)[1]);
  for (const v of ['0.3.12', '0.3.12 0.3.9']) assert.match(v, forma);
  for (const v of ['v0.3.12', '0.3', '0.3.12 x', '0.3.12\n', '<b>']) assert.doesNotMatch(v, forma);
});
