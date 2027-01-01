// Giro 5 di #4296: un testo che Filo dice di saper rimettere, dopo l'aggiornamento c'è. O ferma l'aggiornamento, o torna.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()),
  join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));

const caso = () => Math.random().toString(36).slice(2, 9);
const EDITOR = 'contenteditable style="width:400px;height:60px;border:1px solid"';
const inFondo = (testo) => async (p) => { await p.locator('.x').last().click(); await p.keyboard.press('Control+End'); await p.keyboard.type(testo); };
const testi = (p) => p.evaluate(() => [...document.querySelectorAll('.x')].map((n) => ('value' in n ? n.value : n.innerText)).join('|'));
// Ogni pagina si rifà a ogni richiesta, come un sito.
const CASI = {
  annuncio: [() => '<form><input class="x" name="titolo" value="Vendo bici"><button>Salva</button></form>', inFondo(' da corsa, usata poco')],
  articolo: [() => '<form><textarea class="x" name="testo">Il testo già pubblicato.</textarea><button>Salva</button></form>', inFondo(' E un paragrafo aggiunto oggi.')],
  commento: [() => `<div class="x" ${EDITOR}><p>Il mio commento di ieri.</p></div>`, inFondo(' E una frase aggiunta oggi.')],
  datiTardi: [() => '<form><input class="x" name="titolo"></form><script>setTimeout(()=>{document.querySelector(".x").value="Vendo bici"},1000)</script>',
    async (p) => { await p.waitForTimeout(1500); await inFondo(' da corsa, usata poco')(p); }],
  dueEditor: [() => `<div class="x" ${EDITOR}></div><div class="x" ${EDITOR}></div>`,
    async (p) => { for (const i of [0, 1]) { await p.locator('.x').nth(i).click(); await p.keyboard.type(`testo lungo numero ${i} scritto a mano`); } }],
  nomiCheCambiano: [() => `<textarea class="x" id="r${caso()}" name="n${caso()}"></textarea>`, inFondo('una frase scritta a mano, lunga abbastanza')],
  grassetto: [() => `<div class="x" ${EDITOR}></div>`,
    async (p) => { await p.locator('.x').click(); await p.keyboard.type('Una frase e '); await p.keyboard.press('Control+b'); await p.keyboard.type('una in grassetto'); },
    (p) => p.evaluate(() => `${document.querySelector('.x').innerText} grassetti=${document.querySelectorAll('.x b, .x strong').length}`)],
};

test('r1 un testo modificato a mano torna, o ferma l\'aggiornamento', async () => {
  test.setTimeout(240_000);
  const sito = createServer((q, r) => {
    const k = q.url.slice(1);
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(`<!doctype html><title>${k}</title>${CASI[k] ? CASI[k][0]() : ''}`);
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${sito.address().port}/`;
  const dati = cartellaTemporanea('filo-g5-');
  let app = await lancia(dati);
  const pagina = async (u) => { let p = null; await expect.poll(() => { p = app.windows().find((w) => w.url() === u); return !!p; }, { timeout: 20_000 }).toBe(true); await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1'); return p; };
  const conScheda = (u, cosa) => app.evaluate(({ BrowserWindow }, [x, c]) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t[c](t.tabs.find((s) => s.url === x).id); }, [u, cosa]);
  const prima = {};
  try {
    const shell = await primaFinestra(app);
    for (const [k, [, fai, leggi = testi]] of Object.entries(CASI)) {
      await shell.evaluate((x) => window.filoShell.tabs.open(x), base + k);
      const p = await pagina(base + k);
      await fai(p);
      await p.waitForTimeout(1500);
      if (await impedimento(app)) await conScheda(base + k, 'closeTab'); else prima[k] = await leggi(p);
    }
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    const persi = [];
    for (const k of Object.keys(prima)) {
      // Le schede possono ancora star tornando.
      await expect(() => conScheda(base + k, 'activate')).toPass({ timeout: 15_000 });
      const p = await pagina(base + k);
      try { await expect.poll(() => (CASI[k][2] || testi)(p), { timeout: 6000 }).toBe(prima[k]); } catch (_) { persi.push(`${k}: era «${prima[k]}», è «${await (CASI[k][2] || testi)(p)}»`); }
    }
    expect(persi, 'testi persi').toEqual([]);
  } finally { await chiudiApp(app); sito.closeAllConnections(); sito.close(); }
});
