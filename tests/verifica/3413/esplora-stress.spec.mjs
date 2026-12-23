// Esplorazione: gesti in fretta mentre le righe si riempiono, giri dal vivo, fusioni che cambiano, uscita e rientro.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const N = 3000;
test('stress', async () => {
  test.setTimeout(600_000);
  const userData = cartellaTemporanea('filo-stress-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  const errori = [];
  const nota = (...a) => console.log('[stress]', ...a);
  try {
    const { page } = await apriGestione(app);
    page.on('pageerror', (e) => errori.push(String(e)));
    await page.waitForTimeout(3000);
    const foto = () => page.evaluate(async () => {
      const fine = performance.now() + 20000;
      while (document.querySelector('#mgList .mg-item:empty') && performance.now() < fine) await new Promise((r) => setTimeout(r, 50));
      return Array.from(document.querySelectorAll('#mgList .mg-item')).map((el) => `${el.dataset.id}|${el.innerText.replace(/\s+/g, ' ')}|${el.title}|${el.className.replace(' mg-item--arrivata', '')}`);
    });
    const ordine = () => page.evaluate(() => window.__mgTest.currentOrder());
    // 1. Schede cambiate a raffica: la lista finale è quella giusta e piena.
    const cambia = async (seq, passo) => { for (const t of seq) { await page.evaluate((x) => window.__mgTest.setTab(x), t); await page.waitForTimeout(passo); } };
    await cambia(['resolved'], 100); const giusta = await foto();
    await cambia(['archived', 'resolved', 'inbox', 'archived', 'queue', 'resolved'], 5);
    const a = await foto();
    nota('raffica uguale', a.length, JSON.stringify(a) === JSON.stringify(giusta), JSON.stringify(await ordine()) === JSON.stringify(a.map((x) => x.split('|')[0])));
    // 2. Ricerca aperta e chiusa a metà riempimento.
    await cambia(['inbox', 'resolved'], 5);
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    await page.waitForTimeout(300);
    nota('righe a ricerca aperta', await page.evaluate(() => document.querySelectorAll('#mgList > *').length));
    await page.evaluate(() => window.__mgTest.runSearch('zaffiro1234fine'));
    nota('trovate', await page.evaluate(() => Array.from(document.querySelectorAll('#mgList .mg-item')).map((x) => x.dataset.id)));
    await page.keyboard.press('Escape');
    const b = await foto();
    nota('dopo ricerca uguale', JSON.stringify(b) === JSON.stringify(giusta), b.length);
    // 3. Un giro dal vivo mentre si guarda a metà lista: la riga sotto gli occhi non si muove.
    await page.mouse.move(700, 5);
    const vista = () => page.evaluate(() => { const l = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((e) => e.scrollHeight > e.clientHeight + 4); const r = l.getBoundingClientRect(); const el = Array.from(document.querySelectorAll('#mgList .mg-item')).find((x) => x.getBoundingClientRect().top >= r.top); return [el.dataset.id, Math.round(el.getBoundingClientRect().top), Math.round(l.scrollTop)]; });
    await page.evaluate(() => { const l = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((e) => e.scrollHeight > e.clientHeight + 4); l.scrollTop = l.scrollHeight * 0.5; });
    await page.waitForTimeout(300);
    const v0 = await vista();
    await app.evaluate((_e, { nome }) => {
      const ora = new Date().toISOString(); const d = globalThis.__docs;
      for (let k = 0; k < 6; k += 1) d.push({ ...d.find((x) => x._id === 'f101'), _id: `n${k}`, seq: 9000 + k, name: nome, createdAt: ora, _updateTime: ora, updatedAt: ora });
      const x = d.findIndex((y) => y._id === 'f2501'); d.splice(x, 1);
    }, { nome: dati.cifra('Arrivata adesso') });
    await page.evaluate(() => window.__mgTest.pollNow());
    await page.waitForTimeout(800);
    nota('vista prima e dopo', JSON.stringify(v0), JSON.stringify(await vista()));
    const c = await foto();
    nota('righe dopo il giro', c.length, 'era', giusta.length, 'doppie', c.length - new Set(c.map((x) => x.split('|')[0])).size);
    // 4. Fusione nuova su una riga: la riga passa nella sua scheda.
    await page.evaluate(() => window.__mgTest.setTab('queue')); await page.waitForTimeout(500);
    const inFila = await ordine(); const id = inFila[5];
    await app.evaluate((_e, { id }) => { const f = globalThis.__fusioni; f.pending.push({ ...f.pending[0], id: 'nuovissima'.padEnd(24, '0'), feedbackId: id, num: '' }); }, { id });
    await page.evaluate(() => window.__mgTest.loadMergeApprovals()); await page.waitForTimeout(500);
    const dove = {};
    for (const t of ['inbox', 'waiting', 'queue']) { await page.evaluate((x) => window.__mgTest.setTab(x), t); dove[t] = (await ordine()).includes(id); }
    nota('fusione nuova', id, JSON.stringify(dove));
    // 5. Modifica sul posto: la riga segue.
    // 6. Uscita dall'account con la Gestione aperta: i file.
    const file = () => app.evaluate(async () => { const fs = process.getBuiltinModule('node:fs'); const p = process.getBuiltinModule('node:path'); await globalThis.__filoChiaroGestione.scritto(); const u = process.env.FILO_USER_DATA; return fs.readdirSync(u).filter((x) => /gestione/.test(x)).map((x) => `${x}:${fs.statSync(p.join(u, x)).size}:${(fs.statSync(p.join(u, x)).mode & 0o777).toString(8)}`); });
    nota('file', JSON.stringify(await file()));
    // 7. Finestra stretta e larga durante il riempimento.
    for (const [w, h] of [[900, 600], [1536, 900], [1280, 800]]) {
      await page.evaluate((x) => window.__mgTest.setTab(x), 'inbox'); await page.waitForTimeout(100);
      await page.evaluate((x) => window.__mgTest.setTab(x), 'resolved');
      await app.evaluate(({ BrowserWindow }, [w, h]) => { const x = BrowserWindow.getAllWindows().find((y) => y.isVisible() || true); x.setContentSize(w, h); }, [w, h]);
      const alte = await page.evaluate(async () => { const l = document.getElementById('mgList'); const a = l.offsetHeight; while (l.querySelector('.mg-item:empty')) await new Promise((r) => setTimeout(r, 50)); return [a, l.offsetHeight, innerWidth]; });
      nota('finestra', w, JSON.stringify(alte));
    }
    nota('errori', JSON.stringify(errori));
    expect(errori).toEqual([]);
  } finally { await chiudiApp(app).catch(() => {}); togliCartella(userData); }
});
