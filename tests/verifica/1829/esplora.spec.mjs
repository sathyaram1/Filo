// Esplorazione della verifica #1829 giro 1: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, writeFileSync, rmSync, readdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { cartellaInCasa, cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmText, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const FILE = join(process.cwd(), 'tests', 'verifica', '1829', 'file');
const SHOTS = join(process.cwd(), 'tests', '.shots');

function pdfConTesto(righe) {
  const corpo = righe.map((r, i) => `${i ? '0 -24 Td\n' : ''}(${r}) Tj`).join('\n');
  const stream = `BT\n/F1 14 Tf\n40 700 Td\n${corpo}\nET\n`;
  const oggetti = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let out = '%PDF-1.4\n';
  const pos = [];
  oggetti.forEach((o, i) => { pos.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n` + pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function modelloDeiNomi(app, { ritardoMs = 0 } = {}) {
  await app.evaluate(async (_e, ritardoMs) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiVisti = [];
    let k = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      if (ritardoMs) await new Promise((r) => setTimeout(r, ritardoMs));
      const u = messages.find((m) => m.role === 'user');
      const img = Array.isArray(u.content) && u.content.some((p) => p.type === 'image_url');
      k += 1;
      globalThis.__nomiVisti.push(img ? 'immagine' : 'testo');
      return { text: `«Contenuto letto ${k}»`, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, ritardoMs);
}

test('E1 chat su cartella mista', async ({ app }) => {
  test.setTimeout(150_000);
  await livelloAutonomia(app, 'conservativo');
  const dir = cartellaInCasa('filo-1829-mista-');
  for (const f of readdirSync(FILE)) copyFileSync(join(FILE, f), join(dir, f));
  writeFileSync(join(dir, 'IMG_1234.HEIC'), Buffer.from('finto heic'));
  writeFileSync(join(dir, 'CamScanner 03-01-2026 10.12.pdf'), pdfConTesto(['Bolletta', 'Marzo']));
  writeFileSync(join(dir, 'Adobe Scan 1 mar 2026.pdf'), pdfConTesto(['Contratto', 'Affitto']));
  writeFileSync(join(dir, 'scan_00231.pdf'), pdfConTesto(['Ricevuta', 'Farmacia']));
  writeFileSync(join(dir, 'Contratto affitto 2026.pdf'), pdfConTesto(['Ho', 'nome']));
  writeFileSync(join(dir, 'Nuovo documento di testo.txt'), 'Lista della spesa\nlatte uova');
  writeFileSync(join(dir, 'setup.ini'), '[a]');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
      { text: 'Fatto.' },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, 'rinomina i file in quella cartella');
    await expect.poll(() => confirmText(page), { timeout: 90000 }).toContain('→');
    console.log('E1 tempo', Date.now() - t0);
    console.log('E1 TESTO\n' + await confirmText(page));
    console.log('E1 visti', await app.evaluate(() => globalThis.__nomiVisti));
    await page.screenshot({ path: join(SHOTS, '1829-e1.png') });
  } finally { await ripristina(app); rmSync(dir, { recursive: true, force: true }); }
});

test('E4 tasto destro su HEIC mp4 tif', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-1829-td-');
  copyFileSync(join(FILE, 'VID_20260301_101233.mp4'), join(dir, 'VID_20260301_101233.mp4'));
  copyFileSync(join(FILE, 'scan0001.tif'), join(dir, 'scan0001.tif'));
  writeFileSync(join(dir, 'IMG_1234.HEIC'), Buffer.from('finto heic'));
  try {
    await modelloDeiNomi(app);
    for (const nome of ['VID_20260301_101233.mp4', 'IMG_1234.HEIC', 'scan0001.tif']) {
      await modelloFinto(app, [
        { toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: join(dir, nome), etichetta: nome }) }] },
        { text: 'Eccolo.' },
      ]);
      const page = await home(app);
      await chiedi(page, 'trova ' + nome);
      const chip = page.locator('.dash-file-btn').last();
      await expect(chip.locator('.dash-file-btn-nome')).toHaveText(nome, { timeout: 15000 });
      await chip.click({ button: 'right' });
      const voce = menuDi(page).voce('Dai un nome sensato');
      console.log('E4', nome, 'voce', await voce.count());
      if (await voce.count()) {
        await menuDi(page).scegli('Dai un nome sensato');
        await page.waitForTimeout(6000);
        console.log('E4', nome, 'riquadro:', await page.locator('.sn-rinomina').innerText().catch(() => '-'), 'campo:', await page.locator('.sn-rinomina-campo').inputValue().catch(() => '-'));
        await page.screenshot({ path: join(SHOTS, `1829-e4-${nome}.png`) });
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    }
  } finally { await ripristina(app); rmSync(dir, { recursive: true, force: true }); }
});
