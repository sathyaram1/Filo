// Esplorazione del #4508: la scheda con pochi tester, finestra stretta, trascinamento, menu delle colonne, versioni miste.
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

// `gruppi`: [{ da, a, giorno, app, righe: [[cosa, tipo, voce, n, costo, livello]] }]
async function mainFinto(app, gruppi) {
  await app.evaluate((_e, gruppi) => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    globalThis.__veri = globalThis.__veri || { isAdmin: ga.isAdmin, getIdToken: ga.getIdToken, fetch: globalThis.fetch };
    ga.isAdmin = () => true; ga.getIdToken = async () => 'token-finto';
    const C = globalThis.SN_CONTATORI; const G = globalThis.SN_CONTATORI_GUARDIANO;
    const giorno = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return C.giornoDi(d.getTime()); };
    const docs = []; const delG = [];
    for (const g of gruppi) for (let i = g.da; i < g.a; i++) {
      const ora = C.oraVuota();
      for (const [cosa, tipo, voce, n, costo = '2', livello = 'default'] of g.righe) {
        for (let k = 0; k < n; k++) {
          if (cosa === 'conferma') C.registraConferma(ora, tipo, { livello, costo, origine: 'chat', risposta: 'chiede', esito: voce });
          else if (cosa === 'annullato') C.registraAnnullato(ora, tipo);
          else G.registra(ora, cosa, tipo, { livello, costo }, voce);
        }
      }
      const base = { pseudonimo: `c0ffee${String(i).padStart(14, '0')}`, chiave: `${giorno(g.giorno)}T11`, app: g.app, os: 'linux', dati: ora };
      docs.push(C.documento(base));
      if (!G.senzaDati(G.documento(base))) delG.push(G.documento(base));
    }
    const fs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(fs) } }
      : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } });
    globalThis.fetch = async (url, init) => {
      let q = null; try { q = JSON.parse(init.body).structuredQuery; } catch (_) {}
      const filtri = q?.where?.compositeFilter?.filters; const coll = q?.from?.[0]?.collectionId;
      if (!String(url).includes(':runQuery') || ![C.COLLEZIONE, G.COLLEZIONE].includes(coll) || filtri?.[0]?.fieldFilter?.op !== 'GREATER_THAN_OR_EQUAL') return globalThis.__veri.fetch(url, init);
      const [dal, al] = filtri.map((f) => f.fieldFilter.value.stringValue);
      const righe = (coll === G.COLLEZIONE ? delG : docs).filter((d) => d.giorno >= dal && d.giorno <= al)
        .map((d) => ({ document: { name: `x/${coll}/${C.idDocumento(d)}`, fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, fs(v)])) } }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'x' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, gruppi);
}
const rimetti = (app) => app.evaluate(() => {
  const v = globalThis.__veri; if (!v) return;
  const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
  ga.isAdmin = v.isAdmin; ga.getIdToken = v.getIdToken; globalThis.fetch = v.fetch; delete globalThis.__veri;
});
const apri = async (openTab) => {
  const page = await openTab(`${GESTIONE}#contatori`);
  await expect(page.locator('#panel-contatori')).toHaveClass(/mg-panel--active/, { timeout: 15_000 });
  await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click();
  await expect(page.locator('#mgCtDati')).toBeVisible({ timeout: 15_000 });
  return page;
};
const leggi = (page) => page.evaluate(() => ({
  numeri: [...document.querySelectorAll('.mg-ct-num')].map((b) => [b.innerText.replace(/\n+/g, ' | '), b.title]),
  righe: [...document.querySelectorAll('#mgCtAzioni tr')].map((t) => [...t.children].map((c) => c.innerText.replace(/\n/g, ' ')).join(' / ')),
}));

test('tre tester; nessun dato', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mainFinto(app, [{ da: 0, a: 3, giorno: 1, app: '0.2.300', righe: [['conferma', 'CLICCA', 'approvata', 9, '3'], ['giudizi', 'SALVA_LEZIONE', 'blocca', 5]] }]);
  try {
    const page = await apri(openTab);
    console.log('### tre tester', JSON.stringify(await leggi(page), null, 1));
    await mainFinto(app, []);
    await page.locator('#mgCtRileggi').click();
    await page.waitForTimeout(1000);
    console.log('### nessun dato', JSON.stringify(await leggi(page), null, 1));
    await page.screenshot({ path: 'tests/.shots/v-vuoto.png' });
  } finally { await rimetti(app); }
});

test('versioni miste, stretta, menu, trascinamento, riga aperta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mainFinto(app, [
    { da: 0, a: 12, giorno: 1, app: '0.2.300', righe: [
      ['conferma', 'SALVA_LEZIONE', 'automatica', 8], ['conferma', 'ELIMINA_FILE', 'approvata', 1, '4'], ['conferma', 'ESEGUI_COMANDO', 'rifiutata', 1, '3'],
      ['conferma', 'ESEGUI_COMANDO', 'senza-risposta', 1, '3'], ['conferma', 'NAVIGA', 'automatica', 3, '0'],
      ['giudizi', 'SALVA_LEZIONE', 'passa', 6], ['giudizi', 'SALVA_LEZIONE', 'blocca', 4], ['dopo_blocco', 'SALVA_LEZIONE', 'si', 1], ['dopo_blocco', 'SALVA_LEZIONE', 'altra_strada', 1],
      ['giudizi', 'SALVA_LEZIONE', 'muto', 1], ['attesa', 'SALVA_LEZIONE', 's2', 11], ['annullato', 'SALVA_LEZIONE', '', 1],
      ['ignote', 'ESEGUI_COMANDO', 'portata', 1, '2'], ['ignote', 'ESEGUI_COMANDO', 'portata', 2, '3'], ['ignote', 'ESEGUI_COMANDO', 'no', 1, '3'], ['ignote', 'ESEGUI_COMANDO', 'portata', 1, '4'],
      ['script', 'ESEGUI_COMANDO', 'passato', 2],
    ] },
    { da: 12, a: 40, giorno: 1, app: '0.2.299', righe: [['conferma', 'NAVIGA', 'approvata', 2, '2']] },
    { da: 0, a: 40, giorno: 8, app: '0.2.299', righe: [['conferma', 'NAVIGA', 'approvata', 3, '2'], ['conferma', 'ELIMINA_FILE', 'rifiutata', 1, 'altro']] },
  ]);
  try {
    const page = await apri(openTab);
    console.log('### miste', JSON.stringify(await leggi(page), null, 1));
    const azioni = page.locator('#mgCtAzioni');
    for (const t of ['Salva un ricordo', 'Lancia un comando']) {
      const r = azioni.locator('tr.mg-ct-riga', { hasText: t });
      await r.click();
      console.log(`### dettaglio ${t}\n`, await azioni.locator('.mg-ct-dett').innerText());
      await page.screenshot({ path: `tests/.shots/v-dett-${t.slice(0, 5)}.png` });
      await r.click({ button: 'right' });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `tests/.shots/v-menu-riga-${t.slice(0, 5)}.png` });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    for (const nome of ['Guardate', 'Bloccate', 'Smentite', 'Approvate']) {
      const th = azioni.locator('th', { hasText: nome }).first();
      console.log('### intestazione', nome, await th.evaluate((e) => [e.title, e.innerHTML.slice(0, 250)]));
      await th.click({ button: 'right' });
      await page.waitForTimeout(400);
      if (nome === 'Bloccate') await page.screenshot({ path: 'tests/.shots/v-menu-colonna.png' });
      console.log('   menu:', await page.locator('.mg-ctxmenu').allInnerTexts());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }
    const num = page.locator('.mg-ct-num[data-numero="blocchi"]');
    await num.click({ button: 'right' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'tests/.shots/v-menu-numero.png' });
    console.log('   menu numero:', await page.locator('.mg-ctxmenu').allInnerTexts());
    await page.keyboard.press('Escape');
    console.log('### trascina', await num.evaluate((b) => { const dt = new DataTransfer(); b.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); return dt.getData('text/plain'); }));
    for (const id of ['domande', 'chiesto', 'si', 'blocchi']) {
      await page.locator(`.mg-ct-num[data-numero="${id}"]`).click();
      console.log('### ordine', id, await azioni.locator('tr.mg-ct-riga td:first-child').allTextContents());
      await page.locator(`.mg-ct-num[data-numero="${id}"]`).click();
    }
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(760, 800); });
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/.shots/v-stretta.png' });
  } finally { await rimetti(app); }
});
