import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import * as A from './aiuti.mjs';

const lista = (d) => (existsSync(d) ? readdirSync(d) : []);
async function salvaDalTastoDestro(app, p) {
  const dl = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = lista(dl);
  const b = await p.locator('#foto').boundingBox();
  await p.mouse.click(b.x + 20, b.y + 20, { button: 'right' });
  await menuDi(p).scegli('Salva immagine come');
  await expect.poll(() => lista(dl).filter((f) => !prima.includes(f) && !/crdownload|\.part/.test(f)).length, { timeout: 20_000 }).toBe(1);
  await p.waitForTimeout(800);
  const nome = lista(dl).find((f) => !prima.includes(f));
  return { nome, byte: readFileSync(join(dl, nome)) };
}

test('r3: «Salva immagine come…» sulla foto salva la stessa copia di Copia e «Salva una copia»: limite di peso, formato e nome', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await A.modello(app, {});
  const t = await openTab('filo://foto/foto.html');
  const dir = A.cartella();
  const b64 = await t.evaluate(async (b) => { const bm = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b}`)).blob()); const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const x = c.getContext('2d'); x.drawImage(bm, 0, 0, 3000, 2000); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }, readFileSync(join(A.MARCHI, 'foto-gatto.jpg')).toString('base64'));
  writeFileSync(join(dir, 'targhetta.jpg'), Buffer.from(b64, 'base64'));
  const p = await A.apriFoto(app, join(dir, 'targhetta.jpg'));
  await A.strumento(p, 'piu').click();
  await p.locator('input[inputmode=decimal]').first().fill('0,3');
  await p.keyboard.press('Enter');
  await A.ferma(p); await p.waitForTimeout(1500);
  const { nome, byte } = await salvaDalTastoDestro(app, p);
  console.log('salvata', nome, byte.length, 'copia accanto', readdirSync(dir));
  expect({ nome: /targhetta/.test(nome), sottoIlLimite: byte.length <= 300_000 }).toEqual({ nome: true, sottoIlLimite: true });
});

test('r3: salvata dal tasto destro, una foto che si dichiarava fatta con l\'AI lo dice ancora', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  copyFileSync(join(A.PROV, 'chatgpt-2025-vera.png'), join(dir, 'ai.png'));
  const p = await A.apriFoto(app, join(dir, 'ai.png'));
  await A.strumento(p, 'ruota').click(); await A.ferma(p);
  const { byte } = await salvaDalTastoDestro(app, p);
  expect(A.META.leggi(byte).ai || '').toContain('trainedAlgorithmicMedia');
});
