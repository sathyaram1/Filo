// Esplorazione del giro 6: stampa ciò che si vede, non asserisce quasi nulla.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const leggi = (p) => readFileSync(p, 'utf8');
const viste = new Set();
mkdirSync('tests/.shots/g6', { recursive: true });
const scatta = (page, n) => page.screenshot({ path: `tests/.shots/g6/${n}.png` }).catch((e) => console.log('shot', e.message));
async function apri(app, file) {
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), `la scheda di ${file} non è nata`);
  viste.add(page);
  await page.waitForFunction(() => window.__filoCodice && (window.__filoCodice.vista() || document.body.innerText.length > 20), null, { timeout: 15000 }).catch(() => console.log('!! nessuna vista', file));
  await page.waitForTimeout(700);
  return page;
}
const corpo = (page) => page.evaluate(() => document.getElementById('principale').innerText.slice(0, 900));
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

const casi = {
  'vuoto.txt': '', 'spazi.txt': '   \n\n   ', 'vuoto.json': '', 'vuoto.csv': '', 'vuoto.md': '', 'vuoto.log': '',
  'html.md': '# T <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1)) [y](data:text/html,ciao) **a<b**\n\n| a | b |\n|---|---|\n| 1 | <b>2</b> |\n\n> cita\n\n```js\nconst a = "<x>";\n```\n\n1. uno\n   - sotto\n2. due\n\nCiao 😀 `codice` ~~via~~\n\n---\n',
  'html.csv': 'a,b\n<img src=x onerror=alert(1)>,"due\nrighe"\n😀,"vir,gola ""q"""\n',
  'html.json': '{"<b>k</b>":"<img src=x onerror=alert(1)>","arr":[1,null,true,{"x":[]}],"vuoto":{},"lungo":"' + 'a'.repeat(3000) + '","u":"\\u00e8\\n"}',
  'lista.json': '[{"id":1,"nome":"A"},{"id":2,"nome":"B"}]',
  'rotto.json': '{\n  "a": 1\n  "b": 2\n}\n',
  'righe.ndjson': '{"a":1}\n{"a":2}\n',
  'lunga.txt': 'x'.repeat(300000),
  'impostazioni.yaml': 'db:\n  user: anna\n  password: Tramonto!42x\nport: 3000\n',
  '.env': 'API_KEY=sk-abcdef0123456789abcdef\nPORT=1\n',
  'wifi.conf': 'network={\n  ssid="casa"\n  psk="Gatto!Rosso99"\n}\n',
  'modulo.php': "<?php\n$password = $_POST['password'];\nif ($password == '') die();\n?>\n<input type=\"password\" name=\"pw\">\n",
};

test('casi strani', async ({ app }) => {
  test.setTimeout(400_000);
  const dir = cartellaTemporanea('filo-g6-');
  for (const [n, t] of Object.entries(casi)) {
    writeFileSync(join(dir, n), t);
    const page = await apri(app, join(dir, n));
    console.log(`\n=== ${n} forma=${await page.evaluate(() => window.__filoCodice?.mostrata?.() || 'testo')} colonna=${await page.evaluate(() => [...document.querySelectorAll('#colonna [data-elemento]')].map((x) => x.dataset.elemento).join(','))}\n${(await corpo(page)).slice(0, 700)}`);
    await scatta(page, `caso-${n}`);
  }
  for (const [n, b] of Object.entries({
    'utf16.txt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Città è\r\nqui\r\n', 'utf16le')]),
    'ansi.csv': Buffer.from('nome;citt\xe0\r\nNicol\xf2;Forl\xec\r\n', 'latin1'),
    'binario.dat': Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7) % 256)),
  })) {
    writeFileSync(join(dir, n), b);
    const page = await apri(app, join(dir, n));
    console.log(`\n=== ${n}\n${(await corpo(page)).slice(0, 500)}`);
    await scatta(page, `caso-${n}`);
  }
});

test('markdown vero', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  writeFileSync(join(dir, 'altro file.md'), '# Alto\n\n' + 'riga\n\n'.repeat(80) + '## Arrivo\n\nqui\n');
  writeFileSync(join(dir, 'foto.png'), readFileSync('assets/icons/icon-32.png'));
  const md = join(dir, 'guida.md');
  writeFileSync(md, '# Guida\n\n[Wiki](https://it.wikipedia.org/wiki/Foo_(bar)) e [spazi](<altro file.md>) e [titolo](<altro file.md#arrivo>) e [guida][nota] e <https://filo.example>\n\n![logo](foto.png)\n\n![fuori](https://e.example/a.png)\n\nPassword: Tramonto!42x\n\nTesto finale.\n\n[nota]: https://nota.example/x\n');
  const page = await apri(app, md);
  console.log(await page.evaluate(() => document.querySelector('.lf-md').innerHTML));
  await scatta(page, 'md-guida');
  await page.locator('.lf-md p').last().click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(300);
  console.log('COPIA TUTTO:', JSON.stringify(await appunti(app)));
  await page.locator('.lf-md a', { hasText: 'titolo' }).click();
  const p2 = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), 'no').catch((e) => { console.log(e.message); return null; });
  if (p2) { viste.add(p2); await p2.waitForTimeout(1200); await scatta(p2, 'md-arrivo'); }
});

test('csv dai download e numeri', async ({ app }) => {
  test.setTimeout(200_000);
  const dir = cartellaTemporanea('filo-g6-');
  const f = join(dir, 'conti.csv');
  writeFileSync(f, 'voce;importo;cap\nA;1.234;00184\nB;950;20121\nC;2.500;10100\nD;3.100;00100\nE;(12,50);\n');
  const page = await apri(app, f);
  await scatta(page, 'csv');
  for (const c of [1, 2]) {
    await page.locator('.lf-t-col').nth(c).click({ button: 'right' });
    await page.waitForTimeout(500);
    for (const w of app.windows()) if (/menu/.test(w.url())) console.log('MENU', c, (await w.evaluate(() => document.body.innerText)).slice(0, 400));
    await page.keyboard.press('Escape');
  }
  await page.locator('.lf-t-col').nth(1).click();
  console.log('ORDINE', await page.locator('.lf-t-riga').allInnerTexts());
  // la strada dei download / Apri con
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/fileDelComputer.js'));
    console.log(Object.keys(A));
    globalThis.__chiavi = Object.keys(A);
  }, f);
  console.log(await app.evaluate(() => globalThis.__chiavi));
  console.log(leggi(f).length);
});
