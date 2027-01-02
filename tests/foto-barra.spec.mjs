// #4298 — la barra della foto è una griglia che ognuno sistema: chi aveva la colonna di prima ritrova i suoi strumenti,
// e ciò che sposta, toglie e rimette resta dopo il riavvio. I conti della griglia: tests/unit/pannelliApp.test.mjs.

import { copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from '@playwright/test';
import { argomentiScala, chiudiApp, expect } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { apriDallaLinguetta } from './helpers/linguetta.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const ordine = (p) => p.evaluate(() => [...document.querySelectorAll('.gp-app')].map((n) => n.dataset.id).join(' '));
const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function porta(p, da, a) {
  await p.mouse.move(...await centro(da));
  await p.mouse.down();
  await p.mouse.move(...await centro(a), { steps: 8 });
  await p.mouse.up();
}

// Filo su una cartella dei dati che resta, con la foto già aperta e la barra chiamata dal bordo.
async function conLaFoto(userData, foto, passo, { primaDiAprire = null, bloccata = false } = {}) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  try {
    await (await primaFinestra(app)).waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!globalThis.__filoStorage && BrowserWindow.getAllWindows().some((w) => w._filoTabs)), { timeout: 30_000 }).toBe(true);
    if (primaDiAprire) await app.evaluate(primaDiAprire);
    await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(foto).href);
    let p = null;
    await expect.poll(() => !!(p = app.windows().find((w) => w.url().includes('foto.html?f='))), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
    if (!bloccata) await apriDallaLinguetta(p);
    await expect(nella(p, 'copri')).toBeInViewport({ ratio: 1 });
    await passo(p, app);
  } finally {
    const uscita = new Promise((r) => app.process().once('exit', r));
    await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {});
    await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
    await chiudiApp(app);
  }
}

test('chi aveva sistemato la colonna la ritrova in cima; sposta, toglie, rimette dal «+» e blocca: dopo il riavvio è tutto com\'era, e la foto non è coperta', async () => {
  test.setTimeout(180_000);
  const userData = cartellaTemporanea('filo-barra-foto-');
  // Fuori dalla cartella dei dati: da lì Filo non apre file.
  const foto = join(cartellaTemporanea('foto-'), 'caffe.jpg');
  copyFileSync(join(APP_ROOT, 'tests', 'fixtures', 'marchi', 'foto-caffe.jpg'), foto);
  let lasciata = '';
  try {
    await conLaFoto(userData, foto, async (p) => {
      expect(await ordine(p), 'i suoi in cima, Ruota fuori come l\'aveva lasciata').toMatch(/^segna specchia copri (?!.*ruota)/);

      await porta(p, nella(p, 'copri'), nella(p, 'segna'));
      await expect.poll(() => ordine(p)).toMatch(/^copri specchia segna /);
      await porta(p, nella(p, 'copia'), p.locator('.gp-piu'));
      await expect(nella(p, 'copia')).toHaveCount(0);
      await p.locator('.gp-piu').click();
      const voce = p.locator('.gp-voce[data-id="copia"]');
      await expect(voce).toBeVisible();
      await porta(p, voce, nella(p, 'specchia'));
      await expect(nella(p, 'copia')).toHaveCount(1);
      await p.keyboard.press('Escape');
      await expect(p.locator('.gp-elenco')).toBeHidden();
      await p.locator('.gp-lucchetto').click();
      await expect(p.locator('html')).toHaveClass(/pd-bloccato/);
      lasciata = await ordine(p);
      expect(lasciata).toContain('copia');
    }, { primaDiAprire: () => globalThis.__filoStorage.set({ sn_pannelli_app: { foto: { forma: 2, elementi: ['segna', 'specchia', 'copri'] } } }) });

    await conLaFoto(userData, foto, async (p, app) => {
      expect(await ordine(p)).toBe(lasciata);
      for (const larga of [1280, 560]) {
        await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, 700), larga);
        await expect.poll(async () => {
          const [f, b] = [await p.locator('#foto').boundingBox(), await p.locator('.pd-pannello').boundingBox()];
          return f.x >= 0 && f.width > 60 && f.x + f.width <= b.x;
        }, { message: `bloccata e larga ${larga}, la barra non copre la foto` }).toBe(true);
      }
      // La luce si muove dalla barra, e la foto cambia.
      const luce = nella(p, 'luce').locator('.fa-riga input').first();
      await luce.focus();
      await p.keyboard.press('End');
      await expect.poll(() => p.evaluate(() => window.SN_FOTO_RITOCCO.attiva().stato().luce)).toBeGreaterThan(50);

      // Esc chiude il menu di uno strumento, e solo quello.
      await nella(p, 'segna').click({ button: 'right' });
      await expect(p.locator('.fc-box')).toBeVisible();
      await p.keyboard.press('Escape');
      await expect(p.locator('.fc-box')).toHaveCount(0);
      await expect(p.locator('html')).toHaveClass(/pd-aperto/);

      // A parole: le stesse mosse.
      const chiedi = (azione) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', ...a }), azione);
      await chiedi({ operazione: 'aggiungi', elemento: 'Ruota', accanto: 'Copri' });
      await expect.poll(() => ordine(p), { message: 'Ruota entra accanto a Copri' }).toMatch(/^ruota copri /);
      await chiedi({ operazione: 'riduci', elemento: 'Luce e colore' });
      await expect(nella(p, 'luce').locator('.fa-riga')).toHaveCount(0);
      await chiedi({ operazione: 'ingrandisci', elemento: 'Luce e colore' });
      await expect(nella(p, 'luce').locator('.fa-riga')).toHaveCount(4);

      // Sbloccata, dopo un cursore mosso col mouse la barra se ne va appena il puntatore torna sulla foto.
      await chiedi({ operazione: 'sblocca' });
      await expect(p.locator('html')).not.toHaveClass(/pd-bloccato/);
      await nella(p, 'luce').locator('.fa-riga input').first().click();
      await p.mouse.move(40, 300, { steps: 10 });
      await expect(p.locator('html')).not.toHaveClass(/pd-aperto/);
    }, { bloccata: true });
  } finally { try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});
