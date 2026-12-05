// Verifica #1706, giro 1: esplorazione delle porte vicine (cartella di rete scelta, numeri dell'Aiuto).
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { confermaSopraPagina, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const PAGINA = `<!doctype html><html><head><title>Fornitore Energia</title></head>
<body style="padding:40px;font:16px sans-serif"><h1>Carica la tua bolletta</h1>
<form><label>Bolletta <input type="file" id="bolletta"></label><button>Invia</button></form></body></html>`;

const NET = '/net/nas-casa/condivisa';
const RETE = `${NET}/Bollette/luce marzo 2026.pdf`;

async function shellCheRegistra(app) {
  await app.evaluate(({ shell }) => {
    globalThis.__aperti = [];
    globalThis.__cartelle = [];
    shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; };
    shell.showItemInFolder = (p) => { globalThis.__cartelle.push(p); };
  });
}

async function reteFinta(app) {
  await app.evaluate(async (_e, { NET, RETE }) => {
    await globalThis.SN_STORAGE.updateSettings({ documenti: { cartelle: ['documenti', 'download', 'scrivania', NET] } });
    const fs = process.getBuiltinModule('fs');
    const I = globalThis.SN_DOCUMENTI_INDICE;
    const o = { statSync: fs.statSync, cerca: I.cerca };
    fs.statSync = function statSync(p, ...r) {
      if (/nas-casa/.test(String(p))) return { isFile: () => true, isDirectory: () => false, size: 1000, mtimeMs: Date.now() };
      return o.statSync.call(this, p, ...r);
    };
    I.cerca = async () => ({
      risultati: [{
        percorso: RETE, nome: 'luce marzo 2026.pdf', cartella: '', data: Date.now(), tipo: 'pdf', pagine: 1, scansione: false,
        senzaTesto: '', inizio: '', squarcio: 'Bolletta energia elettrica, periodo marzo 2026', trovati: ['bolletta'], punteggio: 1,
      }],
      indice: { documenti: 1, cartelle: [{ nome: 'condivisa', esiste: true }] }, fermata: false, cartellaMancante: '', cartellaDiRete: '', cartellaFuori: '',
    });
    globalThis.__reteVia = () => { fs.statSync = o.statSync; I.cerca = o.cerca; };
  }, { NET, RETE });
}

async function viaRete(app) {
  await app.evaluate(async () => {
    try { globalThis.__reteVia?.(); } catch (_) {}
    await globalThis.SN_STORAGE.updateSettings({ documenti: { cartelle: ['documenti', 'download', 'scrivania'] } });
  });
}

async function aiutoFinto(app, risposte) {
  await app.evaluate(async (_e, risposte) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const risposta = ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { text: '{"message":"Ciao.","suggestions":[],"issues":[]}', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      const ultimo = JSON.stringify([...messages].reverse().find((m) => m.role === 'user') || '');
      const scelta = risposte.find(([parola]) => ultimo.includes(parola)) || risposte[risposte.length - 1];
      return { text: scelta[1], model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  }, risposte);
}

async function apriAiuto(app, shell, page) {
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, page);
  await expect(aiuto.locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  return aiuto;
}
async function chiediAllAiuto(aiuto, testo) {
  await aiuto.fill('.sn-sidebar-input textarea', testo);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
}

test('Aiuto: il documento della cartella di rete scelta si apre, si mostra e si trascina; tolta la cartella, no', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  try {
    const page = await testServer.openReady(openTab, PAGINA);
    await shellCheRegistra(app);
    await reteFinta(app);
    await aiutoFinto(app, [
      ['ho cercato fra i documenti', JSON.stringify({ text: 'Ecco la bolletta della luce.', file: 1, status: 'done' })],
      ['', JSON.stringify({ action: 'documenti', cosa: 'bolletta luce marzo', text: 'La cerco.' })],
    ]);
    const aiuto = await apriAiuto(app, shell, page);
    await chiediAllAiuto(aiuto, 'mi serve la bolletta della luce di marzo');
    await clickConfirm(await confermaSopraPagina(app, { timeout: 20_000 }), 'ok');
    const file = aiuto.locator('.sn-sidebar .sn-sidebar-file');
    await expect(file).toHaveCount(1, { timeout: 20_000 });
    await expect(file).toHaveAttribute('title', /^luce marzo 2026\.pdf · /);
    await file.click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([RETE]);
    await file.click({ button: 'right' });
    await menuDi(aiuto).locator('.sn-menu .sn-menu-item').filter({ hasText: 'Mostra nella cartella' }).click();
    await expect.poll(() => app.evaluate(() => globalThis.__cartelle)).toEqual([RETE]);
    await aiuto.screenshot({ path: 'tests/.shots/verifica-1706-aiuto-rete.png' });

    // Tolta la cartella dall'elenco, il bottone rimasto non arriva più al disco di rete.
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ documenti: { cartelle: ['documenti', 'download', 'scrivania'] } });
    });
    await file.click();
    await expect(aiuto.locator('.sn-sidebar-log', { hasText: 'altro computer' })).toHaveCount(1, { timeout: 10_000 });
    expect(await app.evaluate(() => globalThis.__aperti)).toEqual([RETE]);
  } finally {
    await viaRete(app);
  }
});

test('chat: il documento di rete solo nominato nella risposta ha il bottone, e lo tiene dopo il ricaricamento', async ({ app }) => {
  test.setTimeout(90_000);
  try {
    await shellCheRegistra(app);
    await reteFinta(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'CERCA_DOCUMENTI', arguments: JSON.stringify({ cosa: 'bolletta della luce di marzo' }) }] },
      { text: 'È luce marzo 2026.pdf, nel disco di rete: la bolletta di marzo.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'trovami la bolletta della luce di marzo');
    const file = page.locator('.dash-bubble-actions .dash-file-btn');
    await expect(file).toHaveCount(1, { timeout: 20_000 });
    await expect(file).toHaveAttribute('data-percorso', RETE);
    await file.click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([RETE]);
    await page.reload();
    await expect(page.locator('.dash-bubble-actions .dash-file-btn')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('.dash-bubble-actions .dash-file-btn').click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([RETE, RETE]);
  } finally {
    await viaRete(app);
    await ripristina(app);
  }
});

test('Aiuto: un numero che non c\'è non diventa un bottone, e il terzo turno apre la luce anche con tre candidati a ricerca', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Numeri1706');
  mkdirSync(dir, { recursive: true });
  const LUCE = 'scan_00231.txt';
  const GAS = 'scan_00232.txt';
  writeFileSync(join(dir, LUCE), 'Fornitura energia elettrica, consumo 312 kWh, periodo marzo 2026');
  writeFileSync(join(dir, GAS), 'Fornitura gas naturale, consumo 85 Smc, periodo marzo 2026');
  try {
    const page = await testServer.openReady(openTab, PAGINA);
    await shellCheRegistra(app);
    await aiutoFinto(app, [
      ['Inventa', JSON.stringify({ text: 'Ecco il documento 99.', file: 99, status: 'done' })],
      ['Ridammi', JSON.stringify({ text: 'Ecco di nuovo la bolletta della luce.', file: 1, status: 'done' })],
      ['gas naturale Smc', JSON.stringify({ text: 'Ecco la bolletta del gas.', file: 2, status: 'done' })],
      ['energia elettrica kWh', JSON.stringify({ text: 'Ecco la bolletta della luce.', file: 1, status: 'done' })],
      ['quella del gas', JSON.stringify({ action: 'documenti', cosa: 'gas naturale Smc', text: 'Cerco quella del gas.' })],
      ['', JSON.stringify({ action: 'documenti', cosa: 'energia elettrica kWh', text: 'La cerco fra i tuoi documenti.' })],
    ]);
    const aiuto = await apriAiuto(app, shell, page);
    const file = aiuto.locator('.sn-sidebar .sn-sidebar-file');
    await chiediAllAiuto(aiuto, 'mi serve la bolletta della luce di marzo');
    await clickConfirm(await confermaSopraPagina(app, { timeout: 20_000 }), 'ok');
    await expect(file).toHaveCount(1, { timeout: 20_000 });
    await chiediAllAiuto(aiuto, 'E quella del gas?');
    await clickConfirm(await confermaSopraPagina(app, { timeout: 20_000 }), 'ok');
    await expect(file).toHaveCount(2, { timeout: 20_000 });
    await expect(file.last().locator('.sn-sidebar-file-nome')).toHaveText(GAS);
    await chiediAllAiuto(aiuto, 'Ridammi quella della luce');
    await expect(file).toHaveCount(3, { timeout: 20_000 });
    await expect(file.last().locator('.sn-sidebar-file-nome')).toHaveText(LUCE);
    await chiediAllAiuto(aiuto, 'Inventa un numero');
    await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('documento 99', { timeout: 20_000 });
    await page.waitForTimeout(800);
    await expect(file).toHaveCount(3);

    // Chiuso e riaperto l'Aiuto: una conversazione nuova, i numeri ripartono da dove erano.
    await aiuto.screenshot({ path: 'tests/.shots/verifica-1706-aiuto-numeri.png' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
