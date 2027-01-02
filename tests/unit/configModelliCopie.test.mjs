// Filo non resta senza modelli se config/models non si legge (#3305): lettura senza token, rifiuti mai definitivi,
// copia su disco e dell'installer, riletture finché non arriva, motivo in elenco chiuso, frase giusta in chat e home.
// I due casi della segnalazione (token rifiutato; rete assente all'avvio e poi tornata) sono rossi senza il lavoro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const auth = require(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
const Defaults = require(join(ROOT, 'src', 'main', 'services', 'defaultsStore.js'));
const FsDoc = require(join(ROOT, 'src', 'main', 'services', 'firestoreDoc.js'));
const { conLeDueReti } = require(join(ROOT, 'src', 'main', 'services', 'reteDiSistema.js'));
const Arrivo = require(join(ROOT, 'src', 'main', 'services', 'configModelliArrivo.js'));
const IE = require(join(ROOT, 'src', 'main', 'services', 'impostazioniEffettive.js'));
const CM = globalThis.SN_CONFIG_MODELLI;
const CHAT = globalThis.SN_CONST.ACTIONS.FILO_CHAT;

const DOC = Object.freeze({
  models: { [CHAT]: 'alfa, beta' },
  modelRegistry: { alfa: { model: 'qwen/qwen3-32b' }, beta: { model: 'deepseek/deepseek-chat' } },
});
const comeFirestore = (doc) => ({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, FsDoc.toFsValue(v)])) });
const risposta = (status, doc = null) => ({ ok: status >= 200 && status < 300, status, async json() { return comeFirestore(doc || {}); }, async text() { return ''; } });

// Ogni prova parte da zero: nessuna copia in memoria, copie su disco dove dice lei, orologio finto, rete finta.
async function scena({ disco = '', installer = '', rete, ripiego = null, contatori = null }, fn) {
  const dir = cartellaTemporanea('filo-config-modelli-');
  const orig = { fetch: global.fetch, token: auth.getIdToken, admin: auth.isAdmin, cont: globalThis.SN_CONTATORI_MAIN };
  let ora = 1_800_000_000_000;
  const esiti = [];
  const chiamate = [];
  try {
    const p = { disco: join(dir, 'config-modelli.json'), installer: join(dir, 'installer.json') };
    if (disco) writeFileSync(p.disco, disco);
    if (installer) writeFileSync(p.installer, installer);
    Arrivo._setPercorsi(p);
    Defaults._azzeraCopie();
    Defaults._setAdesso(() => ora);
    Defaults._setRiletture({ fallita: () => esiti.push('fallita'), riuscita: () => esiti.push('riuscita') });
    FsDoc._setTimeoutLettura(200);
    auth.getIdToken = async () => 'token-che-il-server-rifiuta';
    auth.isAdmin = () => false;
    globalThis.SN_CONTATORI_MAIN = contatori || undefined;
    global.fetch = conLeDueReti(async (url, opts) => {
      chiamate.push({ url: String(url), auth: Boolean(opts && opts.headers && opts.headers.Authorization) });
      return rete.fn(String(url), opts || {});
    }, { sistema: () => ripiego, diretto: async () => true });
    await fn({ p, esiti, chiamate, avanza: (ms) => { ora += ms; } });
  } finally {
    global.fetch = orig.fetch; auth.getIdToken = orig.token; auth.isAdmin = orig.admin;
    globalThis.SN_CONTATORI_MAIN = orig.cont;
    Arrivo._setPercorsi(null); Defaults._setAdesso(null); Defaults._setRiletture(null);
    FsDoc._setTimeoutLettura(null);
    Defaults._azzeraCopie();
    togliCartella(dir);
  }
}
const copia = (doc) => JSON.stringify({ v: 1, doc });
const letture = (chiamate) => chiamate.filter((c) => c.url.includes('config/models')).length;

test('token rifiutato dal server: config/models si legge senza token e i modelli arrivano', async () => {
  const rete = { fn: (u, o) => (o.headers && o.headers.Authorization ? risposta(401) : risposta(200, DOC)) };
  await scena({ rete }, async ({ chiamate, avanza }) => {
    await Defaults.refresh();
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta', 'la chat ha i suoi modelli');
    assert.ok(chiamate.filter((c) => c.url.includes('config/models')).every((c) => !c.auth), 'il documento pubblico non porta il token');
    assert.equal(Defaults.get().configNonArrivata, undefined);
    avanza(60_000);
    await Defaults.getSubito();
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta');
  });
});

test('un 401, 403, 429 o 5xx sul documento pubblico non è definitivo: la richiesta dopo rilegge', async () => {
  for (const status of [401, 403, 429, 503]) {
    let stato = status;
    const rete = { fn: () => risposta(stato, DOC) };
    await scena({ rete }, async ({ chiamate, esiti, avanza }) => {
      await Defaults.refresh();
      assert.ok(Defaults.configNonArrivata());
      assert.equal(Defaults.get().configNonArrivata.motivo, CM.motivoDaRisposta(status));
      assert.deepEqual(esiti, ['fallita'], 'parte la rilettura in sottofondo');
      stato = 200;
      avanza(60_000);
      const prima = letture(chiamate);
      await Defaults.getSubito();
      assert.equal(letture(chiamate), prima + 1, 'dopo un minuto la pagina Modelli rilegge davvero');
      assert.equal(Defaults.get().models[CHAT], 'alfa, beta');
      assert.equal(esiti.at(-1), 'riuscita');
    });
  }
});

test('rete assente all\'avvio e poi tornata: chi sta per chiamare un modello rilegge senza aprire la pagina Modelli', async () => {
  let rotta = true;
  const rete = { fn: () => { if (rotta) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); return risposta(200, DOC); } };
  await scena({ rete }, async ({ chiamate, avanza }) => {
    await Defaults.refresh();
    assert.deepEqual(Defaults.get().configNonArrivata, { motivo: 'nome' });
    rotta = false;
    // Subito dopo il fallimento il freno tiene una raffica su una lettura sola.
    const prima = letture(chiamate);
    await Defaults.rileggiSeMai();
    assert.equal(letture(chiamate), prima, 'nei due secondi dopo un fallimento non si riprova');
    avanza(3000);
    await Defaults.rileggiSeMai();
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta', 'a rete tornata i modelli arrivano');
    // Con la configurazione in mano non si chiede più niente.
    const dopo = letture(chiamate);
    avanza(3000);
    await Defaults.rileggiSeMai();
    assert.equal(letture(chiamate), dopo);
  });
});

test('le impostazioni effettive rileggono la configurazione mai arrivata prima di arrendersi (la chat, «Riprova»)', async () => {
  let rotta = true;
  const rete = { fn: () => { if (rotta) throw new TypeError('fetch failed'); return risposta(200, DOC); } };
  const S = globalThis.SN_STORAGE;
  const getSettings = S.getSettings;
  S.getSettings = async () => ({ useDefaultModels: true, apiKeys: { openrouter: 'k-prova' } });
  try { await scena({ rete }, async ({ avanza }) => {
    await Defaults.refresh();
    const senza = await IE.getEffectiveSettings();
    assert.ok(senza.configNonArrivata, 'senza rete le impostazioni lo dicono');
    assert.equal(globalThis.SN_CONST.whyCannotServe(senza, [CHAT]), 'config');
    const e = IE.erroreModello(senza, CHAT, []);
    assert.equal(e.message, CM.FRASE);
    assert.equal(e.configAssente, true);
    assert.equal(globalThis.SN_CHAT_ERRORS.rimedio({ code: e.code, configAssente: true }), '', 'niente Opzioni accanto: rimedia Riprova');
    assert.ok(!/Opzioni|predefiniti/.test(e.message));
    rotta = false;
    avanza(3000);
    const con = await IE.getEffectiveSettings();
    assert.equal(con.configNonArrivata, undefined);
    assert.equal(con.models[CHAT], 'alfa, beta', 'il turno dopo ha il suo modello');
  }); } finally { S.getSettings = getSettings; }
});

test('copia su disco usata all\'avvio senza rete; la lettura riuscita la sostituisce e un modello tolto sparisce', async () => {
  let rotta = true;
  const tolto = { models: { [CHAT]: 'beta' }, modelRegistry: { beta: DOC.modelRegistry.beta } };
  const rete = { fn: () => { if (rotta) throw new TypeError('fetch failed'); return risposta(200, tolto); } };
  await scena({ disco: copia(DOC), rete }, async ({ p }) => {
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta', 'prima ancora della rete valgono i modelli della copia');
    assert.equal(Defaults.fonteModelli(), 'disco');
    assert.equal(Defaults.configNonArrivata(), false);
    await Defaults.refresh();
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta', 'una lettura fallita non tocca la copia');
    rotta = false;
    await Defaults.refresh();
    assert.equal(Defaults.get().models[CHAT], 'beta');
    assert.ok(!('alfa' in Defaults.get().modelRegistry), 'il modello tolto dall\'owner non resta');
    for (let i = 0; i < 50 && !readFileSync(p.disco, 'utf8').includes('"beta"}'); i += 1) await new Promise((r) => setTimeout(r, 20));
    const salvata = JSON.parse(readFileSync(p.disco, 'utf8')).doc;
    assert.deepEqual(Object.keys(salvata.modelRegistry), ['beta'], 'la copia su disco segue l\'ultima lettura buona');
  });
});

test('copia rovinata ignorata senza bloccare l\'avvio; c\'è quella dell\'installer', async () => {
  const rete = { fn: () => { throw new TypeError('fetch failed'); } };
  await scena({ disco: '{non è json', rete }, async () => {
    assert.doesNotThrow(() => Defaults.get());
    assert.ok(Defaults.configNonArrivata());
  });
  await scena({ disco: copia({ models: {}, modelRegistry: {} }), installer: copia(DOC), rete }, async () => {
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta', 'una copia vuota non vale: si passa a quella dell\'installer');
    assert.equal(Defaults.fonteModelli(), 'installer');
  });
});

test('un documento letto senza modelli non sovrascrive la copia buona su disco', async () => {
  const rete = { fn: () => risposta(200, { provider: 'openrouter' }) };
  await scena({ disco: copia(DOC), rete }, async ({ p }) => {
    await Defaults.refresh();
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(JSON.parse(readFileSync(p.disco, 'utf8')).doc, DOC);
  });
});

test('la copia su disco tiene solo config/models: mai i segreti', async () => {
  const rete = { fn: (u) => (u.includes('config/secrets') ? risposta(200, { apiKeys: { openrouter: 'sk-vera' } }) : risposta(200, DOC)) };
  await scena({ rete }, async ({ p }) => {
    auth.isAdmin = () => true;
    await Defaults.refresh();
    for (let i = 0; i < 50 && !existsSync(p.disco); i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.ok(!readFileSync(p.disco, 'utf8').includes('sk-vera'));
  });
});

test('fetch di Node fermo su un certificato: si riprova con la rete del sistema, e si conta solo se non arriva', async () => {
  const contati = [];
  const contatori = { erroreVisto: (k) => { contati.push(k); return true; } };
  const certificato = Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } });
  const rete = { fn: () => { throw certificato; } };
  await scena({ rete, ripiego: async () => risposta(200, DOC), contatori }, async () => {
    await Defaults.refresh();
    assert.equal(Defaults.get().models[CHAT], 'alfa, beta');
    assert.deepEqual(contati, [], 'una lettura riuscita non è un errore visto');
  });
  await scena({ rete, contatori }, async () => {
    contati.length = 0;
    await Defaults.refresh();
    await Defaults.refresh();
    assert.deepEqual(contati, ['config:certificato'], 'lo stesso motivo si conta una volta per episodio');
    assert.ok(globalThis.SN_CONTATORI.erroreVisto('config:certificato'), 'la chiave passa l\'elenco chiuso dei contatori');
    assert.equal(globalThis.SN_CONTATORI.erroreVisto('config:qualunque'), '');
  });
});

test('un tempo scaduto non si ripete sulla rete del sistema: l\'attesa resta quella di una lettura', async () => {
  let viaSistema = 0;
  const rete = { fn: () => new Promise(() => {}) };
  await scena({ rete, ripiego: async () => { viaSistema += 1; return risposta(200, DOC); } }, async () => {
    await Defaults.refresh();
    assert.equal(viaSistema, 0, 'una lettura sola col suo tetto, non due');
    assert.ok(Defaults.configNonArrivata());
  });
});

test('senza percorsi dati a mano la copia va nella cartella dati di Filo, e da lì si rilegge', async () => {
  const DatiFilo = require(join(ROOT, 'src', 'main', 'services', 'datiFilo.js'));
  const dir = cartellaTemporanea('filo-cartella-dati-');
  try {
    DatiFilo._perLeProve.cartella(dir);
    Arrivo._setPercorsi(null);
    assert.equal(await Arrivo.salvaCopia(DOC), true);
    assert.ok(existsSync(join(dir, Arrivo.NOME_COPIA)), 'la copia sta nella cartella dati');
    const c = Arrivo.caricaCopia();
    assert.equal(c && c.fonte, 'disco');
    assert.deepEqual(c.doc, DOC);
  } finally {
    DatiFilo._perLeProve.cartella(null);
    togliCartella(dir);
  }
});

test('il motivo di una lettura fallita sta nell\'elenco chiuso e si dice a parole', () => {
  const casi = [
    [{ cause: { code: 'ENOTFOUND' } }, 'nome'],
    [new Error('net::ERR_NAME_NOT_RESOLVED'), 'nome'],
    [new Error('net::ERR_CERT_AUTHORITY_INVALID'), 'certificato'],
    [{ cause: { code: 'SELF_SIGNED_CERT_IN_CHAIN' } }, 'certificato'],
    [{ cause: { code: 'ECONNREFUSED' } }, 'rifiutata'],
    [Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }), 'tempo'],
    [new TypeError('fetch failed'), 'rete'],
  ];
  for (const [e, atteso] of casi) assert.equal(CM.motivoDaErrore(e), atteso, JSON.stringify(e.message || e));
  for (const m of CM.MOTIVI) {
    assert.ok(CM.IN_PAROLE[m], `${m} ha le sue parole`);
    assert.ok(!/\d{3}|fornitore|chiave api/i.test(CM.IN_PAROLE[m]), `${m}: niente numeri di errore`);
  }
  assert.ok(CM.spiegazione('tempo').includes(CM.IN_PAROLE.tempo));
  assert.ok(CM.FRASE.includes(CM.PAROLA), 'la parola in corsivo sta nella frase');
});

test('le riletture in sottofondo crescono, non si accavallano, e partono subito quando torna la rete', async () => {
  const timer = [];
  let intervallo = null;
  let online = false;
  let lanci = 0;
  const timers = {
    setTimeout: (fn, ms) => { const t = { fn, ms }; timer.push(t); return t; },
    clearTimeout: (t) => { const i = timer.indexOf(t); if (i >= 0) timer.splice(i, 1); },
    setInterval: (fn) => { intervallo = fn; return {}; },
    clearInterval: () => { intervallo = null; },
  };
  const r = Arrivo.creaRiletture({ rileggi: () => { lanci += 1; }, online: () => online, timers });
  r.fallita();
  r.fallita();
  assert.deepEqual(timer.map((t) => t.ms), [5000], 'una sola rilettura in attesa');
  timer.shift().fn();
  r.fallita();
  assert.deepEqual(timer.map((t) => t.ms), [15000], 'la seconda attesa è più lunga');
  online = true;
  intervallo();
  await new Promise((res) => setImmediate(res));
  assert.equal(lanci, 2, 'la rete tornata fa partire la rilettura senza aspettare');
  assert.equal(timer.length, 0);
  r.riuscita();
  assert.equal(intervallo, null, 'a lettura riuscita la guardia si ferma');
});

test('la copia dell\'installer: valida solo con catene e registro', () => {
  assert.equal(CM.copiaValida(DOC), true);
  assert.equal(CM.copiaValida({ models: { [CHAT]: '' }, modelRegistry: DOC.modelRegistry }), false);
  assert.equal(CM.copiaValida({ models: DOC.models }), false);
  assert.equal(CM.copiaValida(null), false);
  const dir = cartellaTemporanea('filo-config-installer-');
  try {
    mkdirSync(dir, { recursive: true });
    const f = join(dir, 'c.json');
    writeFileSync(f, '\uFEFF' + copia(DOC));
    assert.deepEqual(Arrivo.leggiCopia(f), DOC, 'un BOM davanti non la rende illeggibile');
  } finally { togliCartella(dir); }
});
