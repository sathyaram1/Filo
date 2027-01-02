# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: _audit-4307.spec.mjs >> G1 come si vede
- Location: tests/_audit-4307.spec.mjs:391:1

# Error details

```
TimeoutError: locator.click: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('a[href="/corre.bin"]')
    - locator resolved to <a href="/corre.bin">corre.bin</a>
  - attempting click action
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - performing click action
    - click action done
    - waiting for scheduled navigations to finish

```

# Page snapshot

```yaml
- banner [ref=e2]:
  - generic [ref=e3]:
    - button "Barra laterale" [ref=e4] [cursor=pointer]
    - tablist [ref=e5]:
      - generic [ref=e6]:
        - generic [ref=e8]: Home
        - img [ref=e10] [cursor=pointer]
      - generic [ref=e13]:
        - img [ref=e15]
        - generic [ref=e19]: 127.0.0.1:34633
        - img [ref=e21] [cursor=pointer]
      - generic [ref=e24]:
        - img [ref=e26]
        - generic [ref=e30]: 127.0.0.1:34633
        - img [ref=e32] [cursor=pointer]
      - generic [ref=e35]:
        - img [ref=e37]
        - generic [ref=e41]: 127.0.0.1:34633
        - img [ref=e43] [cursor=pointer]
      - generic [ref=e46]:
        - img [ref=e48]
        - generic [ref=e52]: 127.0.0.1:34633
        - img [ref=e54] [cursor=pointer]
      - generic [ref=e57]:
        - img [ref=e59]
        - generic [ref=e63]: 127.0.0.1:34633
        - img [ref=e65] [cursor=pointer]
      - generic [ref=e68]:
        - generic [ref=e70]: 127.0.0.1:34633
        - img [ref=e72] [cursor=pointer]
      - generic [ref=e75]:
        - generic [ref=e77]: 127.0.0.1:34633
        - img [ref=e79] [cursor=pointer]
    - button "Nuova scheda" [ref=e82]:
      - img [ref=e83]
    - generic [ref=e85]:
      - 'textbox "Scrivi un sito, una ricerca o una domanda: Invio apre una scheda nuova"':
        - /placeholder: " "
    - generic [ref=e86]:
      - button "Minimizza" [ref=e87]:
        - img [ref=e88]
      - button "Massimizza" [ref=e89]:
        - img [ref=e90]
      - button "Chiudi" [ref=e92]:
        - img [ref=e93]
```

# Test source

```ts
  1   | import { existsSync, readdirSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } from 'node:fs';
  2   | import { execSync } from 'node:child_process';
  3   | import { join } from 'node:path';
  4   | import { test as base, expect, chiudiApp } from './fixtures/electron.mjs';
  5   | import { electron } from './helpers/electronAlTurno.mjs';
  6   | import { lancio } from './helpers/appCondivisa.mjs';
  7   | import { primaFinestra } from './helpers/primaFinestra.mjs';
  8   | import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
  9   | import { MB, corpoACaso, impronta, serverCheCade } from './helpers/serverCheCade.mjs';
  10  | import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';
  11  | import { stratoConMenu } from './helpers/menuContestuale.mjs';
  12  | 
  13  | const dormi = (ms) => new Promise((r) => setTimeout(r, ms));
  14  | const dico = (...a) => console.log('>>', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  15  | const test = base.extend({
  16  |   filo: async ({}, use) => {
  17  |     const userData = cartellaTemporanea('filo-audit-');
  18  |     const s = { app: null, shell: null, dir: join(userData, 'downloads'), userData };
  19  |     s.file = () => (existsSync(s.dir) ? readdirSync(s.dir) : []);
  20  |     s.apri = async () => {
  21  |       s.app = await electron.launch(lancio(userData));
  22  |       s.shell = await primaFinestra(s.app);
  23  |       await s.shell.waitForFunction(() => !!window.filoShell?.downloads);
  24  |     };
  25  |     s.chiudi = async () => { const a = s.app; s.app = null; if (a) await chiudiApp(a); };
  26  |     s.ammazza = async () => { const a = s.app; s.app = null; const f = new Promise((r) => a.process().once('exit', r)); a.process().kill('SIGKILL'); await f; };
  27  |     s.elenco = async () => ((await s.shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
  28  |     s.voce = async (n) => (await s.elenco()).find((r) => r.url.includes(`/${n}`) || r.filename === n) || {};
  29  |     s.fai = (cosa, id, ...x) => s.shell.evaluate(([c, i, y]) => window.filoShell.downloads[c](i, ...y), [cosa, id, x]);
  30  |     s.pagina = async (srv) => {
  31  |       await s.shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
  32  |       let page = null;
  33  |       await expect.poll(() => Boolean(page = s.app.windows().filter((w) => w.url() === `${srv.base}/`).pop())).toBe(true);
  34  |       return page;
  35  |     };
> 36  |     s.clicca = async (srv, n) => { await (await s.pagina(srv)).locator(`a[href="/${n}"]`).click(); };
      |                                                                                           ^ TimeoutError: locator.click: Timeout 30000ms exceeded.
  37  |     s.oltre = (n, b) => expect.poll(async () => (await s.voce(n)).receivedBytes || 0, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(b);
  38  |     s.diventa = (n, st, timeout = 40_000) => expect.poll(async () => (await s.voce(n)).state, { timeout, intervals: [150] }).toBe(st);
  39  |     s.riga = async (n) => {
  40  |       const r = await s.voce(n);
  41  |       const frase = await s.app.evaluate((_e, x) => { const A = globalThis.SN_SCARICAMENTI_AVANZAMENTO; return A ? A.frase(x) : 'no modulo'; }, r).catch((e) => e.message);
  42  |       const { state, filename, causa, attesa, daCapo, receivedBytes, totalBytes, exe, rimedio, error } = r;
  43  |       return { state, filename: filename && filename.slice(0, 60), causa, attesa, daCapo, receivedBytes, totalBytes, exe, rimedio, error, frase };
  44  |     };
  45  |     s.segui = async (n, ms) => { let u = ''; const t = Date.now(); while (Date.now() - t < ms) { const r = await s.riga(n); const k = `${r.state}|${r.causa || ''}|${r.frase}|${r.filename}`; if (k !== u) { dico(`  ${n} +${Date.now() - t}ms`, k, r.receivedBytes); u = k; } if (r.state === 'completed') break; await dormi(250); } };
  46  |     await s.apri();
  47  |     await use(s);
  48  |     await s.chiudi();
  49  |     togliCartella(userData);
  50  |   },
  51  | });
  52  | const altrove = (url) => (_q, res) => { res.writeHead(302, { Location: url }); res.end(); return true; };
  53  | const codice = (c, h = {}) => (_q, res) => { res.writeHead(c, h); res.end(); return true; };
  54  | const MZ = (mb = 5) => Buffer.concat([Buffer.from('MZ'), corpoACaso(mb)]);
  55  | const L = 24 * 1024;
  56  | test.describe.configure({ timeout: 240_000 });
  57  | 
  58  | test('E1a documento dal link che alla ripresa arriva come programma da un altro sito', async ({ filo }) => {
  59  |   const corpo = MZ();
  60  |   const altro = await serverCheCade({ 'setup.exe': { corpo, riprese: true, etag: '"a"', pezzo: L } }, { host: '127.0.0.2' });
  61  |   const file = { 'relazione.pdf': { corpo, riprese: true, etag: '"a"', pezzo: L }, 'bis.pdf': { corpo, riprese: true, etag: '"a"', pezzo: L } };
  62  |   const srv = await serverCheCade(file);
  63  |   try {
  64  |     for (const n of ['relazione.pdf', 'bis.pdf']) await filo.clicca(srv, n);
  65  |     for (const n of ['relazione.pdf', 'bis.pdf']) await filo.oltre(n, MB);
  66  |     file['relazione.pdf'].rispondi = altrove(`${altro.base}/setup.exe`);
  67  |     // stesso sito, ma ora si chiama .exe e cambia versione
  68  |     Object.assign(file['bis.pdf'], { etag: '"b"', altre: { 'Content-Disposition': 'attachment; filename="bis.exe"' } });
  69  |     srv.singhiozza();
  70  |     await Promise.all([filo.segui('relazione.pdf', 20_000), filo.segui('bis.pdf', 20_000)]);
  71  |     for (const n of ['relazione.pdf', 'bis.pdf']) { const r = await filo.voce(n); dico(n, await filo.riga(n), await filo.fai('openFile', r.id)); }
  72  |     dico(filo.file());
  73  |   } finally { await srv.close(); await altro.close(); }
  74  | });
  75  | 
  76  | test('E1b video dal tasto destro che alla ripresa arriva come programma', async ({ filo }) => {
  77  |   const corpo = MZ();
  78  |   const v = { corpo, riprese: true, etag: '"v"', pezzo: L, altre: { 'Content-Type': 'video/mp4', 'Content-Disposition': 'inline' } };
  79  |   const altro = await serverCheCade({ 'x.exe': { ...v, altre: { 'Content-Type': 'application/x-msdownload', 'Content-Disposition': 'attachment; filename="setup.exe"' } } }, { host: '127.0.0.2' });
  80  |   const file = { 'clip.mp4': v };
  81  |   const srv = await serverCheCade(file, { pagina: '<video id="v" src="/clip.mp4" preload="none" width="320" height="180" style="background:#888"></video>' });
  82  |   try {
  83  |     const page = await filo.pagina(srv);
  84  |     await page.locator('#v').click({ button: 'right' });
  85  |     await (await stratoConMenu(page)).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
  86  |     await filo.oltre('clip.mp4', MB);
  87  |     file['clip.mp4'].rispondi = altrove(`${altro.base}/x.exe`);
  88  |     srv.singhiozza();
  89  |     await filo.segui('clip.mp4', 20_000);
  90  |     const r = await filo.voce('clip.mp4');
  91  |     dico(await filo.riga('clip.mp4'), filo.file(), await filo.fai('openFile', r.id));
  92  |   } finally { await srv.close(); await altro.close(); }
  93  | });
  94  | 
  95  | test('E1c programma accettato: pausa e ripresa da un altro sito; ammazzato e riaperto da un altro sito; poi no', async ({ filo }) => {
  96  |   const corpo = MZ();
  97  |   const v = { corpo, riprese: true, etag: '"v"', pezzo: L };
  98  |   const altro = await serverCheCade({ 'uno.exe': { ...v }, 'due.exe': { ...v } }, { host: '127.0.0.2' });
  99  |   const file = { 'uno.exe': { ...v }, 'due.exe': { ...v } };
  100 |   const srv = await serverCheCade(file);
  101 |   try {
  102 |     for (const n of ['uno.exe', 'due.exe']) {
  103 |       await filo.clicca(srv, n);
  104 |       await filo.diventa(n, 'pending');
  105 |       dico(n, await filo.fai('confirm', (await filo.voce(n)).id, true));
  106 |       await filo.oltre(n, MB);
  107 |     }
  108 |     await filo.fai('pause', (await filo.voce('uno.exe')).id);
  109 |     await filo.diventa('uno.exe', 'paused');
  110 |     await dormi(1500);
  111 |     for (const n of ['uno.exe', 'due.exe']) file[n].rispondi = altrove(`${altro.base}/${n}`);
  112 |     dico('resume', await filo.fai('resume', (await filo.voce('uno.exe')).id));
  113 |     await filo.segui('uno.exe', 6000);
  114 |     dico('uno', await filo.riga('uno.exe'));
  115 |     await filo.oltre('due.exe', 2 * MB);
  116 |     await filo.ammazza();
  117 |     await filo.apri();
  118 |     await filo.segui('due.exe', 6000);
  119 |     dico('uno', await filo.riga('uno.exe'));
  120 |     dico('due', await filo.riga('due.exe'), filo.file(), altro.richieste.map((r) => [r.nome, r.range, r.mandati]));
  121 |     dico('no', await filo.fai('confirm', (await filo.voce('due.exe')).id, false));
  122 |     await dormi(1500);
  123 |     dico('due', await filo.riga('due.exe'), filo.file());
  124 |     dico('si', await filo.fai('confirm', (await filo.voce('uno.exe')).id, true));
  125 |     await filo.segui('uno.exe', 20_000);
  126 |     dico(filo.file());
  127 |   } finally { await srv.close(); await altro.close(); }
  128 | });
  129 | 
  130 | test('E2 file sparito, 410, 503 con Retry-After, 401, 403, 500', async ({ filo }) => {
  131 |   const nomi = ['a404.bin', 'a410.bin', 'a503.bin', 'a401.bin', 'a403.bin', 'a500.bin', 'a429.bin'];
  132 |   const file = Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(4), riprese: true, etag: `"${n}"`, pezzo: 12 * 1024 }]));
  133 |   const srv = await serverCheCade(file);
  134 |   try {
  135 |     for (const n of nomi) await filo.clicca(srv, n);
  136 |     for (const n of nomi) await filo.oltre(n, MB / 4);
```