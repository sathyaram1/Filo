import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import * as A from './aiuti.mjs';

const lista = (d) => (existsSync(d) ? readdirSync(d) : []);

test('r13: la posizione scritta solo nella descrizione della foto si vede, e il salvataggio dal tasto destro non la porta fuori', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  const b = readFileSync(join(A.MARCHI, 'foto-gatto.jpg'));
  const xmp = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="45,27.8520N" exif:GPSLongitude="9,11.4000E"/></rdf:RDF></x:xmpmeta>', 'latin1');
  const testa = Buffer.from([0xff, 0xe1, (xmp.length + 2) >> 8, (xmp.length + 2) & 255]);
  writeFileSync(join(dir, 'x.jpg'), Buffer.concat([b.subarray(0, 2), testa, xmp, b.subarray(2)]));
  const p = await A.apriFoto(app, join(dir, 'x.jpg'));
  const dl = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = lista(dl);
  const k = await p.locator('#foto').boundingBox();
  await p.mouse.click(k.x + 20, k.y + 20, { button: 'right' });
  await menuDi(p).scegli('Salva immagine come');
  await expect.poll(() => lista(dl).filter((f) => !prima.includes(f) && !/crdownload|\.part/.test(f)).length, { timeout: 20_000 }).toBe(1);
  await p.waitForTimeout(800);
  const salvata = readFileSync(join(dl, lista(dl).find((f) => !prima.includes(f)))).toString('latin1');
  await A.strumento(p, 'piu').click(); await p.waitForTimeout(600);
  const siVede = await p.getByText('Lascia la posizione').isVisible();
  expect({ siVede, esce: salvata.includes('GPSLatitude') }).toEqual({ siVede: true, esce: false });
});
