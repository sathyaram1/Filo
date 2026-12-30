// Suite accorpata: layout e estetica della striscia delle schede (tab bar).
//
// Unisce gli ex spec tab-labels / tab-active-width-chrome / tab-overflow-scroll
// in UN solo avvio di Electron. Sono test puramente di shell/CSS sulla tab bar:
// non scrivono storage persistente, l'unica superficie condivisa è l'elenco
// delle tab aperte. Un beforeEach chiude tutte le tab (il TabManager riapre una
// newtab fresca), così ogni test parte da una sola scheda "Home" attiva — la
// pre-condizione che alcuni di questi test assumono (es. toHaveCount(1)).
//
// I body dei test sono identici agli originali (stessi assert): cambia solo da
// dove arrivano `shell`/`openTab` (helper locali sull'app condivisa) e
// l'inquadramento in describe per file di provenienza.

import { expect, test } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argomentiScala } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..');

let app = null;
let shell = null;
let userData = null;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  userData = cartellaTemporanea('filo-test-');
  app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
});

test.afterAll(async () => {
  try { await app.close(); } catch (_) {}
  try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  app = null; shell = null; userData = null;
});

async function openTab(url) {
  const target = new URL(url).hostname;
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  const deadline = Date.now() + 10_000;
  let page = null;
  while (Date.now() < deadline) {
    page = app.windows().find((w) => {
      try { return new URL(w.url()).hostname === target; }
      catch (_) { return false; }
    });
    if (page) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!page) throw new Error(`openTab: nessuna window per ${url}`);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  return page;
}

// Prima di ogni test: chiudi tutte le tab della finestra principale (il
// TabManager riapre automaticamente una newtab fresca), così ogni test riparte
// da una sola scheda "Home" attiva — come con un'app appena lanciata.
test.beforeEach(async () => {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    if (!w || !w._filoTabs) return;
    for (const t of [...w._filoTabs.tabs]) {
      try { w._filoTabs.closeTab(t.id); } catch (_) {}
    }
  });
  await expect.poll(async () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w && w._filoTabs ? w._filoTabs.tabs.length : 0;
  }), { timeout: 8_000 }).toBe(1);
});

// ─────────────────────────────── tab-labels ────────────────────────────────
test.describe('etichette delle schede', () => {
  test('la newtab si chiama "Home" (non "Filo — Nuova scheda")', async () => {
    const title = shell.locator('.tab.active .title');
    await expect(title).toHaveText('Home', { timeout: 8_000 });
  });

  test('le pagine interne usano il nome del tasto, senza prefisso "Filo —"', async () => {
    // Opzioni → "Modelli" (nome del tasto che la apre).
    await openTab('filo://options/options.html');
    await expect(shell.locator('.tab .title', { hasText: 'Modelli' })).toBeVisible({ timeout: 8_000 });

    await openTab('filo://security/security.html');
    await expect(shell.locator('.tab .title', { hasText: 'Sicurezza' })).toBeVisible({ timeout: 8_000 });

    await openTab('filo://preferences/preferences.html');
    await expect(shell.locator('.tab .title', { hasText: 'Preferenze' })).toBeVisible({ timeout: 8_000 });

    // Nessuna scheda mostra il prefisso "Filo —".
    const titles = await shell.locator('.tab .title').allTextContents();
    for (const t of titles) {
      expect(t, `la scheda "${t}" non deve contenere "Filo"`).not.toMatch(/Filo\s*[—–-]/i);
    }
  });
});

// Le larghezze delle schede, riassunte in una frase. Serve dentro `expect.poll`:
// la striscia si ridisegna quando il main annuncia le schede, e finché il
// browser non l'ha disegnata le misure tornano a zero. Un verdetto calcolato
// dentro l'attesa aspetta il disegno e resta rosso se il CSS cambia davvero,
// perché l'attesa scade riportando le larghezze vere.
async function verdettoLarghezze(quante) {
  const w = await shell.locator('.tab').evaluateAll((els) =>
    els.map((el) => ({
      active: el.classList.contains('active'),
      width: el.getBoundingClientRect().width,
    })),
  );
  if (w.length !== quante) return `${w.length} schede invece di ${quante}`;
  const attiva = w.find((t) => t.active);
  const inattive = w.filter((t) => !t.active);
  if (!attiva || inattive.length === 0) return 'nessuna scheda attiva';
  if (w.some((t) => !(t.width > 0))) return 'striscia non ancora disegnata';
  const larghe = inattive.filter((t) => t.width >= attiva.width);
  if (larghe.length) return `attiva ${attiva.width}, inattive ${inattive.map((t) => t.width).join(' ')}`;
  return 'attiva più larga';
}

// ───────────────────────── tab-active-width-chrome ─────────────────────────
test.describe('larghezza e separatori stile Chrome', () => {
  test('la tab selezionata è più larga delle altre', async () => {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });

    // Apre qualche tab così che ce ne sia più d'una e una sia attiva.
    await openTab('filo://newtab/');
    await openTab('filo://newtab/');
    await expect(shell.locator('.tab')).toHaveCount(3, { timeout: 8_000 });
    await expect(shell.locator('.tab.active')).toHaveCount(1);

    // La tab attiva deve essere strettamente più larga di OGNI tab inattiva.
    // Il verdetto si CALCOLA dentro l'attesa, non dopo: la striscia si ridisegna
    // quando il main annuncia le schede, e per un frame le tab esistono nel DOM
    // senza avere ancora una misura. Misurare fuori dall'attesa leggeva 0 a caso
    // (verde da sola, rossa sotto carico). Se il CSS regredisce l'attesa scade e
    // il messaggio riporta le larghezze vere.
    await expect
      .poll(async () => verdettoLarghezze(3), { timeout: 8_000 })
      .toBe('attiva più larga');
  });

  test('le tab si toccano e usano un separatore verticale in stile Chrome', async () => {
    await openTab('filo://newtab/');
    await openTab('filo://newtab/');
    await expect(shell.locator('.tab')).toHaveCount(3, { timeout: 8_000 });

    // Niente gap fra le tab: si toccano come in Chrome.
    const gap = await shell.locator('.tabs').evaluate(
      (el) => getComputedStyle(el).columnGap || getComputedStyle(el).gap,
    );
    expect(gap).toBe('0px');

    // Una tab inattiva NON ultima ha il separatore ::after visibile (largo 1px);
    // la tab attiva non lo ha (display:none).
    const leggiSeparatori = () => shell.locator('.tab').evaluateAll((els) => {
      const result = { inactiveDivider: null, activeDivider: null };
      for (const el of els) {
        const after = getComputedStyle(el, '::after');
        const isActive = el.classList.contains('active');
        const isLast = el === els[els.length - 1];
        if (isActive) {
          result.activeDivider = { display: after.display, width: after.width };
        } else if (!isLast && result.inactiveDivider === null) {
          result.inactiveDivider = { display: after.display, width: after.width };
        }
      }
      return result;
    });

    // La scheda attiva non mostra la sottile linea verticale da 1px (al suo posto
    // ::after fa da piedino "a goccia", largo 8px, vedi test dedicato).
    // Il verdetto si calcola dentro l'attesa per lo stesso motivo del test qui
    // sopra: uno pseudo-elemento ha una misura solo dopo che il browser l'ha
    // disegnato, e prima `width` torna vuota.
    await expect
      .poll(async () => {
        const probe = await leggiSeparatori();
        const att = probe.activeDivider;
        const inatt = probe.inactiveDivider;
        if (!att || !inatt || !att.width || !inatt.width) return 'striscia non ancora disegnata';
        if (att.width === '1px') return `la scheda attiva mostra il separatore (${att.width})`;
        if (inatt.display === 'none') return 'le schede inattive non mostrano il separatore';
        if (inatt.width !== '1px') return `separatore inattivo largo ${inatt.width}`;
        return 'separatore da 1px solo sulle inattive';
      }, { timeout: 8_000 })
      .toBe('separatore da 1px solo sulle inattive');
  });

  test('la scheda attiva ha le curve "a goccia" in stile Chrome', async () => {
    await openTab('filo://newtab/');
    await openTab('filo://newtab/');
    await expect(shell.locator('.tab.active')).toHaveCount(1, { timeout: 8_000 });

    // I due piedini curvi sono pseudo-elementi ::before/::after sulla scheda
    // attiva: devono essere visibili (display block, 8px) e disegnati con un
    // radial-gradient (l'arco concavo che fonde la scheda con la barra).
    const leggiPiedini = () => shell.locator('.tab.active').evaluate((el) => {
      const read = (sel) => {
        const s = getComputedStyle(el, sel);
        return { display: s.display, width: s.width, bg: s.backgroundImage };
      };
      return { before: read('::before'), after: read('::after') };
    });

    // Stesso verdetto dentro l'attesa dei due test qui sopra: finché il browser
    // non ha disegnato i piedini, `width` torna vuota.
    await expect
      .poll(async () => {
        const feet = await leggiPiedini();
        for (const [nome, foot] of [['sinistro', feet.before], ['destro', feet.after]]) {
          if (!foot || !foot.width) return 'piedini non ancora disegnati';
          if (foot.display === 'none') return `il piedino ${nome} non si vede`;
          if (foot.width !== '8px') return `il piedino ${nome} è largo ${foot.width}`;
          if (!String(foot.bg).includes('radial-gradient')) return `il piedino ${nome} non è un arco`;
        }
        return 'due piedini a goccia da 8px';
      }, { timeout: 8_000 })
      .toBe('due piedini a goccia da 8px');
  });
});

// ─────────────────────────── tab-overflow-scroll ───────────────────────────
test.describe('overflow della tab bar', () => {
  test('con molte tab la striscia scrolla e tiene in vista la tab attiva', async () => {
    // Apri molte schede interne (leggere) per superare la larghezza della barra.
    const N = 30;
    await shell.evaluate(async (n) => {
      for (let i = 0; i < n; i++) window.filoShell.tabs.open('filo://newtab/');
    }, N);

    // Aspetta che la shell abbia renderizzato abbastanza schede.
    await expect.poll(async () => shell.evaluate(
      () => document.querySelectorAll('#tabs .tab').length,
    ), { timeout: 15_000 }).toBeGreaterThanOrEqual(N);

    // La striscia è in overflow → è scrollabile (non clippata).
    const dims = await shell.evaluate(() => {
      const tabsEl = document.getElementById('tabs');
      return { scrollW: tabsEl.scrollWidth, clientW: tabsEl.clientWidth };
    });
    expect(dims.scrollW).toBeGreaterThan(dims.clientW);

    // La scheda attiva (l'ultima aperta) è effettivamente in vista nella striscia.
    await expect.poll(async () => shell.evaluate(() => {
      const tabsEl = document.getElementById('tabs');
      const active = tabsEl.querySelector('.tab.active');
      if (!active) return false;
      const a = active.getBoundingClientRect();
      const c = tabsEl.getBoundingClientRect();
      // tollera 2px di arrotondamento
      return a.left >= c.left - 2 && a.right <= c.right + 2;
    }), { timeout: 8_000 }).toBe(true);
  });
});
