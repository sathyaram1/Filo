// Giro 4 di #4296, r1 e r3: un modulo PDF compilato si perde aggiornando, e il PDF torna alla prima pagina.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

// Sei pagine; in cima alla prima un campo da compilare, che riempie quasi mezza pagina.
function pdf() {
  const o = [];
  const pagine = [10, 12, 14, 16, 18, 20];
  o[1] = '<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[5 0 R]/DR<</Font<</Helv 3 0 R>>>>/DA(/Helv 12 Tf 0 g)/NeedAppearances true>>>>';
  o[2] = `<</Type/Pages/Count ${pagine.length}/Kids[${pagine.map((p) => `${p} 0 R`).join(' ')}]>>`;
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
// Il lettore di PDF non si legge dalla pagina: si confronta ciò che si vede, lontano dalle barre.
const vista = (app, url) => app.evaluate(async ({ BrowserWindow }, u) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const im = await t.tabs.find((x) => x.url === u).view.webContents.capturePage();
  const { width, height } = im.getSize();
  return im.crop({ x: Math.round(width * 0.4), y: Math.round(height * 0.15), width: Math.round(width * 0.4), height: Math.round(height * 0.75) }).toBitmap().toString('base64');
}, url);

async function conPdf(gesto, guarda) {
  const corpo = pdf();
  const sito = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/pdf', 'content-length': corpo.length }); r.end(corpo); });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/modulo.pdf`;
  const dati = cartellaTemporanea('filo-pdf-');
  const lancia = (x = []) => electron.launch({ args: [...argomentiScala, '.', ...x], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' } });
  const s = { app: await lancia(), url };
  s.riapri = async () => {
    const ok = await s.app.evaluate((_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
    expect(ok).toBe(true);
    await chiudiApp(s.app);
    s.app = await lancia(['--updated']);
    await (await primaFinestra(s.app)).waitForTimeout(6000);
  };
  try {
    const shell = await primaFinestra(s.app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let p = null;
    await expect.poll(() => { p = s.app.windows().find((q) => q.url() === url); return !!p; }, { timeout: 15_000 }).toBe(true);
    await p.waitForTimeout(4000);
    s.vuota = await vista(s.app, url);
    await gesto(p);
    await p.waitForTimeout(1500);
    s.prima = await vista(s.app, url);
    expect(s.prima, 'la prova non ha toccato il PDF').not.toBe(s.vuota);
    await guarda(s);
  } finally { await chiudiApp(s.app); sito.closeAllConnections(); sito.close(); }
}

test('r1 un modulo PDF compilato ferma l\'aggiornamento', async () => {
  test.setTimeout(90_000);
  await conPdf(async (p) => { await p.mouse.click(783, 225); await p.keyboard.type('Maria Rossi'); },
    async ({ app }) => { expect(await impedimento(app), 'Filo si chiude e il modulo torna vuoto').not.toBe(null); });
});

test('r3 un PDF si riapre alla pagina in cui si era', async () => {
  test.setTimeout(90_000);
  await conPdf(async (p) => { await p.mouse.move(783, 400); for (let i = 0; i < 6; i++) await p.mouse.wheel(0, 500); await p.waitForTimeout(1000); await p.mouse.move(783, 20); },
    async (s) => {
      await s.riapri();
      expect(await vista(s.app, s.url) === s.vuota, 'è tornato alla prima pagina').toBe(false);
    });
});
