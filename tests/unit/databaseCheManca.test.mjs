// A metà del trasloco (#2825.1) il database non c'è, o è nato vuoto: «il documento manca» non è una scelta dell'owner.
// Filo tiene i modelli, le funzioni aperte e gli slot che aveva, e rilegge appena il server torna. Senza il fix restava
// senza modelli fino a mezz'ora e chiudeva la Bacheca fino a un quarto d'ora.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const MAIN = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main');
const auth = require(join(MAIN, 'auth', 'google-auth.js'));
const Defaults = require(join(MAIN, 'services', 'defaultsStore.js'));
const Support = require(join(MAIN, 'services', 'supportModelsStore.js'));
const InPausa = require(join(MAIN, 'services', 'inPausa.js'));

const s = (v) => ({ stringValue: v });
const mappa = (fields) => ({ mapValue: { fields } });
const DOCS = {
  'config/models': { models: mappa({ chat: s('kimi') }), modelRegistry: mappa({ kimi: mappa({ provider: s('openrouter'), model: s('m/kimi') }) }) },
  'config/supportModels': { sanitizer: s('kimi') },
  'config/judgeSecrets': { openrouterKey: s('k') },
  'config/bacheca': { openToAll: { booleanValue: true } },
};
const j = (status, corpo) => ({ ok: status < 400, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
const manca = (message) => j(404, { error: { code: 404, status: 'NOT_FOUND', message } });

const veri = { fetch: globalThis.fetch, admin: auth.isAdmin, token: auth.getIdToken };
let modo; // 'su' | 'cancellato' | 'vuoto' (appena ricreato, chiuso da accendi-nuovo, prima dell'importazione)
let ora;
beforeEach(() => {
  modo = 'su';
  ora = 50_000_000;
  auth.isAdmin = () => false;
  auth.getIdToken = async () => 'tok';
  Defaults._setAdesso(() => ora);
  Support._setAdesso(() => ora);
  InPausa.cancello('bacheca')._setAdesso(() => ora);
  globalThis.fetch = async (url) => {
    const doc = String(url).split('/documents/')[1].split('?')[0];
    if (modo === 'cancellato') return manca('The database (default) does not exist for project filo-8b9cb Please visit …');
    if (modo === 'vuoto' && doc === 'config/manutenzione') return j(200, { fields: { attivo: { booleanValue: true } } });
    if (modo === 'vuoto' || !DOCS[doc]) return manca(`Document "projects/x/databases/(default)/documents/${doc}" not found.`);
    return j(200, { fields: DOCS[doc] });
  };
});
afterEach(() => {
  globalThis.fetch = veri.fetch;
  auth.isAdmin = veri.admin;
  auth.getIdToken = veri.token;
  for (const x of [Defaults, Support, InPausa.cancello('bacheca')]) x._setAdesso(null);
});

const GIORNO = 24 * 60 * 60 * 1000;
for (const buco of ['cancellato', 'vuoto']) {
  test(`database ${buco}: restano i modelli, la Bacheca aperta e gli slot di supporto, e si rilegge appena torna`, async () => {
    await Defaults.refresh();
    await InPausa.cancello('bacheca').rileggiOra();
    assert.equal((await Support.get()).sanitizer, 'kimi');

    modo = buco;
    ora += GIORNO;
    assert.equal((await Defaults.refreshIfStale()).models.chat, 'kimi');
    assert.equal((await InPausa.cancello('bacheca').rileggiOra()).visible, true);
    assert.equal((await Support.get()).sanitizer, 'kimi');

    modo = 'su';
    DOCS['config/models'].models.mapValue.fields.chat = s('nuovo');
    ora += 1000;
    assert.equal((await Defaults.refreshIfStale()).models.chat, 'nuovo', 'non aspetta la mezz’ora');
    DOCS['config/models'].models.mapValue.fields.chat = s('kimi');
  });
}

test('fuori dalla manutenzione un documento che manca resta una risposta: la Bacheca si chiude', async () => {
  await InPausa.cancello('bacheca').rileggiOra();
  const { 'config/bacheca': tolto } = DOCS;
  delete DOCS['config/bacheca'];
  try {
    assert.equal((await InPausa.cancello('bacheca').rileggiOra()).visible, false);
  } finally { DOCS['config/bacheca'] = tolto; }
});
