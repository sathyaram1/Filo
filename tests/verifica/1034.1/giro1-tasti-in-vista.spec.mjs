// Giro 1 di #1034.1: stringendo la finestra e allargando le colonne laterali col mouse, tutti i tasti della pratica
// restano in vista e l'ultimo («È mio»/«Segna fidato») si preme senza scorrere.
import { test, expect } from '../../fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';
const BASE = { text: 'Testo della segnalazione.', name: 'Prova', seq: 12, subSeq: 0, createdAt: '2026-06-22T10:00:00Z', images: [] };
const CASI = [
  ['sospetto', 'inbox', { ...BASE, _id: 'v-file', status: 'suspicious_file', clientId: 'owner:abc' }],
  ['normale', 'inbox', { ...BASE, _id: 'v-new', status: 'new', clientId: 'tester@example.com' }],
  ['coda', 'queue', { ...BASE, _id: 'v-coda', status: 'todo', reviewDecision: 'accepted', clientId: 'tester@example.com' }],
];

async function apri(page, fb, tab) {
  await page.evaluate(([f, t]) => {
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([f]);
    window.__mgTest.setTab(t);
    window.__mgTest.openDetail(f._id);
  }, [fb, tab]);
  await expect(page.locator('#mgFiduciaBtn')).toBeVisible();
}

async function misura(page) {
  return page.evaluate(() => {
    const col = document.getElementById('mgOwnerBar').getBoundingClientRect();
    const fila = document.querySelector('.mg-owner-tasti');
    const tasti = [...fila.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => {
      const r = b.getBoundingClientRect();
      const visto = [[r.left + 5, r.top + 5], [r.right - 5, r.bottom - 5], [r.left + r.width / 2, r.top + r.height / 2]]
        .every(([x, y]) => b.contains(document.elementFromPoint(x, y)));
      return { nome: b.textContent.trim(), visto, dentro: r.left >= col.left && r.right <= col.right + 0.5, taglio: b.scrollWidth > b.clientWidth + 1 };
    });
    return { colonna: Math.round(col.width), scorre: fila.scrollWidth > fila.clientWidth + 1, tasti };
  });
}

function controlla(m, dove) {
  expect(m.scorre, `${dove}: la fila scorre`).toBe(false);
  expect(m.tasti.length, dove).toBeGreaterThanOrEqual(4);
  for (const t of m.tasti) expect(t, `${dove}: ${t.nome}`).toMatchObject({ visto: true, dentro: true, taglio: false });
}

test('finestra stretta e colonne laterali allargate: tutti i tasti in vista e l\'ultimo si preme', async ({ openTab, app }, info) => {
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.filo);
  await page.evaluate(() => {
    window.__scritti = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg?.type === 'fiducia_segna') { window.__scritti.push(msg.feedbackId); return { ok: true, fiducia: 'fidato' }; }
      return msg?.type === 'feedback_update' ? { ok: true, by: 'owner@esempio' } : orig(msg);
    };
  });
  for (const w of [1280, 1000, 800]) {
    await app.evaluate(({ BrowserWindow }, x) => {
      const win = BrowserWindow.getAllWindows().find((y) => y._filoTabs);
      win.setSize(x, win.getSize()[1]);
    }, w);
    await page.waitForFunction((x) => Math.abs(window.outerWidth - x) < 40, w);
    for (const [nome, tab, fb] of CASI) {
      await apri(page, fb, tab);
      const m = await misura(page);
      console.log(w, nome, JSON.stringify(m));
      await page.screenshot({ path: info.outputPath(`${nome}-${w}.png`) });
      controlla(m, `${nome} a ${w}`);
    }
  }

  // Le due colonne laterali allargate trascinando i divisori, come farebbe l'owner.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((y) => y._filoTabs);
    win.setSize(1280, win.getSize()[1]);
  });
  await page.waitForFunction(() => Math.abs(window.outerWidth - 1280) < 40);
  const divisori = page.locator('.mg-divider:visible');
  const quanti = await divisori.count();
  expect(quanti).toBeGreaterThan(0);
  for (let i = 0; i < quanti; i += 1) {
    const b = await divisori.nth(i).boundingBox();
    const destro = (await divisori.nth(i).getAttribute('id')) === 'mgDividerRight';
    await page.mouse.move(b.x + b.width / 2, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + (destro ? -400 : 400), b.y + 200, { steps: 8 });
    await page.mouse.up();
  }
  for (const [nome, tab, fb] of CASI) {
    await apri(page, fb, tab);
    const m = await misura(page);
    console.log('colonne', nome, JSON.stringify(m));
    await page.screenshot({ path: info.outputPath(`${nome}-colonne.png`) });
    controlla(m, `${nome} con le colonne allargate`);
  }
  await page.locator('#mgFiduciaBtn').click();
  await expect(page.locator('#mgFiduciaBtn')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__scritti)).toEqual(['v-coda']);
  controlla(await misura(page), 'dopo il clic');
});
