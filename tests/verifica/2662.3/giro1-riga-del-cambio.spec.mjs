// Verifica #2662.3 giro 1: la riga del cambio nella home coi passi della segnalazione (schermo al 125%, finestra a
// tutto schermo, stile scritto nelle Preferenze), tre cambi insieme e annullo a 1000 pixel. Si guarda il testo visibile.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { letto } from '../../helpers/rigaTagliata.mjs';

const STILE = 'Rispondi in modo breve, diretto e senza giri di parole, dammi del tu';

// Il testo che l'occhio vede: le lettere dentro ogni antenato che taglia, più «…» dove un pezzo taglia coi puntini.
const visibile = (loc) => loc.evaluate((t) => {
  let out = '';
  const giro = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 3) { giro(c); continue; }
      const chiusi = [];
      for (let a = c.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowX !== 'visible') chiusi.push(a);
      }
      let pezzo = '';
      let tagliato = false;
      for (let i = 0; i < c.textContent.length; i++) {
        const r = document.createRange();
        r.setStart(c, i); r.setEnd(c, i + 1);
        const b = r.getBoundingClientRect();
        if (chiusi.every((a) => b.right <= a.getBoundingClientRect().right + 0.5)) pezzo += c.textContent[i];
        else tagliato = true;
      }
      const conPuntini = tagliato && chiusi.some((a) => getComputedStyle(a).textOverflow === 'ellipsis');
      out += tagliato ? `${pezzo}${conPuntini ? '…' : '⟂'}` : pezzo;
    }
  };
  giro(t);
  return out;
});

const finestra = async (app, page, larga, alta = 824) => {
  await app.evaluate(({ BrowserWindow }, [l, h]) => { for (const w of BrowserWindow.getAllWindows()) if (w._filoTabs) w.setSize(l, h); }, [larga, alta]);
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(larga + 100);
};

const rigaNata = async (page, testo) => {
  const nata = page.locator('.dash-cambio', { hasText: testo }).last();
  await expect(nata).toBeVisible({ timeout: 10_000 });
  return page.locator(`.dash-cambio[data-id="${await nata.getAttribute('data-id')}"]`);
};

test('stile scritto nelle Preferenze: a tutto schermo la riga del cambio mostra le prime parole del valore', async ({ app, openTab, shell }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await finestra(app, casa, 1536);
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#agentStyleText', { timeout: 8_000 });
  await pref.fill('#agentStyleText', STILE);
  await expect(pref.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  await shell.locator('.tab').first().click();
  const page = await home(app);
  const riga = await rigaNata(page, 'stile dell');
  const testo = riga.locator('.dash-cambio-testo');
  await riga.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-2662.3-tuttoschermo.png' });
  const v = await visibile(testo);
  console.log('tutto schermo:', JSON.stringify(v), 'larga', await page.evaluate(() => window.innerWidth));
  expect(v).not.toContain('⟂');
  expect(v).toMatch(/^stile dell'agente: Rispondi in modo breve/);
  const l = await letto(testo);
  expect(l.silenziosi).toEqual([]);

  await finestra(app, page, 1000);
  await riga.hover();
  await riga.locator('.dash-cambio-annulla').click();
  await expect(riga.locator('.dash-cambio-stato')).toHaveText('annullato', { timeout: 10_000 });
  await page.mouse.move(5, 5);
  const a = await visibile(testo);
  console.log('annullata a 1000:', JSON.stringify(a));
  await riga.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-2662.3-annullata-1000.png' });
  expect(a).not.toContain('⟂');
  // Prima del lavoro «R… · annullato»: qui il valore tiene lo spazio che la provenienza gli lasciava.
  expect(a).toMatch(/^stile dell'agente: Rispo\S*…/);
});

test('tre impostazioni cambiate insieme: il primo valore si legge e nessuna parola è troncata senza puntini', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await finestra(app, page, 1536);
  const tts = await app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => s.tts || {}));
  await app.evaluate((_e, [s, t]) => globalThis.SN_STORAGE.updateSettings({
    agentStyle: s,
    tts: { ...t, voice: 'Microsoft Elsa Online Natural Italian Italy', modelVoice: 'voce calda numero sette' },
  }), [STILE, tts]);
  const riga = await rigaNata(page, 'voce');
  const testo = riga.locator('.dash-cambio-testo');
  await riga.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-2662.3-tre.png' });
  const v = await visibile(testo);
  console.log('tre a tutto schermo:', JSON.stringify(v));
  expect(v).not.toContain('⟂');
  expect(v).toMatch(/^stile dell'agente: Rispondi in modo breve/);

  for (const larga of [1200, 1000]) {
    await finestra(app, page, larga);
    await riga.scrollIntoViewIfNeeded();
    const s = await visibile(testo);
    console.log(`tre a ${larga}:`, JSON.stringify(s));
    await page.screenshot({ path: `tests/.shots/verifica-2662.3-tre-${larga}.png` });
    expect(s).not.toContain('⟂');
    expect(s).toMatch(/^stile dell'agente: Rispondi in/);
  }
});
