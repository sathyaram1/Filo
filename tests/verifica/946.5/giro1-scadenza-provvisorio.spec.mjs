// #946.5, giro 1: la richiesta rifatta coi passi dell'utente, sull'immagine vera di ChatGPT e l'elenco provvisorio intero.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pngFirmato, certificato, elencoPem } from '../../helpers/immagineFirmata.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const VERA = readFileSync(join(process.cwd(), 'tests', 'verifica', '946.1', 'chatgpt-vera.png'));
const ELENCO = readFileSync(join(process.cwd(), 'tests', 'verifica', '946.1', 'elenco-provvisorio.pem'));
const FRASE = 'Generata con l’AI, lo dichiara OpenAI nelle credenziali firmate. Il firmatario è riconosciuto dall’elenco provvisorio del C2PA.';
const RADICE = certificato({ organizzazione: 'Autorità di prova', nomeComune: 'Radice di prova', ca: true, da: new Date('2020-01-01') });

async function prepara(app, testServer) {
  const url = testServer.asset(elencoPem(RADICE), 'text/plain');
  const urlProvvisorio = testServer.asset(ELENCO, 'text/plain');
  const esito = await app.evaluate((_e, a) => globalThis.__filoFirmatariC2pa.aggiorna({ forza: true, ...a }), { url, urlProvvisorio });
  expect(esito.ok).toBe(true);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__turni = [];
    const finto = async ({ attempts, messages }) => {
      globalThis.__turni.push(JSON.stringify(messages));
      return { text: JSON.stringify({ text: 'Ecco.', status: 'done' }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
}

async function menuSu(testServer, openTab, byte) {
  const src = testServer.asset(byte, 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px"><h1>Foto</h1><img id="foto" src="${src}" width="300" height="300"></body></html>`);
  await page.waitForFunction(() => document.getElementById('foto').naturalWidth > 0);
  await page.locator('#foto').click({ button: 'right', position: { x: 20, y: 20 } });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  return { page, menu, riga: menu.locator('.sn-menu-origine') };
}

const turno = (_e, d) => globalThis.__turni.find((t) => t.includes('"role":"system"') && t.includes(d)) || '';

test('tasto destro sull’immagine vera di ChatGPT, poi la stessa domanda all’Aiuto', async ({ app, openTab, testServer }) => {
  await prepara(app, testServer);
  const { page, menu, riga } = await menuSu(testServer, openTab, VERA);
  await expect(riga).toHaveAttribute('aria-label', FRASE, { timeout: 15000 });
  await expect(riga).toBeVisible();
  await expect(menu).not.toContainText(/incomplet|scadut/);
  await page.screenshot({ path: 'tests/.shots/verifica-946-5.png' });

  await menu.getByText('Chiedi a Filo', { exact: true }).click();
  const aiuto = await paginaDellAiuto(app, page);
  const campo = aiuto.locator('.sn-sidebar-input textarea');
  await campo.waitFor({ timeout: 8000 });
  await campo.fill('questa è fatta con l’AI?');
  await campo.press('Enter');
  await expect.poll(() => app.evaluate(turno, 'questa è fatta con l’AI?'), { timeout: 20000 }).toContain(FRASE);
  expect(await app.evaluate(turno, 'questa è fatta con l’AI?')).not.toContain('credenziali sono incomplete');
});

test('copiata col tasto destro e incollata nella chat della Home', async ({ app, openTab, testServer }) => {
  await prepara(app, testServer);
  const { menu, riga } = await menuSu(testServer, openTab, VERA);
  await expect(riga).toHaveAttribute('aria-label', FRASE, { timeout: 15000 });
  await app.evaluate(({ clipboard }) => clipboard.clear());
  await menu.getByText('Copia immagine', { exact: true }).click();
  await expect.poll(() => app.evaluate(async ({ clipboard }) => (await clipboard.read()).some((v) => v.types.some((t) => t.startsWith('image/')))), { timeout: 10000 }).toBe(true);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').focus();
  await home.keyboard.press('Control+v');
  await expect(home.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 10000 });
  await home.locator('#input').fill('copiata: è fatta con l’AI?');
  await home.locator('#sendBtn').click();
  const cerca = (_e, d) => globalThis.__turni.find((t) => t.includes(d) && t.includes('image_url')) || '';
  await expect.poll(() => app.evaluate(cerca, 'copiata: è fatta con l’AI?'), { timeout: 20000 }).toContain(FRASE);
});

test('un certificato scaduto riconosciuto dall’elenco ufficiale resta «incomplete»', async ({ app, openTab, testServer }) => {
  await prepara(app, testServer);
  const cert = certificato({ organizzazione: 'OpenAI', emittente: RADICE, da: new Date('2024-01-01'), a: new Date('2025-01-01') });
  const { riga } = await menuSu(testServer, openTab, pngFirmato({ cert }));
  await expect(riga).toHaveAttribute('aria-label', 'Generata con l’AI secondo OpenAI, ma le sue credenziali sono incomplete.', { timeout: 15000 });
});
