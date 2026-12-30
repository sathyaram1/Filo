// Raccolta dei percorsi spenta (#897): a fine sessione niente «Ha funzionato?», niente modelli
// di pulizia, coda vecchia buttata all'avvio; la lettura dei percorsi resta. Il sito ha un nome
// da Internet che porta al server di prova: da 127.0.0.1 la raccolta non partirebbe comunque.

import { test as base, expect, chiudiApp, argomentiScala } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { chatAccanto } from './helpers/chatAccanto.mjs';
import { paginaDelloStrato } from './helpers/riquadri.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITO = 'negozio-felice.it';
const DOMANDA = 'dove sono le impostazioni avanzate?';
const INTENTO_ALTRUI = 'aprire le impostazioni avanzate del negozio';

const test = base.extend({
  semeDisco: [null, { option: true }],
  app: async ({ semeDisco }, use) => {
    const userData = cartellaTemporanea('filo-test-');
    if (semeDisco) writeFileSync(join(userData, 'storage.json'), JSON.stringify(semeDisco));
    const app = await electron.launch({
      args: [...argomentiScala, `--host-resolver-rules=MAP ${SITO} 127.0.0.1`, '.'],
      cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
    });
    await use(app);
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  },
});

const PAGINA = `<!doctype html><html><head><title>Negozio felice</title></head><body>
  <h1>Il tuo account</h1>
  <details id="avanzate"><summary>Impostazioni avanzate</summary><p>Lingua, notifiche, privacy.</p></details>
</body></html>`;

// Modello finto nel processo principale: l'agente Aiuto apre la sezione e
// chiude la sessione; i due modelli della pulizia si riconoscono dal prompt.
// I percorsi «di altri» per il sito arrivano dalla lettura, sostituita qui.
async function preparaMain(app) {
  await app.evaluate(async (_e, { sito, intento }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.HELP]: 'deepseek-flash',
        [C.ACTIONS.HELP_INTENT_GUESS]: 'deepseek-flash',
        [C.ACTIONS.HELP_INTENT_JUDGE]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PATHS.listByDomain = async (d) => (d === sito ? [{
      domain: sito, initialUrl: '/account', intent: intento,
      steps: [{ selector: '#avanzate', action: 'reveal' }], success: true,
    }] : []);
    globalThis.__chiamate = [];
    const finto = async ({ messages }) => {
      const testo = JSON.stringify(messages);
      // in sottofondo Filo chiama i modelli anche per altro (il controllo dei siti)
      const pulizia = /informazioni programmatiche su un percorso di navigazione|Sei un giudice di sicurezza/.test(testo);
      globalThis.__chiamate.push({ pulizia, testo });
      const risposta = pulizia
        ? (testo.includes('Sei un giudice') ? '{"ok":true}' : intento)
        : JSON.stringify({ text: 'Eccole, le ho aperte.', status: 'done', highlight: { selector: '#avanzate', action: 'reveal', note: 'Qui' } });
      return { text: risposta, model: 'finto', provider: 'finto', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { sito: SITO, intento: INTENTO_ALTRUI });
}

async function apriSito(openTab, testServer) {
  const u = new URL(testServer.html(PAGINA));
  u.hostname = SITO;
  const page = await openTab(u.href);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return { page, url: u.href };
}

// Alt+H apre la chat accanto alla pagina (#2259); la guida passo passo, l'unica che raccoglie percorsi, la apre quella
// chat con questo comando, nello strato sopra la scheda.
async function apriGuidaDallaChat(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    t.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
  });
  await chatAccanto(app);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__filoShortcuts.dispatch('guida-sulla-pagina', BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito), 'chat');
  });
}

// Chi chiede alla porta «da qui si raccoglie?» e chi manda un percorso: le due
// richieste della sidebar, viste dove arrivano.
async function spiaRaccolta(app) {
  await app.evaluate(() => {
    const PC = globalThis.SN_PATHS_COLLECTOR;
    globalThis.__porta = [];
    globalThis.__salvati = 0;
    const porta = PC.raccoglibile;
    PC.raccoglibile = async (u) => { const r = await porta(u); globalThis.__porta.push(r); return r; };
    const salva = PC.collectAndSave;
    PC.collectAndSave = async (a) => { globalThis.__salvati += 1; return salva(a); };
  });
}

test('una sessione dell’Aiuto finita con un passo eseguito non chiede «Ha funzionato?» e non paga la pulizia', async ({ app, openTab, testServer }) => {
  await preparaMain(app);
  await spiaRaccolta(app);
  const { page } = await apriSito(openTab, testServer);
  await apriGuidaDallaChat(app);
  const aiuto = await paginaDelloStrato(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });
  await aiuto.fill('.sn-sidebar-input textarea', DOMANDA);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');

  // il passo c'è stato davvero: la sezione si è aperta e la chat lo dice
  await expect(page.locator('#avanzate')).toHaveAttribute('open', '', { timeout: 15000 });
  await expect(aiuto.locator('.sn-sidebar-log').last()).toContainText('sezione aperta');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').filter({ hasText: 'Eccole, le ho aperte.' })).toHaveCount(1);

  // la sessione è finita e la porta ha risposto: a raccolta spenta, no
  await expect.poll(() => app.evaluate(() => globalThis.__porta.length), { timeout: 10000 }).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await expect(aiuto.locator('.sn-sidebar-feedback')).toHaveCount(0);
  await expect(aiuto.getByText('Ha funzionato?')).toHaveCount(0);
  const porta = await app.evaluate(() => globalThis.__porta[0]);
  expect(porta.ok).toBe(false);
  expect(porta.reason).toMatch(/spenta/);
  expect(await app.evaluate(() => globalThis.__salvati), 'nessun save_path').toBe(0);

  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  expect(chiamate.filter((c) => c.pulizia), 'nessuna chiamata HELP_INTENT_GUESS né HELP_INTENT_JUDGE').toEqual([]);

  // la lettura resta: i percorsi del sito sono nel prompt dell'agente
  const agente = chiamate.filter((c) => !c.pulizia).map((c) => c.testo);
  expect(agente.some((t) => t.includes('<<<PERCORSI_CONDIVISI>>>') && t.includes(INTENTO_ALTRUI))).toBe(true);

  await aiuto.screenshot({ path: 'tests/.shots/897-aiuto-senza-domanda.png' });
});

test('un save_path arrivato comunque non paga nessun modello e non mette niente in coda', async ({ app, openTab, testServer }) => {
  await preparaMain(app);
  const { url } = await apriSito(openTab, testServer);
  const esito = await app.evaluate(async (_e, { url, domanda }) => {
    const risposta = await globalThis.__filoHandlers.handleMessage({
      type: globalThis.SN_MSG.MSG.SAVE_PATH,
      payload: { session: {
        rawUrl: url,
        rawSteps: [{ selector: '#avanzate', action: 'reveal' }],
        rawUserMessages: [domanda],
        success: true,
      } },
    }, { url, wc: { _filoGestoUiAlle: Date.now() } }); // dal sito vuole il clic sul «Ha funzionato?» (#589.1)
    // la raccolta gira in sottofondo dopo la risposta: le si lascia il tempo
    await new Promise((r) => setTimeout(r, 1000));
    return {
      risposta,
      chiamate: globalThis.__chiamate.filter((c) => c.pulizia).length,
      coda: globalThis.SN_PATHS_COLLECTOR.inCoda(),
      disco: await globalThis.SN_STORAGE.getRaw('pathsOutbox', []),
    };
  }, { url, domanda: DOMANDA });
  expect(esito.risposta && esito.risposta.ok).toBe(true);
  expect(esito.chiamate).toBe(0);
  expect(esito.coda).toBe(0);
  expect(esito.disco).toEqual([]);
});

test.describe('con dei percorsi in coda da una versione precedente', () => {
  const ora = Date.now();
  test.use({ semeDisco: { pathsOutbox: [1, 2, 3].map((i) => ({
    id: `p_${i}`, domain: 'negoziofelice.it', initialUrl: '/account', intent: 'vedere gli ordini',
    steps: [{ selector: '#ordini', action: 'click' }], success: true,
    accodatoIl: ora - i * 3600_000, nonPrimaDi: ora - 60_000,
  })) } });

  test('all’avvio la coda si svuota, sul disco compreso', async ({ app }) => {
    await expect.poll(
      () => app.evaluate(() => globalThis.SN_STORAGE.getRaw('pathsOutbox', null)),
      { timeout: 10000 },
    ).toEqual([]);
    expect(await app.evaluate(() => globalThis.SN_PATHS_COLLECTOR.inCoda())).toBe(0);
  });
});
