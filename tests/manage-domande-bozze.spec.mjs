// #2124: su una scelta visiva ogni opzione porta la schermata della sua bozza, e l'owner sceglie guardando. Il main è
// finto: la parte del server la provano le sue prove.
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';
const RIF = { fb2124: { num: '#2124', priorita: 1, stato: 'design', motivo: 'decisione' } };
const link = (n) => {
  const u = `0123abcd-0123-4567-89ab-0123456789${String(n).padStart(2, '0')}`;
  return `https://firebasestorage.googleapis.com/v0/b/filo-8b9cb.firebasestorage.app/o/feedback%2F1763469000000_${u}.octetstream?alt=media&token=${u}`;
};
const opzione = (testo, tipo, bozza) => Object.assign(
  { testo, pro: `Il pro di «${testo}».`, contro: `Il contro di «${testo}».`, azione: { tipo, feedbackId: 'fb2124' } }, bozza ? { bozza } : {});
const domanda = (numero, opzioni) => ({
  id: `D-${numero}`, numero, stato: 'aperta', priorita: 'importante', fiducia: 'fidato', titolo: 'Barra della scheda larga o stretta?',
  contesto: 'La barra si può disegnare in due modi.', problema: 'Scegli quale tenere.', creataIl: Date.now() - numero, modificataIl: Date.now() - numero,
  opzioni, consiglio: { opzione: 0, perche: 'Si legge meglio.' }, conversazione: [],
});
const VISIVA = domanda(31, [opzione('Larga', 'riprendi', link(1)), opzione('Stretta', 'archivia', link(2))]);
const ALTRA = domanda(32, [opzione('Sì', 'riprendi'), opzione('No', 'archivia')]);

// Le schermate arrivano quando la prova le lascia andare: `__apri(url, ok)`.
async function apri(page, lista) {
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const disegna = (stretta) => {
      const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 800 });
      const g = c.getContext('2d');
      g.fillStyle = '#f4ece0'; g.fillRect(0, 0, 1280, 800);
      g.fillStyle = '#b5673a'; g.fillRect(0, 0, 1280, stretta ? 50 : 130);
      g.fillStyle = '#3a2f25'; g.font = '56px sans-serif'; g.fillText(stretta ? 'barra stretta' : 'barra larga', 80, 420);
      return c.toDataURL('image/png');
    };
    window.__png = [disegna(false), disegna(true)];
    window.__chieste = [];
    const attese = {};
    window.__apri = (url, i) => { const f = attese[url]; delete attese[url]; f(i === null ? { ok: false, error: 'rete assente' } : { ok: true, dataUrl: window.__png[i] }); };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = (msg) => {
      if (!msg || msg.type !== 'feedback_decrypt_image') return orig(msg);
      window.__chieste.push(msg.url);
      return new Promise((r) => { attese[msg.url] = r; });
    };
  });
  await page.evaluate(([l, r]) => window.__mgTest.setDomande(l, { riferimenti: r }), [lista, RIF]);
  await apriScheda(page, 'domande');
}
async function dettaglio(page, id) {
  await page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`).click();
  return page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"]`);
}
const posti = (dq) => dq.locator('.mg-dq-azione').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));

test('ogni opzione mostra la sua bozza, il clic la apre grande ed Esc la chiude', async ({ openTab }) => {
  mkdirSync('tests/.shots', { recursive: true });
  const page = await openTab(MANAGE);
  await apri(page, [VISIVA, ALTRA]);
  const dq = await dettaglio(page, 'D-31');
  await expect(dq.locator('.mg-dq-azione')).toHaveCount(2);
  await expect(dq).toContainText('Il pro di «Larga».');
  await page.screenshot({ path: 'tests/.shots/bozze-attesa.png' });
  const prima = await posti(dq);
  const bozze = dq.locator('.mg-dq-opzione img');
  await expect(bozze).toHaveCount(2);
  expect(await page.evaluate(() => window.__chieste)).toEqual([link(1), link(2)]);

  await page.evaluate(([a, b]) => { window.__apri(a, 0); window.__apri(b, 1); }, [link(1), link(2)]);
  const png = await page.evaluate(() => window.__png);
  await expect(dq.locator('.mg-dq-opzione[data-indice="0"] img')).toHaveJSProperty('src', png[0]);
  await expect(dq.locator('.mg-dq-opzione[data-indice="1"] img')).toHaveJSProperty('src', png[1]);
  await expect.poll(() => bozze.evaluateAll((els) => els.every((e) => e.naturalWidth === 1280))).toBe(true);
  expect(await posti(dq), 'i pulsanti non si spostano quando le schermate arrivano').toEqual(prima);

  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.screenshot({ path: `tests/.shots/bozze-${tema}.png` });
  }

  await bozze.nth(1).click();
  const visore = page.locator('#mgLightbox');
  await expect(visore).toHaveClass(/open/);
  await expect(visore.locator('img')).toHaveJSProperty('src', png[1]);
  await page.screenshot({ path: 'tests/.shots/bozze-aperta.png' });
  await page.keyboard.press('Escape');
  await expect(visore).not.toHaveClass(/open/);
  await expect(dq).toBeVisible();

  await bozze.first().click({ button: 'right' });
  const voci = menuDi(page).locator('.sn-menu-item');
  // Il tasto destro è quello di ogni immagine di Filo.
  await expect(voci.first()).toBeVisible();
  expect(await voci.evaluateAll((els) => els.map((e) => e.title || e.getAttribute('aria-label') || e.textContent).join('|'))).toMatch(/Copia immagine/);
});

test('una bozza che non arriva lo dice, e il clic la riprova', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [VISIVA]);
  const dq = await dettaglio(page, 'D-31');
  const img = dq.locator('.mg-dq-opzione[data-indice="0"] img');
  await page.evaluate((u) => window.__apri(u, null), link(1));
  for (const a of ['alt', 'title']) await expect(img).toHaveAttribute(a, 'La bozza non si è caricata: clic per riprovare');
  await page.screenshot({ path: 'tests/.shots/bozze-fallita.png' });
  await img.click();
  await expect(img).not.toHaveAttribute('title');
  // Un secondo clic mentre carica non chiede due volte.
  await img.click();
  expect(await page.evaluate((u) => window.__chieste.filter((x) => x === u).length, link(1))).toBe(2);
  await page.evaluate((u) => window.__apri(u, 0), link(1));
  await expect.poll(() => img.evaluate((e) => e.naturalWidth)).toBe(1280);
  await expect(img).toHaveAttribute('alt', 'Bozza dell’opzione 1');
});

test('una domanda senza bozze resta com’era', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [ALTRA]);
  const dq = await dettaglio(page, 'D-32');
  await expect(dq.locator('.mg-dq-opzione')).toHaveCount(2);
  await expect(dq.locator('.mg-dq-opzione img')).toHaveCount(0);
});
