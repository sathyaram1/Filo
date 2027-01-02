// #1589.9, giro 2 — esplorazione di «Controlla» su una parola.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
const OUT = 'tests/.shots/giro2';
mkdirSync(OUT, { recursive: true });
test.use({ hostInPiu: [SANITA] });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];

async function prepara(app, risposta = '[famigla][famiglia][Manca una i.][errore]', ritardo = 400) {
  await app.evaluate(async (_e, { risposta, ritardo }) => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    });
    globalThis.__mandato = [];
    globalThis.__risposta = risposta;
    globalThis.__ritardo = ritardo;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => {
      globalThis.__mandato.push(messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n---\n'));
      await new Promise((r) => setTimeout(r, globalThis.__ritardo));
      return { text: globalThis.__risposta, provider: 'openrouter', model: 'stub', usage: {} };
    };
  }, { risposta, ritardo });
}
const quante = (app) => app.evaluate(() => globalThis.__mandato.length);
async function apri(openTab, testServer, corpo) {
  const p = await openTab(testServer.html(`<!doctype html><title>Referti di Bianchi</title><body style="margin:0;padding:30px"><p>Paziente Luigi Verdi, esito positivo</p>${corpo}<p>Diagnosi riservata</p></body>`).replace('127.0.0.1', SANITA));
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  return p;
}
const righe = (m) => m.locator('.sn-menu').first().innerText().catch(() => '(niente)');
const STILE = 'width:700px;font:22px monospace;display:block';

test('casella: cosa parte, doppio clic, richiusura, parola giusta, testo cambiato', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const p = await apri(openTab, testServer, `<label>Cerca</label><input id="c" lang="it" style="${STILE}">`);
  await p.locator('#c').click();
  await p.keyboard.type('esami Mario Rossi famigla ', { delay: 15 });
  await pausa(1000);
  await p.locator('#c').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  let m = menuDi(p);
  await expect(m.voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  log.push(`aperto: ${await righe(m)}; mandate ${await quante(app)}`);
  await m.superficie.screenshot({ path: `${OUT}/casella-aperto.png` });
  await m.voce('Controlla').dblclick();
  await pausa(200);
  await m.superficie.screenshot({ path: `${OUT}/casella-attesa.png` });
  await pausa(1500);
  log.push(`dopo doppio clic: ${await righe(m)}; mandate ${await quante(app)}`);
  log.push(`PROMPT:\n${await app.evaluate(() => globalThis.__mandato.join('\n#####\n'))}`);
  await m.superficie.screenshot({ path: `${OUT}/casella-fatto.png` });
  await m.voce('Controlla').click();
  await pausa(1000);
  log.push(`terzo clic: ${await righe(m)}; mandate ${await quante(app)}`);
  await p.keyboard.press('Escape');
  await pausa(300);
  // riaperto
  await p.locator('#c').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  await expect(m.voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  log.push(`riaperto: ${await righe(m)}; mandate ${await quante(app)}`);
  await p.keyboard.press('Escape');
  // parola giusta
  await app.evaluate(() => { globalThis.__risposta = 'NIENTE'; });
  await p.locator('#c').click({ button: 'right', position: { x: 13.2 * 2, y: 14 } });
  await expect(m.voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  log.push(`su «esami»: ${await righe(m)}`);
  await m.superficie.screenshot({ path: `${OUT}/casella-giusta.png` });
  await m.voce('Controlla').click();
  await pausa(1200);
  log.push(`su «esami» dopo: ${await righe(m)}; mandate ${await quante(app)}`);
  await p.keyboard.press('Escape');
  // testo cambiato dal sito durante l'attesa
  await app.evaluate(() => { globalThis.__risposta = '[famigla][famiglia][Manca una i.][errore]'; globalThis.__ritardo = 1500; return globalThis.SN_AI_CACHE.clear(); });
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await p.locator('#c').click();
  await p.keyboard.type('altri esami famigla ', { delay: 15 });
  await pausa(800);
  await p.locator('#c').click({ button: 'right', position: { x: 13.2 * 15, y: 14 } });
  await expect(m.voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  await m.voce('Controlla').click();
  await p.evaluate(() => { document.getElementById('c').value = 'tutto nuovo'; });
  await pausa(3000);
  log.push(`testo cambiato: ${await righe(m)}`);
  const primo = m.primaCorrezione.locator('.sn-menu-correction-main');
  if (await primo.count()) await primo.click().catch((e) => log.push(String(e).slice(0, 100)));
  await pausa(500);
  log.push(`valore dopo: ${await p.locator('#c').inputValue()}`);
  writeFileSync(`${OUT}/controlla-casella.txt`, log.join('\n\n'));
});

test('campo ricco, area con più parole, riquadro, HTML e lunghissimo', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const l = [];
  await prepara(app);
  const p = await apri(openTab, testServer, `<div id="r" contenteditable="true" lang="it" style="${STILE};min-height:60px;border:1px solid"></div>
    <textarea id="a" lang="it" style="${STILE};height:120px"></textarea><input id="h" lang="it" style="${STILE}"><input id="u" type="search" lang="it" style="${STILE}">
    <input id="e" type="email" style="${STILE}"><input id="n" spellcheck="false" style="${STILE}">`);
  const m = menuDi(p);
  const prova = async (sel, testo, x, nome, { clic = true } = {}) => {
    await p.keyboard.press('Escape');
    await p.locator(sel).click();
    await p.keyboard.type(testo, { delay: 10 });
    await pausa(1200);
    const prima = await quante(app);
    await p.locator(sel).click({ button: 'right', position: { x: 13.2 * x, y: 14 } });
    await pausa(1500);
    const c = await m.voce('Controlla').count();
    l.push(`${nome}: Controlla=${c}, mandate all'apertura ${await quante(app) - prima}\n${await righe(m)}`);
    await m.superficie.screenshot({ path: `${OUT}/${nome}-aperto.png` }).catch(() => {});
    if (c && clic) {
      await m.voce('Controlla').first().click();
      await pausa(1800);
      l.push(`${nome} dopo: mandate ${await quante(app) - prima}\n${await righe(m)}`);
      await m.superficie.screenshot({ path: `${OUT}/${nome}-dopo.png` }).catch(() => {});
    }
    await p.keyboard.press('Escape');
    await pausa(200);
  };
  await prova('#r', 'esami Mario Rossi famigla ', 21, 'ricco');
  await prova('#a', 'la mia famigla va al maree domanni ', 9, 'area');
  await p.locator('#a').fill('');
  await app.evaluate(() => { globalThis.__risposta = '[<b>famigla</b>][<img src=x onerror=alert(1)>][<i>perché</i>][errore]\n[famigla][<img src=x>][<b>x</b>][errore]'; return globalThis.SN_AI_CACHE.clear(); });
  await prova('#h', '<b>ciao</b> famigla ', 15, 'html');
  await app.evaluate(() => { globalThis.__risposta = '[famigla][famiglia][Manca una i.][errore]'; return globalThis.SN_AI_CACHE.clear(); });
  await prova('#u', 'cercà 😀 famigla ', 13, 'cerca');
  await prova('#e', 'famigla', 3, 'email');
  await prova('#n', 'famigla qui', 3, 'senza');
  // lunghissimo
  await p.locator('#u').fill(`famigla ${'parola bella '.repeat(2000)}`);
  await p.locator('#u').evaluate((e) => { e.scrollLeft = 0; e.setSelectionRange(0, 0); });
  await pausa(800);
  const prima = await quante(app);
  await p.locator('#u').click({ button: 'right', position: { x: 13.2 * 3, y: 14 } });
  await pausa(1200);
  l.push(`lungo: ${await m.voce('Controlla').count()} mandate ${await quante(app) - prima}`);
  if (await m.voce('Controlla').count()) {
    await m.voce('Controlla').first().click(); await pausa(1500);
    l.push(`lungo dopo ${await quante(app) - prima}, caratteri ${await app.evaluate(() => globalThis.__mandato.at(-1)?.length)}\n${await righe(m)}`);
  }
  writeFileSync(`${OUT}/controlla-altri.txt`, l.join('\n\n'));
});

test('modello dell\'ortografia spento, e area ricontrollata dopo la correzione di una parola', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const l = [];
  await prepara(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ correttore: { modelloErrori: false }, theme: 'dark' }));
  const p = await apri(openTab, testServer, `<input id="c" lang="it" style="${STILE}"><textarea id="a" lang="it" style="${STILE};height:120px"></textarea>`);
  const m = menuDi(p);
  for (const sel of ['#c', '#a']) {
    await p.locator(sel).click();
    await p.keyboard.type('esami Mario Rossi famigla ', { delay: 10 });
    await pausa(4500);
    await p.locator(sel).click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
    await pausa(1500);
    l.push(`spento ${sel}: Controlla=${await m.voce('Controlla').count()} mandate ${await quante(app)}\n${await righe(m)}`);
    await m.superficie.screenshot({ path: `${OUT}/spento${sel.slice(1)}.png` }).catch(() => {});
    await p.keyboard.press('Escape');
  }
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ correttore: { modelloErrori: true } }));
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await p.locator('#a').click();
  await p.keyboard.type('esami Mario Rossi famigla ', { delay: 10 });
  await pausa(1200);
  await p.locator('#a').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  await pausa(1000);
  await m.superficie.screenshot({ path: `${OUT}/scuro-area.png` }).catch(() => {});
  await m.voce('Controlla').click();
  await pausa(1500);
  l.push(`scuro dopo: ${await righe(m)}`);
  await m.superficie.screenshot({ path: `${OUT}/scuro-area-dopo.png` }).catch(() => {});
  writeFileSync(`${OUT}/controlla-spento.txt`, l.join('\n\n'));
});
