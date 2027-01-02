// #4508, giro 2: le tre colonne del guardiano sono «sempre visibili» (pagina di disegno). La spiegazione sotto «Senza
// risposta», su una riga sola, allarga quella colonna e spinge «Smentite» fuori dalla vista. E «Guardate» dice quante volte
// il guardiano ha giudicato: un suo silenzio non è un giudizio.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { GESTIONE } from '../../helpers/gestione.mjs';

// Otto copie, ieri: un ricordo passato tre volte, fermato una e lasciato senza risposta dal guardiano quattro.
async function serverFinto(app) {
  await app.evaluate(() => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'token-finto';
    const [C, G] = [globalThis.SN_CONTATORI, globalThis.SN_CONTATORI_GUARDIANO];
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
    const per = { [C.COLLEZIONE]: [], [G.COLLEZIONE]: [] };
    for (let i = 0; i < 8; i += 1) {
      const ora = C.oraVuota();
      const info = { livello: 'default', costo: '2', origine: 'chat', risposta: 'chiede' };
      const volte = (n, fai) => { for (let k = 0; k < n; k += 1) fai(); };
      volte(5, () => C.registraConferma(ora, 'ELIMINA_FILE', { ...info, esito: 'automatica' }));
      volte(2, () => C.registraConferma(ora, 'ELIMINA_FILE', { ...info, esito: 'approvata' }));
      volte(3, () => G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'passa'));
      G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'blocca');
      volte(4, () => G.registra(ora, 'giudizi', 'ELIMINA_FILE', info, 'muto'));
      G.registra(ora, 'dopo_blocco', 'ELIMINA_FILE', info, 'si');
      const base = { pseudonimo: `c0ffee${String(i).padStart(14, '0')}`, chiave: `${C.giornoDi(d.getTime())}T09`, app: '0.2.300', os: 'win', dati: ora };
      per[C.COLLEZIONE].push(C.documento(base));
      per[G.COLLEZIONE].push(G.documento(base));
    }
    const fs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) }
      : Array.isArray(v) ? { arrayValue: { values: v.map(fs) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } });
    const vera = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      let q = null;
      try { q = JSON.parse((init && init.body) || 'null').structuredQuery; } catch (_) {}
      const coll = q && q.from[0].collectionId;
      const f = q && q.where && q.where.compositeFilter && q.where.compositeFilter.filters;
      if (!per[coll] || !f || f[0].fieldFilter.op !== 'GREATER_THAN_OR_EQUAL') return vera(url, init);
      const [dal, al] = f.map((x) => x.fieldFilter.value.stringValue);
      const righe = per[coll].filter((x) => x.giorno >= dal && x.giorno <= al).map((x, i) => ({ document: { name: `p/${coll}/${i}`, fields: fs(x).mapValue.fields } }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'adesso' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  });
}
async function apri(app, openTab) {
  await serverFinto(app);
  const page = await openTab(`${GESTIONE}#contatori`);
  await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click({ timeout: 15_000 });
  await expect(page.locator('#mgCtAzioni tr.mg-ct-riga').first()).toBeVisible({ timeout: 15_000 });
  return page;
}

test('ESPLORA gesti e finestra stretta', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const n = page.locator('.mg-ct-num');
  for (let i = 0; i < 4; i += 1) console.log('### hover', JSON.stringify(await n.nth(i).getAttribute('title')));
  console.log('### drag', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.mg-ct-num')].map((b) => {
    const dt = new DataTransfer(); b.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); return [b.draggable, dt.getData('text/plain')];
  }))));
  await n.nth(3).click({ button: 'right' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v2-menu-numero.png' });
  await page.keyboard.press('Escape');
  await page.locator('#mgCtAzioni th', { hasText: 'Bloccate' }).click({ button: 'right' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v2-menu-colonna.png' });
  await page.keyboard.press('Escape');
  await page.locator('#mgCtAzioni tr.mg-ct-riga').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/.shots/v2-riga-aperta.png' });
  const y = () => page.evaluate(() => document.querySelector('#mgCtAzioni').getBoundingClientRect().top);
  const a = await y();
  await page.locator('#mgCtFinestra .mg-chip[data-preset="30"]').click();
  await page.waitForTimeout(1200);
  console.log('### tabella ferma al cambio periodo', a, await y());
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(820, 760); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/v2-stretta.png' });
  for (const l of [1440, 1536, 1920]) {
    await app.evaluate(({ BrowserWindow }, l) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(l, 900); }, l);
    await page.waitForTimeout(700);
    console.log('### larghezza', l, JSON.stringify(await page.evaluate(() => {
      const s = [...document.querySelectorAll('#mgCtAzioni th')].find((x) => x.textContent.startsWith('Smentite'));
      let b = s.closest('table').parentElement; while (b && getComputedStyle(b).overflowX === 'visible') b = b.parentElement;
      return [innerWidth, Math.round(s.getBoundingClientRect().right - b.getBoundingClientRect().right)];
    })));
  }
});

test('r2 «Smentite» si vede senza scorrere la tabella di lato', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/v2-colonne.png' });
  const misura = () => page.evaluate(() => {
    const th = [...document.querySelectorAll('#mgCtAzioni th')];
    const s = th.find((x) => x.textContent.startsWith('Smentite'));
    let box = s.closest('table').parentElement;
    while (box && getComputedStyle(box).overflowX === 'visible') box = box.parentElement;
    const larga = Object.fromEntries(th.map((x) => [x.textContent.slice(0, 16), Math.round(x.getBoundingClientRect().width)]));
    return { finestra: innerWidth, fuori: Math.round(s.getBoundingClientRect().right - box.getBoundingClientRect().right), larga };
  });
  const m = await misura();
  console.log('### colonne', JSON.stringify(m));
  const senza = await page.evaluate(() => { const s = [...document.querySelectorAll('#mgCtAzioni th small')].find((x) => x.textContent.includes('mail')); if (s) s.textContent = 'dopo 10 minuti'; return !!s; });
  console.log('### con la nota corta', senza, JSON.stringify(await misura()));
  await page.screenshot({ path: 'tests/.shots/v2-colonne-corta.png' });
  expect(m.fuori).toBeLessThanOrEqual(1);
});

test('r5 «Guardate» non conta le volte in cui il guardiano non ha risposto', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const riga = page.locator('#mgCtAzioni tr.mg-ct-riga', { hasText: 'Mette file nel cestino' });
  console.log('### celle', JSON.stringify(await riga.locator('td').allTextContents()));
  await expect(riga.locator('td').nth(7)).toHaveText('32');
  await expect(riga.locator('td').nth(8)).toHaveText('8 (25%)');
});
