// Il riattacco dei file per Mac e Linux costruisce solo una versione uscita davvero (#3779): accanto ai segreti del rilascio
// non deve girare codice mai passato da main. Git vero in una cartella temporanea; GitHub e registro delle impronte finti.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { scegli, numeroScritto, registroVero } from '../../scripts/release-bersaglio.mjs';

let dir;
let uscito;
let maiFuso;

const git = (...a) => {
  const r = spawnSync('git', ['-C', dir, '-c', 'user.name=p', '-c', 'user.email=p@p', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};

const PUBBLICATA = async () => ({ ok: true, status: 200, json: async () => ({ draft: false }) });
const VUOTO = async () => ({ letta: true, impronte: null, altre: true });

async function prova(env, opzioni = {}) {
  const uscite = {};
  let errore = '';
  try {
    await scegli({
      env: { GITHUB_REPOSITORY: 'o/Filo', PIATTAFORMA: 'Mac', ...env },
      scrivi: (k, v) => { uscite[k] = v; },
      git: (a) => git(...a), fetchImpl: PUBBLICATA, registro: VUOTO, attese: [], ...opzioni,
    });
  } catch (e) { errore = e.message; }
  return { uscite, errore };
}
const aMano = (versione, opzioni, env = {}) => prova({ A_MANO: 'true', VERSIONE_A_MANO: versione, ...env }, opzioni);

describe('a quale versione si attaccano i file', () => {
  before(() => {
    dir = cartellaTemporanea('filo-bersaglio-');
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'uscita');
    uscito = git('rev-parse', 'HEAD');
    git('tag', 'v0.2.229');
    git('commit', '-q', '--allow-empty', '-m', 'dopo');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('checkout', '-q', '-b', 'mai-fuso');
    git('commit', '-q', '--allow-empty', '-m', 'mai fuso');
    maiFuso = git('rev-parse', 'HEAD');
    git('tag', 'v0.2.230');
    git('branch', 'v0.2.231');
    git('branch', 'v0.2.229');
  });
  after(() => togliCartella(dir));

  test('a mano: il numero, anche con spazi e senza «v», dà la versione e il commit del suo tag', async () => {
    assert.equal(numeroScritto(' 0.2.229\n'), 'v0.2.229');
    for (const scritto of ['v0.2.229', ' 0.2. 229 ']) {
      const { uscite, errore } = await aMano(scritto);
      assert.equal(errore, '');
      assert.deepEqual(uscite, { versione: 'v0.2.229', codice: uscito }, 'un ramo con lo stesso nome non vince sul tag');
    }
  });

  test('appena uscita: il commit che ha costruito Windows', async () => {
    const env = { A_MANO: 'false', VERSIONE_APPENA_USCITA: 'v0.2.231', COMMIT_APPENA_USCITO: uscito };
    assert.deepEqual(await prova(env), { uscite: { versione: 'v0.2.231', codice: uscito }, errore: '' });
    assert.match((await prova({ ...env, COMMIT_APPENA_USCITO: maiFuso })).errore, /non sta nella storia di main/);
  });

  test('un ramo, un commit o un numero malformato non passano, e non esce niente da costruire', async () => {
    for (const scritto of ['', '  ', 'main', 'mai-fuso', maiFuso, 'v0.2', '0.2.229-rc1', 'v0.2.229"; id; "', 'refs/heads/v0.2.231', '../v0.2.229']) {
      const { uscite, errore } = await aMano(scritto);
      assert.notEqual(errore, '', `«${scritto}» è passato`);
      assert.deepEqual(uscite, {}, `«${scritto}»`);
    }
  });

  test('un tag che non c\'è, un ramo con quel nome, un tag fuori da main: ci si ferma, ma l\'avviso sa la versione', async () => {
    for (const [versione, motivo] of [['v9.9.9', /non esiste/], ['v0.2.231', /non esiste/], ['v0.2.230', /non sta nella storia di main/]]) {
      const { uscite, errore } = await aMano(versione);
      assert.match(errore, motivo);
      assert.deepEqual(uscite, { versione });
    }
  });

  test('una release non pubblicata, o che GitHub non fa leggere, ferma', async () => {
    const risponde = (status, corpo = {}) => async () => ({ ok: status === 200, status, json: async () => corpo });
    for (const fetchImpl of [risponde(404), risponde(200, { draft: true }), risponde(500), async () => { throw new Error('rete'); }]) {
      const { uscite, errore } = await aMano('v0.2.229', { fetchImpl });
      assert.match(errore, /pubblicata/);
      assert.equal(uscite.codice, undefined);
    }
  });

  test('impronte già registrate per quella piattaforma: ci si ferma; per un\'altra no; registro muto: ci si ferma', async () => {
    const con = (nome) => ({ registro: async () => ({ letta: true, impronte: { [nome]: 'x' }, altre: true }) });
    const gia = await aMano('v0.2.229', con('Filo-Mac.zip'));
    assert.match(gia.errore, /già l'impronta registrata.*versione nuova/);
    assert.equal(gia.uscite.codice, undefined);
    assert.equal((await aMano('v0.2.229', con('Filo-Setup.exe'))).uscite.codice, uscito);
    assert.match((await aMano('v0.2.229', { registro: async () => ({ letta: false }) })).errore, /registro delle impronte non risponde/);
    // «Re-run failed jobs» ricostruisce sulla strada automatica: stesso rischio.
    const env = { VERSIONE_APPENA_USCITA: 'v0.2.229', COMMIT_APPENA_USCITO: uscito, GITHUB_RUN_ATTEMPT: '2' };
    assert.match((await prova(env, con('Filo-Mac.zip'))).errore, /versione nuova/);
  });

  test('il registro si legge allo stesso indirizzo e con gli stessi nomi dell\'app', async () => {
    const { leggiAncora } = createRequire(import.meta.url)('../../src/main/ancoraRilascio.js');
    const chiesti = [];
    const voce = { mapValue: { fields: { sha512: { stringValue: 'x' } } } };
    const richiesta = async (url) => {
      chiesti.push(url);
      return { ok: true, status: 200, json: async () => ({ fields: { file: { mapValue: { fields: { 'Filo-Mac.zip': voce } } } } }) };
    };
    const app = await leggiAncora('v0.2.229', richiesta);
    const qui = await registroVero('v0.2.229', richiesta);
    assert.equal(chiesti[1], chiesti[0]);
    assert.deepEqual(Object.keys(qui.impronte), Object.keys(app.impronte));
    assert.match((await aMano('v0.2.229', { registro: (v) => registroVero(v, richiesta) })).errore, /versione nuova/);
    assert.deepEqual(await registroVero('v0.2.229', async () => ({ ok: false, status: 500 })), { letta: false });
  });
});
