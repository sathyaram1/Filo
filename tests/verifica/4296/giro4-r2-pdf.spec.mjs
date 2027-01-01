// Giro 4 di #4296: un modulo PDF compilato e il punto in cui si legge un PDF; la chat dell'Editor.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { EDITOR, apriAiuto } from '../../helpers/strumentiEditor.mjs';
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const dice = (...x) => console.log('ESITO |', ...x);
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

// Sei pagine, con un campo da compilare in cima alla prima.
function pdf() {
  const o = [];
  const n = 6;
  const pagine = Array.from({ length: n }, (_, i) => 10 + i * 2);
  o[1] = '<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[5 0 R]/DR<</Font<</Helv 3 0 R>>>>/DA(/Helv 12 Tf 0 g)/NeedAppearances true>>>>';
  o[2] = `<</Type/Pages/Count ${n}/Kids[${pagine.map((p) => `${p} 0 R`).join(' ')}]>>`;
  o[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>';
  o[5] = `<</Type/Annot/Subtype/Widget/FT/Tx/T(nome)/Rect[50 600 550 750]/P ${pagine[0]} 0 R/F 4/DA(/Helv 24 Tf 0 g)/MK<</BC[0 0 0]>>>>`;
  pagine.forEach((p, i) => {
    o[p] = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</Helv 3 0 R>>>>/Contents ${p + 1} 0 R${i ? '' : '/Annots[5 0 R]'}>>`;
    const s = `BT /Helv 60 Tf 100 300 Td (Pagina ${i + 1}) Tj ET`;
    o[p + 1] = `<</Length ${s.length}>>stream\n${s}\nendstream`;
  });
  let out = '%PDF-1.7\n';
  const pos = {};
  o.forEach((c, i) => { pos[i] = out.length; out += `${i} 0 obj\n${c}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${o.length}\n`;
  for (let i = 0; i < o.length; i++) out += o[i] ? `${String(pos[i]).padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n';
  return Buffer.from(`${out}trailer<</Size ${o.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
const scatta = async (app, url, nome) => {
  const b = await app.evaluate(async ({ BrowserWindow }, u) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const s = t.tabs.find((x) => x.url.startsWith(u));
    return (await s.view.webContents.capturePage()).toPNG().toString('base64');
  }, url);
  writeFileSync(join(SHOTS, nome), Buffer.from(b, 'base64'));
};
const manda = (app, url, eventi) => app.evaluate(async ({ BrowserWindow }, [u, ev]) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = t.tabs.find((x) => x.url.startsWith(u)).view.webContents;
  wc.focus();
  for (const e of ev) { wc.sendInputEvent(e); await new Promise((r) => setTimeout(r, 30)); }
}, [url, eventi]);

test('r2 pdf', async () => {
  test.setTimeout(120_000);
  const corpo = pdf();
  const sito = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/pdf', 'content-length': corpo.length }); r.end(corpo); });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/modulo.pdf`;
  const dati = cartellaTemporanea('filo-pdf-');
  const lancia = (x = []) => electron.launch({ args: [...argomentiScala, '.', ...x], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' } });
  let app = await lancia();
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    await shell.waitForTimeout(5000);
    await scatta(app, url, 'g4-pdf-1.png');
    dice('pdf aperto', await impedimento(app));
    const { w, h } = await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs).getContentBounds(); return { w: b.width, h: b.height }; });
    const x = Math.round(w * 0.5); const y = 190;
    await manda(app, url, [{ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 }, ...[...'Maria Rossi'].map((c) => ({ type: 'char', keyCode: c }))]);
    await shell.waitForTimeout(1500);
    await scatta(app, url, 'g4-pdf-2.png');
    dice('pdf compilato', await impedimento(app), h);
    await manda(app, url, Array.from({ length: 10 }, () => ({ type: 'mouseWheel', x, y: 400, deltaX: 0, deltaY: -300, canScroll: true })));
    await shell.waitForTimeout(1500);
    await scatta(app, url, 'g4-pdf-3.png');
    dice('pdf scorso', await impedimento(app));
    await app.evaluate(async (_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
    await chiudiApp(app);
    app = await lancia(['--updated']);
    const s2 = await primaFinestra(app);
    await s2.waitForTimeout(6000);
    await scatta(app, url, 'g4-pdf-4.png');
  } finally { await chiudiApp(app); sito.closeAllConnections(); sito.close(); }
});

test('r2 chat dell\'Editor', async ({ app, openTab }) => {
  const e = await openTab(EDITOR);
  await e.waitForSelector('#doc');
  await apriAiuto(app, e);
  dice('aiuto editor vuoto', await impedimento(app));
  await e.locator('.sn-sidebar-input textarea').click();
  await e.keyboard.type('una domanda lasciata qui');
  await e.waitForTimeout(600);
  dice('aiuto editor con testo', await impedimento(app));
  expect(1).toBe(1);
});
