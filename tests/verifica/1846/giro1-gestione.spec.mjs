// Verifica di #1846, giro 1: lista e dettaglio di Gestione rifatti coi passi dell'owner, su varianti diverse da quelle
// del lavoro (sezione Aspettano, derivato in un'altra sezione, lettura lenta del documento, riapertura della pagina).
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';
const base = { clientId: 'tester@example.com', createdAt: '2026-10-11T08:00:00Z', images: [], subSeq: 0, text: 'x' };
const giudici = { action: 'human_review', l1Category: 'clean', verdicts: [] };

async function apri(page, { pending = [] } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((pending) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending, failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'worker_log_get') return { ok: true, entries: [] };
      if (t === 'feedback_decrypt_fields') return { ok: true, list: msg.list };
      return orig(msg);
    };
  }, pending);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
}

const sezione = (page, s) => page.locator(`.mg-sezione[data-sezione="${s}"]`);
const attiva = (page, tab) => expect(page.locator(`.mg-tab[data-tab="${tab}"]`)).toHaveClass(/mg-tab--active/);

test('#1332 la routine riscrive la pratica aperta: il report resta in vista durante la rilettura lenta e viene sostituito', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  const righe = (v) => Array.from({ length: 120 }, (_, i) => `Riga ${i + 1} versione ${v}.`).join('\n');
  await page.evaluate((note) => {
    const riga = { ...{ clientId: 't', createdAt: '2026-10-20T10:00:00Z', images: [], subSeq: 0, text: 'x' },
      _id: 'fbW', _proiezione: true, _updateTime: '2026-12-14T10:00:00.000000Z', seq: 4001, name: 'In lavorazione', status: 'todo',
      workerSession: { at: '2026-12-14T10:00:00Z' } };
    window.__lista = riga;
    window.__note = note.v1;
    window.__letture = 0;
    window.__mgTest.setLiveSources({
      leggiTutti: async () => ({ rows: [JSON.parse(JSON.stringify(window.__lista))], complete: true }),
      getMany: async (ids) => ids.map(() => JSON.parse(JSON.stringify(window.__lista))),
      getDettagli: async (ids) => {
        window.__letture += 1;
        const d = JSON.parse(JSON.stringify(window.__lista));
        delete d._proiezione;
        d.notes = window.__note;
        await new Promise((ok) => setTimeout(ok, 1500));
        return ids.map(() => d);
      },
    });
    window.__mgTest.setData([JSON.parse(JSON.stringify(riga))]);
    window.__vuoto = 0;
    new MutationObserver(() => {
      const t = document.getElementById('mgThread')?.textContent || '';
      if (t.includes('Caricamento della conversazione') || !t.includes('Riga 120')) window.__vuoto += 1;
    }).observe(document.getElementById('mgDetail'), { childList: true, subtree: true, characterData: true });
  }, { v1: righe('uno') });
  await page.evaluate(() => window.__mgTest.openDetail('fbW'));
  await expect(page.locator('#mgThread')).toContainText('Riga 120 versione uno', { timeout: 15_000 });
  // Lo scorrimento a metà report.
  await page.evaluate(() => {
    let el = document.getElementById('mgThread');
    while (el && el.scrollHeight <= el.clientHeight + 2) el = el.parentElement;
    el.dataset.verScorre = '1';
    el.scrollTop = 500;
  });
  await page.evaluate(() => { window.__vuoto = 0; });

  for (const [v, ora] of [['due', '2026-12-14T10:01:00.000000Z'], ['tre', '2026-12-14T10:02:00.000000Z']]) {
    await page.evaluate(({ v, ora, note }) => {
      window.__lista = { ...window.__lista, _updateTime: ora };
      window.__note = note;
      return window.__mgTest.liveMessage({ kind: 'changed', rows: [JSON.parse(JSON.stringify(window.__lista))] });
    }, { v, ora, note: righe(v) });
    await expect(page.locator('#mgThread')).toContainText(`Riga 120 versione ${v}`, { timeout: 15_000 });
  }
  expect(await page.evaluate(() => window.__letture), 'una lettura all\'apertura e una per giro cambiato').toBe(3);
  expect(await page.evaluate(() => window.__vuoto), 'il report non sparisce mai durante i giri').toBe(0);
  expect(await page.evaluate(() => document.querySelector('[data-ver-scorre]').scrollTop), 'il punto di lettura resta').toBeGreaterThan(400);
});

test('#1330 il numero di Feedback che conta solo pratiche in Aspettano apre Aspettano, non la scheda ricordata', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  const fb = (id, seq, extra) => ({ ...base, _id: id, seq, name: `Pratica ${seq}`, pipeline: giudici, ...extra });
  await page.evaluate((items) => window.__mgTest.setData(items), [
    fb('a1', 11, { status: 'design', statusReason: 'secaudit' }),
    fb('a2', 12, { status: 'design', statusReason: 'secaudit' }),
    fb('r1', 13, { status: 'done' }),
  ]);
  const titolo = await sezione(page, 'feedback').getAttribute('title');
  expect(titolo, 'precondizione: niente nei Ricevuti, due in Aspettano').toMatch(/^0 nei Ricevuti, 2 in Aspettano/);
  await apriScheda(page, 'resolved');
  await sezione(page, 'routine').click();
  await sezione(page, 'feedback').click();
  await attiva(page, 'waiting');
  await expect(page.locator('.mg-item[data-id="a1"]')).toBeVisible();
});

test('#1202.1 il derivato che sta in un\'altra sezione si apre dal rombo, nella sua sezione', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  const LAVORO = {
    ...base, _id: 'fb-lav', seq: 1500, name: 'Lavoro consegnato', status: 'design', statusReason: 'clarify', pipeline: giudici,
    livelli: { l3: { esito: 'segnalato', ruolo: 'verifier', at: '2026-10-12T08:00:00Z', testo: 'Il rilievo di livello 2 è uscito a parte: la tua risposta va in #1500.2, dove c\'è la domanda.' } },
    notes: 'Report.\n\n--- Aggiornamento dell\'agente del 12/10/26, 08:00 ---\nUn rilievo è uscito nel feedback #1500.2: rispondi lì.',
  };
  const DERIVATO = { ...base, _id: 'fb-der2', seq: 1500, subSeq: 2, name: 'Derivato già risolto', status: 'done', pipeline: giudici, createdAt: '2026-10-12T09:00:00Z' };
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), [LAVORO, DERIVATO]);
  await page.evaluate(() => window.__mgTest.openDetail('fb-lav'));
  await page.locator('#mgLivelliRow .mg-forma[data-livello="l3"]').click();
  const link = page.locator('#mgSideBody .mg-num-link', { hasText: '#1500.2' }).first();
  await expect(link).toBeVisible();
  await link.click();
  await attiva(page, 'resolved');
  await expect(page.locator('.mg-item--selected')).toHaveAttribute('data-id', 'fb-der2');
  await expect(page.locator('.mg-item--selected')).toContainText('Derivato già risolto');

  // Dalla conversazione, stessa apertura.
  await apriScheda(page, 'waiting');
  await page.evaluate(() => window.__mgTest.openDetail('fb-lav'));
  await page.locator('#mgThread .mg-num-link', { hasText: '#1500.2' }).click();
  await attiva(page, 'resolved');
  await expect(page.locator('.mg-item--selected')).toHaveAttribute('data-id', 'fb-der2');
});

test('#1330 «Riporta tutte le colonne» resta anche alla riapertura della pagina', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  const largh = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().width);
  const trascina = async (sel, dx) => {
    const box = await page.locator(sel).boundingBox();
    const y = box.y + Math.min(200, box.height / 2);
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, y, { steps: 8 });
    await page.mouse.up();
  };
  const lista = await largh('#mgListCol');
  const lato = await largh('#mgSideCol');
  await trascina('#mgDividerLeft', 140);
  await trascina('#mgDividerRight', -120);
  expect(await largh('#mgListCol')).toBeGreaterThan(lista + 110);
  await page.locator('#mgDividerLeft').click({ button: 'right' });
  await menuDi(page).scegli('Riporta tutte le colonne alla misura iniziale');
  await expect.poll(() => largh('#mgListCol')).toBeLessThan(lista + 4);
  await expect.poll(() => largh('#mgSideCol')).toBeLessThan(lato + 4);

  await page.goto(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#mgDividerLeft')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await largh('#mgListCol'), 'la lista resta alla misura iniziale').toBeLessThan(lista + 4);
  expect(await largh('#mgSideCol'), 'il pannello resta alla misura iniziale').toBeLessThan(lato + 4);
});

test('#1330 con fusioni in attesa, zoom 249% e finestra minima la pagina non esce dal fondo, in Feedback e in Automazioni', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const ora = Date.now();
  const richiesta = (id) => ({
    id, branch: `claude/${id}`, sha: 'abcdef1234567890abcdef1234567890abcdef12', who: 'owner@example.invalid', origin: 'local', num: '',
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca le guardie di sicurezza', items: ['src/main/auth/config.js'] }],
    createdAtMs: ora - 180000, expiresAtMs: ora + 6 * 86400000, expired: false, used: false, discarded: false, outcome: '',
  });
  const page = await openTab(MANAGE);
  await apri(page, { pending: [richiesta('q1'), richiesta('q2'), richiesta('q3')] });
  await page.evaluate((items) => window.__mgTest.setData(items), [{ ...base, _id: 'i1', seq: 1, name: 'Uno', status: 'unlabeled' }]);
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await page.evaluate(() => { document.getElementById('mgBanner').hidden = true; window.__mgTest.setTab('inbox'); });
  const fuori = [];
  for (const [w, h] of [[1024, 700], [720, 500]]) {
    await app.evaluate(async ({ BrowserWindow }, [w, h]) => {
      const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      if (win) win.setContentSize(w, h);
    }, [w, h]);
    for (const l of [3, 4, 5]) {
      await app.evaluate(async ({ webContents }, l) => {
        for (const wc of webContents.getAllWebContents()) {
          try { if ((wc.getURL() || '').includes('manage.html')) wc.setZoomLevel(l); } catch (_) {}
        }
      }, l);
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const g = document.getElementById('mgReviewGrid').getBoundingClientRect();
        return { v: document.documentElement.clientHeight, s: document.documentElement.scrollHeight, gb: Math.round(g.bottom), gh: Math.round(g.height) };
      });
      console.log('MISURA', w, h, l, JSON.stringify(m));
      if (m.s > m.v + 2 || m.gb > m.v + 2) fuori.push(`${w}x${h} zoom ${l}: pagina ${m.s} su ${m.v}, fondo aree ${m.gb}`);
      await page.screenshot({ path: `tests/.shots/verifica-1846-${w}x${h}-z${l}.png` });
    }
  }
  expect(fuori).toEqual([]);
});
