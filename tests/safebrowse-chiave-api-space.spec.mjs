// #729.1 — Uno Space di Hugging Face che chiede solo una chiave API ha l'avviso leggero, in basso, che non copre la
// pagina (decisione provvisoria D-369); uno che chiede la password dell'account, o la chiave accanto a una password,
// resta sotto l'avviso a pagina piena, anche quando la password compare dopo, dietro un pulsante.

import { test, expect } from './fixtures/electron.mjs';
import { serviSiti } from './helpers/reteChiusa.mjs';
import { copertura } from './helpers/avvisoSito.mjs';
import { finite, clicVero } from './helpers/sitiConNomi.mjs';

const CHIAVE = '<title>Chat con GPT</title><h1>Chat</h1><label>OpenAI API key <input type="password" id="k" style="width:300px" placeholder="sk-..."></label><button>Avvia</button>';
const POI_PASSWORD = '<title>Chat con GPT</title><h1>Chat</h1><label>OpenAI API key <input type="password" id="k" style="width:300px"></label>'
  + '<button id="entra" onclick="this.insertAdjacentHTML(\'afterend\', \'<label>Password <input type=password id=p></label>\')">Entra col tuo account</button>';
const ACCOUNT = '<title>Accesso</title><h1>Posta</h1><label>Email <input id="e"></label><label>Password <input type="password" id="p"></label><button>Accedi</button>';
const ENTRAMBE = '<title>Tutte e due</title><label>OpenAI API key <input type="password" id="k"></label><label>Password <input type="password" id="p"></label>';
const SPAZIO = (nome) => `<h1>${nome}</h1><iframe src="https://qualcuno-${nome}.hf.space/?__theme=light" width="600" height="400"></iframe>`;

async function servi(app) {
  await serviSiti(app, {
    'huggingface.co/spaces/qualcuno/chat729': SPAZIO('chat729'),
    'huggingface.co/spaces/qualcuno/posta729': SPAZIO('posta729'),
    'qualcuno-chat729.hf.space': CHIAVE,
    'qualcuno-posta729.hf.space': ACCOUNT,
    'qualcuno-dirette729.hf.space': CHIAVE,
    'qualcuno-entrambe729.hf.space': ENTRAMBE,
    'qualcuno-poi729.hf.space': POI_PASSWORD,
    'huggingface.co/spaces/qualcuno/entrambe729': SPAZIO('entrambe729'),
  }, { schemi: ['https'] });
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.SN_SAFEBROWSE.setProviders({
      sandbox: null,
      llm: async (meta) => (meta.hostedOn && (meta.hasPassword || meta.hasPayment)
        ? { suspicious: true, reasonKey: 'hosted_credentials', reason: null, confidence: 'high' } : { suspicious: false, reason: null }),
    });
    globalThis.__striscia = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const manda = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, dati, ...resto) => {
      if (canale === 'shell:toast' && dati && dati.opts && dati.opts.key === 'chiave-api-space') globalThis.__striscia.push(dati.text);
      return manda(canale, dati, ...resto);
    };
  });
}

const livello = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).sbLevel || null;
});
const striscia = (app) => app.evaluate(() => globalThis.__striscia);

test('uno Space che chiede la chiave API: avviso leggero una volta, la pagina resta scoperta; la password dell\'account copre', async ({ app, openTab }) => {
  await servi(app);
  await openTab('https://huggingface.co/spaces/qualcuno/posta729');
  await expect.poll(() => livello(app), { timeout: 12_000 }).toBe('sospetto');
  expect((await copertura(app)).coperta).toBe(true);
  expect(await striscia(app)).toEqual([]);

  const t0 = Date.now();
  await openTab('https://huggingface.co/spaces/qualcuno/chat729');
  await expect.poll(() => striscia(app), { timeout: 12_000 }).toEqual([expect.stringContaining('chiave API')]);
  console.log(`[misura] avviso leggero sullo Space: ${Date.now() - t0} ms`);
  await new Promise((ok) => setTimeout(ok, 4000));
  await finite(app);
  expect((await copertura(app)).coperta).toBe(false);
  expect((await striscia(app)).length, 'una volta per pagina, anche se il riquadro si riguarda').toBe(1);
});

test('lo Space aperto al suo indirizzo: la chiave sola ha l\'avviso leggero; la chiave accanto a una password copre la pagina', async ({ app, openTab }) => {
  await servi(app);
  await openTab('https://qualcuno-dirette729.hf.space/');
  await expect.poll(() => striscia(app), { timeout: 12_000 }).toHaveLength(1);
  await finite(app);
  expect((await copertura(app)).coperta).toBe(false);

  await openTab('https://huggingface.co/spaces/qualcuno/entrambe729');
  await expect.poll(() => livello(app), { timeout: 12_000 }).toBe('sospetto');
  expect((await copertura(app)).coperta).toBe(true);
  expect(await striscia(app)).toHaveLength(1);
});

test('uno Space con la sola chiave API che dopo un pulsante chiede la password dell\'account: dall\'avviso leggero a quello pieno', async ({ app, openTab }) => {
  await servi(app);
  await openTab('https://qualcuno-poi729.hf.space/');
  await expect.poll(() => striscia(app), { timeout: 12_000 }).toHaveLength(1);
  await finite(app);
  expect((await copertura(app)).coperta).toBe(false);
  expect(await livello(app)).not.toBe('sospetto');

  // Il pulsante mostra la password; l'utente ci entra per scriverla.
  await clicVero(app, '#entra');
  const t0 = Date.now();
  await clicVero(app, '#p');
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs; const orig = tm.safebrowseGet.bind(tm);
    globalThis.__dbg = []; tm.safebrowseGet = (...a) => { const r = orig(...a); globalThis.__dbg.push([a[1], a[2], r && r.level]); return r; };
  });
  await new Promise((ok) => setTimeout(ok, 3000));
  console.log('DBG', JSON.stringify(await app.evaluate(() => globalThis.__dbg)));
  console.log('DBG2', JSON.stringify(await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.executeJavaScript('[!!document.querySelector("#p"), document.activeElement && document.activeElement.id, document.body.innerHTML.length]');
  })));
  await expect.poll(() => livello(app), { timeout: 12_000 }).toBe('sospetto');
  await expect.poll(async () => (await copertura(app)).coperta, { timeout: 5000 }).toBe(true);
  console.log(`[misura] avviso pieno dopo la password comparsa: ${Date.now() - t0} ms`);
});
