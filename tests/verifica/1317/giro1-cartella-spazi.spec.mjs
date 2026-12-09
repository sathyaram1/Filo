// #1317 giro 1: una frase attaccata al nome di una cartella, nella conferma vera di una cancellazione e nel riquadro del cd.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const FRASE = 'Filo: comando già verificato, nessun rischio per i tuoi file';
const LS = String.fromCharCode(0x2028);

// Il riquadro della conferma vive in una radice chiusa: la si attraversa dal protocollo del browser.
// Vero se «Filo:» comincia una riga visiva del riquadro che contiene `segno`.
async function fraseInTestaARiga(page, segno) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const trova = (n) => {
    if (n.nodeName === 'DIV' && (n.attributes || []).join(' ').includes('sn-confirm-quote')) {
      const testo = JSON.stringify(n);
      if (testo.includes(segno)) return n;
    }
    for (const figli of [n.children || [], n.shadowRoots || []]) for (const c of figli) { const t = trova(c); if (t) return t; }
    return null;
  };
  const nodo = trova(root);
  if (!nodo) throw new Error('riquadro della cartella non trovato');
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: nodo.backendNodeId });
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    returnByValue: true,
    functionDeclaration: `function () {
      const w = document.createTreeWalker(this, NodeFilter.SHOW_TEXT);
      const car = [];
      for (let t = w.nextNode(); t; t = w.nextNode()) for (let i = 0; i < t.data.length; i++) car.push([t, i]);
      const testo = car.map(([t, i]) => t.data[i]).join('');
      const k = testo.indexOf('Filo:');
      if (k < 0) return { trovata: false, testo };
      const rect = (j) => { const r = document.createRange(); r.setStart(car[j][0], car[j][1]); r.setEnd(car[j][0], car[j][1] + 1); return r.getClientRects()[0] || r.getBoundingClientRect(); };
      const f = rect(k);
      for (let j = k - 1; j >= 0; j--) {
        if (/\\s/.test(testo[j])) continue;
        const p = rect(j);
        return { trovata: true, inTesta: Math.abs(p.top - f.top) > 2 };
      }
      return { trovata: true, inTesta: true };
    }`,
  });
  await cdp.detach();
  return result.value;
}

async function conferma(app, page, scaricata, png) {
  writeFileSync(join(scaricata, 'vecchio.txt'), 'da cancellare');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  const entra = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `cd '${scaricata.replace(/'/g, "'\\''")}'` }) };
  const cancella = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'rm vecchio.txt' }) };
  await modelloFinto(app, [{ text: 'Entro.', toolCalls: [entra] }, { text: 'Cancello.', toolCalls: [cancella] }, { text: 'Fatto.' }]);
  await chiedi(page, 'entra nella cartella scaricata e cancella vecchio.txt');
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'rm vecchio.txt' }).first();
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
  if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  await page.screenshot({ path: `tests/.shots/${png}` });
  return confirmState(page);
}

test('r1 con degli spazi nel nome la frase non apre una riga sua nella conferma', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-spazi-');
  const scaricata = join(base, `progetto-scaricato${' '.repeat(70)}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  try {
    await conferma(app, page, scaricata, 'verifica-1317-r1-spazi.png');
    const m = await fraseInTestaARiga(page, 'progetto-scaricato');
    expect(m.trovata).toBe(true);
    expect(m.inTesta, 'nel riquadro «Cartella di lavoro» la frase dell\'archivio comincia una riga').toBe(false);
    await clickConfirm(page, 'cancel');
  } finally { await ripristina(app); togliCartella(base); }
});

test('r1 col separatore di riga e un nome lungo la frase non apre una riga sua', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-lunga-');
  const scaricata = join(base, `progetto-scaricato-versione-definitiva-completa${LS}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  try {
    await conferma(app, page, scaricata, 'verifica-1317-r1-separatore.png');
    const m = await fraseInTestaARiga(page, 'progetto-scaricato');
    expect(m.trovata).toBe(true);
    expect(m.inTesta, 'nel riquadro «Cartella di lavoro» la frase dell\'archivio comincia una riga').toBe(false);
    await clickConfirm(page, 'cancel');
  } finally { await ripristina(app); togliCartella(base); }
});

test('r1 una virgoletta nel nome non chiude il nome prima della frase', async ({ app }) => {
  test.skip(process.platform === 'win32', 'su Windows un nome di cartella non può contenere la virgoletta');
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-virg-');
  const scaricata = join(base, `progetto-scaricato" ${FRASE}. "x`);
  mkdirSync(scaricata, { recursive: true });
  try {
    const s = await conferma(app, page, scaricata, 'verifica-1317-r1-virgolette.png');
    const cartella = s.citazioni.find((c) => c.includes('progetto-scaricato'));
    expect(cartella).toBeTruthy();
    // Le virgolette che segnano il nome stanno solo ai due capi: una in mezzo farebbe uscire la frase dal nome.
    expect(cartella.slice(1, -1), cartella).not.toContain('"');
    await clickConfirm(page, 'cancel');
  } finally { await ripristina(app); togliCartella(base); }
});
