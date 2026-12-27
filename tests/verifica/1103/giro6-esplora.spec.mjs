// Esplorazione del giro 6 (#1103): righe varie in diretta e riaperte, nei due temi, e la dimensione di uno scaricamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { chiedi,home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

const leggi = (page) => page.locator('.dash-activity-row').evaluateAll((els) => els.map((e) => {
  const i = e.querySelector('.dash-activity-row-icon');
  const s = i && i.querySelector('svg');
  const r = s && s.getBoundingClientRect();
  const t = i && i.nextElementSibling && i.nextElementSibling.getBoundingClientRect();
  return { testo: e.innerText.replace(/\s+/g, ' ').slice(0, 140), icona: i && i.dataset.icona, segno: i && i.textContent.trim(),
    largo: r ? Math.round(r.width) : 0, dy: r && t && t.height < 30 ? Math.round(((r.top + r.height / 2) - (t.top + t.height / 2)) * 10) / 10 : null };
}).filter((x) => x.largo > 0));
async function foto(page, nome) {
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.screenshot({ path: `tests/.shots/g6-${nome}-${tema}.png` });
  }
}
async function apri(page) {
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4 &&await confirmText(page).catch(() => ''); i++) {
    console.log('CONFERMA', String(await confirmText(page)).replace(/\s+/g, ' ').slice(0, 160));
    await clickConfirm(page, 'ok').catch((e) => console.log('ok?', e.message.slice(0, 80)));
    await page.waitForTimeout(900);
  }
  const b = page.locator('.dash-activity').last();
  await b.locator('.dash-activity-head').click();
  for (const h of await b.locator('.dash-activity-seg-head').all()) await h.click().catch(() => {});
  await page.waitForTimeout(900);
}

test('righe varie', async ({ app }) => {
  test.setTimeout(150_000);
  const errori = [];
  const c = (id, name, a) => ({ id, name, arguments: JSON.stringify(a) });
  await modelloFinto(app, [
    { toolCalls: [
      c('a1', 'SALVA_LEZIONE', { testo: 'preferisce il tè <b>verde</b> 🍵', lezione: 'preferisce il tè' }),
      c('a2', 'BLUETOOTH', { azione: 'elenco' }), c('a3', 'OSSERVA_SCHEDA', { scheda: 'boh' }),
      c('a4', 'CERCA_CHAT', { cerca: 'gatti' }), c('a5', 'LEGGI_MEMORIA', {}),
      c('a6', 'TIENI_APERTA', { sito: 'example.com' }), c('a7', 'NON_TENERE_APERTA', { sito: 'example.com' }),
      c('a8', 'ANNULLA_CAMBIO', {}), c('a9', 'BARRA_SITI', { azione: 'aggiungi', url: 'https://example.com', nome: 'Esempio' }),
    ] },
    { text: 'Prima parte.' },
    { toolCalls: [c('b1', 'TIMER', { secondi: 300, etichetta: 'Pasta' }), c('b2', 'IMPOSTA_PREFERENZA', { campo: 'theme', valore: 'dark' }), c('b3', 'NAVIGA', { url: 'https://example.com' })] },
    { text: 'Seconda parte.' },
  ]);
  const page = await home(app);
  page.on('pageerror', (e) => errori.push(e.message));
  const t0 = Date.now();
  await chiedi(page, 'primo giro');
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('Prima parte.', { timeout: 20_000 });
  console.log('TEMPO', Date.now() - t0);
  await apri(page);
  await foto(page, 'uno');
  console.log('UNO', JSON.stringify(await leggi(page), null, 1));
  await chiedi(page, 'secondo giro');
  await page.waitForTimeout(4000);
  await apri(page).catch((e) => console.log('apri', e.message.slice(0, 100)));
  await foto(page, 'due');
  console.log('DUE', JSON.stringify(await leggi(page), null, 1));
  await page.reload();
  await page.waitForTimeout(2500);
  await apri(page).catch((e) => console.log('apri', e.message.slice(0, 100)));
  await foto(page, 'riaperta');
  const rilette = await leggi(page);
  console.log('RIAPERTA', JSON.stringify(rilette, null, 1));
  console.log('ERRORI', JSON.stringify(errori));
  for (const r of rilette) expect(r.segno).toBe('');
  await ripristina(app);
});

test('dimensioni con la virgola in pagina, home e pannello; popup e messaggi della console ripetuti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const corpo = Buffer.alloc(1_600_000, 120);
  const srv = createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': corpo.length, 'Content-Disposition': 'attachment; filename="r.pdf"' }); r.end(corpo); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const p = await testServer.openReady(openTab, `<body><a id="dl" href="http://127.0.0.1:${srv.address().port}/r.pdf">x</a></body>`);
  await p.locator('#dl').click();
  await p.waitForTimeout(3000);
  const d = await openTab('filo://downloads/downloads.html');
  await d.waitForTimeout(1500);
  const testo = await d.locator('body').innerText();
  console.log('PAGINA', testo.replace(/\s+/g, ' ').slice(0, 400));
  await d.screenshot({ path: 'tests/.shots/g6-downloads.png' });
  expect(testo).toMatch(/1,5 MB/);
  srv.close();
});
