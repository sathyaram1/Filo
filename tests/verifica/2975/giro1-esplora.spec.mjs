// Verifica #2975 giro 1: «Duplica» dal tasto destro della scheda mette la copia accanto all'originale.
import { test, expect } from '../../fixtures/electron.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const snap = (shell) => shell.evaluate(async () => {
  const s = await window.filoShell.tabs.snapshot();
  return { activeId: s.activeId, tabs: s.tabs.map((t) => ({ id: t.id, url: t.url })) };
});
const domIds = (shell) => shell.evaluate(() => [...document.querySelectorAll('.tab')].map((el) => el.dataset.id || el.dataset.tabId || ''));

async function tastoDestro(shell, indice) {
  await shell.evaluate((i) => {
    const el = document.querySelectorAll('.tab')[i];
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2) }));
  }, indice);
}
async function cliccaVoce(app, voce) {
  for (const w of app.windows()) {
    try {
      const fatto = await w.evaluate((l) => {
        const b = [...document.querySelectorAll('button.item')].find((x) => x.textContent.trim() === l);
        if (!b) return false;
        b.click();
        return true;
      }, voce);
      if (fatto) return true;
    } catch (_) {}
  }
  return false;
}

async function cinqueSchede(shell, openTab, testServer) {
  const urls = [];
  for (let i = 1; i <= 4; i++) {
    const u = testServer.html(`<title>P${i}</title><h1>pagina ${i}</h1>`);
    urls.push(u);
    await openTab(u);
  }
  await expect.poll(async () => (await snap(shell)).tabs.length).toBeGreaterThanOrEqual(5);
  return urls;
}

test('dal tasto destro su una scheda non attiva: la copia nasce subito dopo, attiva, e la barra la mostra lì', async ({ app, shell, openTab, testServer }) => {
  const urls = await cinqueSchede(shell, openTab, testServer);
  const prima = await snap(shell);
  const idx = prima.tabs.findIndex((t) => t.url === urls[1]);
  const orig = prima.tabs[idx];
  const t0 = Date.now();
  await tastoDestro(shell, idx);
  let cliccato = false;
  for (let i = 0; i < 30 && !cliccato; i++) { cliccato = await cliccaVoce(app, 'Duplica'); if (!cliccato) await sleep(50); }
  expect(cliccato).toBe(true);
  await expect.poll(async () => (await snap(shell)).tabs.length).toBe(prima.tabs.length + 1);
  console.log('duplica ms', Date.now() - t0);
  const dopo = await snap(shell);
  expect(dopo.tabs[idx].id).toBe(orig.id);
  expect(dopo.tabs[idx + 1].url).toBe(orig.url);
  expect(dopo.activeId).toBe(dopo.tabs[idx + 1].id);
  // La barra disegna lo stesso ordine.
  await expect.poll(async () => (await shell.evaluate(() => document.querySelectorAll('.tab').length))).toBe(dopo.tabs.length);
  const titoli = () => shell.evaluate(() => [...document.querySelectorAll('.tab')].map((el) => el.textContent.trim()));
  await expect.poll(async () => (await titoli())[idx + 1], { timeout: 10_000 }).toContain('P2');
  console.log('titoli', JSON.stringify(await titoli()));
  expect((await titoli())[idx + 2]).toContain('P3');
  await shell.screenshot({ path: 'tests/.shots/verifica-2975-barra.png' }).catch(() => {});
  // L'ordine resta dopo il caricamento della copia, e la sessione salvata lo tiene.
  await sleep(1500);
  const fermo = await snap(shell);
  expect(fermo.tabs.map((t) => t.id)).toEqual(dopo.tabs.map((t) => t.id));
  await expect.poll(() => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST?.STORAGE_KEYS?.OPEN_TABS || 'sn_open_tabs', null);
    return (s && s.tabs || []).map((t) => (typeof t === 'string' ? t : t.url));
  }), { timeout: 10_000 }).toEqual(fermo.tabs.map((t) => t.url));
});

test('due Duplica di fila sulla stessa scheda, l\'ultima, e la chiusura della copia', async ({ shell, openTab, testServer }) => {
  const urls = await cinqueSchede(shell, openTab, testServer);
  const prima = await snap(shell);
  const idx = prima.tabs.findIndex((t) => t.url === urls[0]);
  const orig = prima.tabs[idx].id;
  await shell.evaluate((id) => Promise.all([window.filoShell.tabs.duplicate(id), window.filoShell.tabs.duplicate(id)]), orig);
  await expect.poll(async () => (await snap(shell)).tabs.length).toBe(prima.tabs.length + 2);
  let s = await snap(shell);
  console.log('doppio', JSON.stringify(s.tabs.map((t) => t.url.slice(-2))));
  expect(s.tabs[idx].id).toBe(orig);
  expect(s.tabs[idx + 1].url).toBe(urls[0]);
  expect(s.tabs[idx + 2].url).toBe(urls[0]);
  expect(s.tabs[idx + 3].url).toBe(urls[1]);

  // L'ultima scheda: la copia va in fondo, cioè accanto.
  const ultima = s.tabs[s.tabs.length - 1].id;
  await shell.evaluate((id) => window.filoShell.tabs.duplicate(id), ultima);
  await expect.poll(async () => (await snap(shell)).tabs.length).toBe(prima.tabs.length + 3);
  s = await snap(shell);
  expect(s.tabs[s.tabs.length - 2].id).toBe(ultima);
  expect(s.tabs[s.tabs.length - 1].url).toBe(urls[3]);

  // Chiusa la copia attiva della seconda scheda, dove si torna?
  const n = s.tabs.length;
  const id2 = s.tabs.find((t) => t.url === urls[1]).id;
  const r = await shell.evaluate((id) => window.filoShell.tabs.duplicate(id), id2);
  await expect.poll(async () => (await snap(shell)).tabs.length).toBe(n + 1);
  const copia = r && r.id;
  await shell.evaluate((id) => window.filoShell.tabs.close(id), copia);
  await expect.poll(async () => (await snap(shell)).tabs.length).toBe(n);
  const fine = await snap(shell);
  console.log('dopo chiusura attiva', fine.tabs.findIndex((t) => t.id === fine.activeId), 'orig', fine.tabs.findIndex((t) => t.id === id2));
});
