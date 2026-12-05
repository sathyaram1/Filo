// #1821 giro 1, r3 (#729.1): la decisione che vale finché l'owner non risponde è l'avviso leggero, una striscia che
// non copre la pagina, per i soli campi chiave API sugli Space di Hugging Face. Uno Space che chiede la chiave di
// OpenAI non deve trovarsi sotto l'avviso a pagina piena; uno che chiede la password dell'account sì.

import { test, expect } from '../../fixtures/electron.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';
import { copertura } from '../../helpers/avvisoSito.mjs';
import { finite } from './aiuti.mjs';

const CHIAVE = '<title>Chat con GPT</title><h1>Chat</h1><label>OpenAI API key <input type="password" id="k" style="width:300px"></label><button>Avvia</button>';
const ACCOUNT = '<title>Accesso</title><h1>Posta</h1><label>Email <input id="e"></label><label>Password <input type="password" id="p"></label><button>Accedi</button>';

async function servi(app) {
  await serviSiti(app, { 'qualcuno-chat1821.hf.space': CHIAVE, 'qualcuno-posta1821.hf.space': ACCOUNT }, { schemi: ['https'] });
  await app.evaluate(() => {
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
      llm: async (meta) => (meta.hostedOn && (meta.hasPassword || meta.hasPayment)
        ? { suspicious: true, reasonKey: 'hosted_credentials', reason: null, confidence: 'high' } : { suspicious: false, reason: null }),
    });
    globalThis.SN_SAFEBROWSE.configure = () => {};
  });
}

test('r3 uno Space che chiede la chiave API di OpenAI non resta sotto l\'avviso a pagina piena; la password dell\'account sì', async ({ app, openTab }) => {
  await servi(app);
  await openTab('https://qualcuno-posta1821.hf.space/');
  await expect.poll(async () => (await copertura(app)).coperta, { timeout: 12_000 }).toBe(true);

  await openTab('https://qualcuno-chat1821.hf.space/');
  await finite(app);
  await new Promise((ok) => setTimeout(ok, 2000));
  await finite(app);
  expect((await copertura(app)).coperta).toBe(false);
});
