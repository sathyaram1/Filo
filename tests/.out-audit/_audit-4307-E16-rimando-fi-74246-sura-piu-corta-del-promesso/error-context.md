# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: _audit-4307.spec.mjs >> E16 rimando firmato che scade; salva file dal tasto destro mentre aspetta; misura piu corta del promesso
- Location: tests/_audit-4307.spec.mjs:275:1

# Error details

```
TimeoutError: locator.click: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('a[href="/link.bin"]')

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
        - generic [ref=e19]: 127.0.0.1:41929
        - img [ref=e21] [cursor=pointer]
      - generic [ref=e24]:
        - img [ref=e26]
        - generic [ref=e30]: 127.0.0.1:41929
        - img [ref=e32] [cursor=pointer]
      - generic [ref=e35]:
        - generic [ref=e37]: 127.0.0.1:41929
        - img [ref=e39] [cursor=pointer]
      - generic [ref=e42]:
        - img [ref=e44]
        - generic [ref=e48]: 127.0.0.1:41929
        - img [ref=e50] [cursor=pointer]
    - button "Nuova scheda" [ref=e53]:
      - img [ref=e54]
    - 'textbox "Scrivi un sito, una ricerca o una domanda: Invio apre una scheda nuova" [ref=e57]':
      - /placeholder: " "
    - generic [ref=e58]:
      - button "Minimizza" [ref=e59]:
        - img [ref=e60]
      - button "Massimizza" [ref=e61]:
        - img [ref=e62]
      - button "Chiudi" [ref=e64]:
        - img [ref=e65]
```

# Test source

```ts
  195 |     await Promise.all(['canc.bin', 'omonimo.bin', 'resta.bin'].map((n) => filo.segui(n, 30_000)));
  196 |     dico(filo.file());
  197 |     for (const n of ['canc.bin', 'omonimo.bin', 'resta.bin']) { const r = await filo.voce(n); dico(n, r.filename, r.savePath, r.savePath && existsSync(r.savePath) && impronta(readFileSync(r.savePath)) === impronta(file[n].corpo)); }
  198 |     dico('omonimo intatto', readFileSync(join(filo.dir, 'omonimo.bin'), 'utf8').slice(0, 10));
  199 |   } finally { await srv.close(); }
  200 | });
  201 | 
  202 | test('E9 pausa, rete giù, riprendi; interruttore spento e riavvio; risveglio', async ({ filo }) => {
  203 |   const nomi = ['p.bin', 'q.bin'];
  204 |   const file = Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(6), riprese: true, etag: `"${n}"`, pezzo: 16 * 1024 }]));
  205 |   const srv = await serverCheCade(file);
  206 |   try {
  207 |     for (const n of nomi) await filo.clicca(srv, n);
  208 |     for (const n of nomi) await filo.oltre(n, MB);
  209 |     await filo.fai('pause', (await filo.voce('p.bin')).id);
  210 |     await filo.diventa('p.bin', 'paused');
  211 |     srv.cadi();
  212 |     await dormi(1500);
  213 |     dico('p in pausa con rete giu', await filo.riga('p.bin'));
  214 |     dico('riprendi', await filo.fai('resume', (await filo.voce('p.bin')).id));
  215 |     await filo.segui('p.bin', 8000);
  216 |     await filo.fai('pause', (await filo.voce('p.bin')).id);
  217 |     await dormi(500);
  218 |     dico('p pausa mentre aspetta', await filo.riga('p.bin'));
  219 |     srv.torna();
  220 |     await filo.segui('q.bin', 30_000);
  221 |     dico('p resta', await filo.riga('p.bin'));
  222 |     await ripresaSpenta(filo.app);
  223 |     await filo.fai('resume', (await filo.voce('p.bin')).id);
  224 |     await filo.oltre('p.bin', 2 * MB);
  225 |     srv.cadi();
  226 |     await filo.segui('p.bin', 6000);
  227 |     dico('spento', await filo.riga('p.bin'), filo.file());
  228 |     srv.torna();
  229 |     await filo.chiudi(); await filo.apri();
  230 |     await dormi(4000);
  231 |     dico('spento riaperto', await filo.riga('p.bin'), filo.file());
  232 |     const k = srv.richieste.length;
  233 |     dico(await filo.fai('riprova', (await filo.voce('p.bin')).id));
  234 |     await filo.segui('p.bin', 30_000);
  235 |     dico(srv.richieste.slice(k).map((r) => [r.nome, r.range]), filo.file());
  236 |   } finally { await srv.close(); }
  237 | });
  238 | 
  239 | test('E9b interruttore spento, chiuso a meta e riaperto', async ({ filo }) => {
  240 |   const srv = await serverCheCade({ 'q.bin': { corpo: corpoACaso(6), riprese: true, etag: '"q"', pezzo: 16 * 1024 } });
  241 |   try {
  242 |     await ripresaSpenta(filo.app);
  243 |     await dormi(1000);
  244 |     await filo.clicca(srv, 'q.bin');
  245 |     await filo.oltre('q.bin', 2 * MB);
  246 |     await filo.ammazza(); await filo.apri();
  247 |     await dormi(4000);
  248 |     dico('spento riaperto', await filo.riga('q.bin'), filo.file());
  249 |     dico(await filo.fai('riprova', (await filo.voce('q.bin')).id));
  250 |     await filo.segui('q.bin', 30_000);
  251 |     dico(srv.richieste.map((r) => [r.nome, r.range]), filo.file());
  252 |   } finally { await srv.close(); }
  253 | });
  254 | 
  255 | test('E13 disco pieno davvero a meta', async ({ filo }) => {
  256 |   mkdirSync(filo.dir, { recursive: true });
  257 |   execSync(`mount -t tmpfs -o size=4m tmpfs "${filo.dir}"`);
  258 |   const corpo = corpoACaso(6);
  259 |   const file = { 'g.bin': { corpo, riprese: true, etag: '"g"', pezzo: 24 * 1024 }, 'muto.bin': { corpo, pezzo: 24 * 1024, rispondi(_q, res) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' }); let i = 0; const t = setInterval(() => { if (res.destroyed) return clearInterval(t); if (i >= corpo.length) { clearInterval(t); res.end(); return; } res.write(corpo.subarray(i, i + 48 * 1024)); i += 48 * 1024; }, 20); return true; } } };
  260 |   const srv = await serverCheCade(file);
  261 |   const avvisi = () => filo.shell.evaluate(() => [...document.querySelectorAll('.shell-notif')].map((e) => e.textContent));
  262 |   try {
  263 |     await filo.clicca(srv, 'g.bin');
  264 |     await filo.segui('g.bin', 5000);
  265 |     dico(await avvisi(), filo.file());
  266 |     await filo.clicca(srv, 'muto.bin');
  267 |     await filo.segui('muto.bin', 15_000);
  268 |     dico(await avvisi(), filo.file());
  269 |     execSync(`mount -o remount,size=40m "${filo.dir}"`);
  270 |     await Promise.all(['g.bin', 'muto.bin'].map((n) => filo.segui(n, 60_000)));
  271 |     dico(filo.file(), filo.file().map((f) => impronta(readFileSync(join(filo.dir, f))) === impronta(corpo)));
  272 |   } finally { await srv.close(); await filo.chiudi(); execSync(`umount -l "${filo.dir}"`); }
  273 | });
  274 | 
  275 | test('E16 rimando firmato che scade; salva file dal tasto destro mentre aspetta; misura piu corta del promesso', async ({ filo }) => {
  276 |   const corpo = corpoACaso(4);
  277 |   let chiave = 'a';
  278 |   const file = {
  279 |     'firmato.bin': { corpo, rispondi: (q, r) => altrove(`/vero.bin?k=${chiave}`)(q, r) },
  280 |     'vero.bin': { corpo, riprese: true, etag: '"v"', pezzo: 16 * 1024, rispondi: (q, r) => (q.url.endsWith(`k=${chiave}`) ? false : codice(403)(q, r)) },
  281 |     'link.bin': { corpo, riprese: true, etag: '"l"', pezzo: 16 * 1024 },
  282 |     'corto.bin': { corpo, rispondi: (q, r) => { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': corpo.length, ETag: '"c"', 'Accept-Ranges': 'bytes' }); r.write(corpo.subarray(0, MB)); setTimeout(() => r.destroy(), 1500); delete file['corto.bin'].rispondi; Object.assign(file['corto.bin'], { riprese: true, etag: '"c"' }); return true; } },
  283 |   };
  284 |   const srv = await serverCheCade(file);
  285 |   try {
  286 |     for (const n of ['firmato.bin', 'link.bin', 'corto.bin']) await filo.clicca(srv, n);
  287 |     await dormi(1500);
  288 |     dico((await filo.elenco()).map((r) => [r.filename, r.url, r.state]));
  289 |     chiave = 'b';
  290 |     const page = await filo.pagina(srv);
  291 |     srv.cadi();
  292 |     await filo.diventa('link.bin', 'waiting');
  293 |     // Secondo clic sullo stesso rimando e su link.bin mentre aspettano: una riga sola?
  294 |     await page.locator('a[href="/firmato.bin"]').click();
> 295 |     await page.locator('a[href="/link.bin"]').click();
      |                                               ^ TimeoutError: locator.click: Timeout 30000ms exceeded.
  296 |     await dormi(1500);
  297 |     dico('dopo il secondo clic, giu', (await filo.elenco()).map((r) => [r.filename, r.url, r.state]));
  298 |     srv.torna();
  299 |     await dormi(300);
  300 |     const p2 = await filo.pagina(srv);
  301 |     await p2.locator('a[href="/firmato.bin"]').click();
  302 |     await p2.locator('a[href="/link.bin"]').click();
  303 |     await dormi(12_000);
  304 |     dico((await filo.elenco()).map((r) => [r.filename, r.url, r.state]));
  305 |     dico(srv.richieste.map((r) => [r.nome, r.range, r.mandati]), filo.file(), filo.file().map((f) => impronta(readFileSync(join(filo.dir, f))) === impronta(corpo)));
  306 |   } finally { await srv.close(); }
  307 | });
  308 | 
  309 | const aspettaPagina = async (filo, srv, sel) => { const p = await filo.pagina(srv); await p.locator(sel).click(); return p; };
  310 | 
  311 | test('F1 pagina con piu collegamenti firmati: quale file prende dopo la scadenza', async ({ filo }) => {
  312 |   const A = corpoACaso(4); const B = corpoACaso(4);
  313 |   let firma = 'k1'; let conUno = true;
  314 |   const dammi = (q, res) => {
  315 |     const u = new URL(q.url, 'http://x');
  316 |     if (u.searchParams.get('firma') !== firma) return codice(403)(q, res);
  317 |     const c = u.searchParams.get('id') === '1' ? A : B;
  318 |     const m = /^bytes=(\d+)-$/.exec(q.headers.range || ''); const et = u.searchParams.get('id') === '1' ? '"A"' : '"B"';
  319 |     const da = m && (!q.headers['if-range'] || q.headers['if-range'] === et) ? Number(m[1]) : 0;
  320 |     res.writeHead(da ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="fattura.bin"', ETag: et, 'Accept-Ranges': 'bytes', 'Content-Length': c.length - da, ...(da ? { 'Content-Range': `bytes ${da}-${c.length - 1}/${c.length}` } : {}) });
  321 |     let i = da; const t = setInterval(() => { if (res.destroyed) return clearInterval(t); if (i >= c.length) { clearInterval(t); res.end(); return; } res.write(c.subarray(i, i + L)); i += L; }, 20);
  322 |     return true;
  323 |   };
  324 |   const srv = await serverCheCade({ 'dammi.bin': { corpo: A, rispondi: dammi } }, { pagina: () => `<p><a id="due" href="/dammi.bin?id=2&firma=${firma}">Scarica</a></p>${conUno ? `<p><a id="uno" href="/dammi.bin?id=1&firma=${firma}">Scarica</a></p>` : ''}` });
  325 |   try {
  326 |     for (const caso of [true, false]) {
  327 |       conUno = true;
  328 |       await aspettaPagina(filo, srv, '#uno');
  329 |       const id = (await expect.poll(async () => (await filo.elenco())[0]?.receivedBytes || 0, { timeout: 20_000 }).toBeGreaterThan(MB), (await filo.elenco())[0].id);
  330 |       firma = `k${caso ? 2 : 3}`; conUno = caso;
  331 |       srv.singhiozza();
  332 |       const t = Date.now(); let u = '';
  333 |       while (Date.now() - t < 60_000) { const r = (await filo.elenco()).find((x) => x.id === id); const k = `${r.state} ${r.causa || ''} ${r.daCapo || ''} ${r.url}`; if (k !== u) { dico(`+${Date.now() - t}`, k); u = k; } if (['completed', 'interrupted'].includes(r.state)) break; await dormi(300); }
  334 |       const r = (await filo.elenco()).find((x) => x.id === id);
  335 |       const h = r.savePath && existsSync(r.savePath) ? impronta(readFileSync(r.savePath)) : '';
  336 |       dico(caso ? 'uno c’è ancora' : 'uno tolto dalla pagina', r.state, 'è A', h === impronta(A), 'è B', h === impronta(B));
  337 |     }
  338 |   } finally { await srv.close(); }
  339 | });
  340 | 
  341 | test('F2 un file .html vero che si interrompe; e un .html grande', async ({ filo }) => {
  342 |   const corpo = Buffer.from(`<!doctype html><html><body>${'<p>resoconto riga</p>\n'.repeat(220_000)}</body></html>`);
  343 |   const h = { altre: { 'Content-Type': 'text/html; charset=utf-8' } };
  344 |   const file = { 'resoconto.html': { corpo, riprese: true, etag: '"r"', pezzo: L, ...h }, 'secco.html': { corpo, pezzo: L, ...h } };
  345 |   const srv = await serverCheCade(file);
  346 |   try {
  347 |     for (const n of Object.keys(file)) await filo.clicca(srv, n);
  348 |     for (const n of Object.keys(file)) await filo.oltre(n, MB);
  349 |     srv.singhiozza();
  350 |     await Promise.all(Object.keys(file).map((n) => filo.segui(n, 25_000)));
  351 |     for (const n of Object.keys(file)) dico(n, await filo.riga(n));
  352 |     dico(filo.file(), filo.file().map((f) => impronta(readFileSync(join(filo.dir, f))) === impronta(corpo)));
  353 |   } finally { await srv.close(); }
  354 | });
  355 | 
  356 | test('F3 finito e subito ammazzato: quanto dura la finestra in cui torna indietro', async ({ filo }) => {
  357 |   const file = {};
  358 |   for (const n of ['w0.bin', 'w1.bin', 'w2.bin', 'w4.bin']) file[n] = { corpo: corpoACaso(3), riprese: true, etag: `"${n}"`, pezzo: 48 * 1024 };
  359 |   const srv = await serverCheCade(file);
  360 |   try {
  361 |     for (const ms of [0, 1, 2, 4]) {
  362 |       const n = `w${ms}.bin`;
  363 |       await filo.clicca(srv, n);
  364 |       await filo.diventa(n, 'completed');
  365 |       await dormi(ms * 1000);
  366 |       await filo.ammazza(); await filo.apri(); await dormi(5000);
  367 |       dico(n, await filo.riga(n), filo.file(), srv.richieste.filter((r) => r.nome === n).length);
  368 |     }
  369 |   } finally { await srv.close(); }
  370 | });
  371 | 
  372 | test('F4 rifiuti con tempo detto dal sito; risveglio; riprova adesso', async ({ filo }) => {
  373 |   const nomi = ['a404.bin', 'a503.bin', 'b503.bin'];
  374 |   const file = Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(6), riprese: true, etag: `"${n}"`, pezzo: 8 * 1024 }]));
  375 |   const srv = await serverCheCade(file);
  376 |   try {
  377 |     for (const n of nomi) await filo.clicca(srv, n);
  378 |     for (const n of nomi) await filo.oltre(n, MB / 8);
  379 |     for (const n of nomi) file[n].rispondi = codice(Number(n.slice(1, 4)), { 'Retry-After': '300' });
  380 |     srv.singhiozza();
  381 |     await dormi(9000);
  382 |     for (const n of nomi) dico(n, await filo.riga(n));
  383 |     dico(filo.file());
  384 |     delete file['b503.bin'].rispondi; delete file['a503.bin'].rispondi;
  385 |     await filo.app.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'));
  386 |     await Promise.all(['a503.bin', 'b503.bin'].map((n) => filo.segui(n, 30_000)));
  387 |     dico(srv.richieste.map((r) => [r.nome, r.range]));
  388 |   } finally { await srv.close(); }
  389 | });
  390 | 
  391 | test('G1 come si vede', async ({ filo }) => {
  392 |   mkdirSync('tests/.shots', { recursive: true });
  393 |   const nomi = ['girato-del-matrimonio.mov', 'certificazione.pdf', 'dataset.zip', 'catalogo.pdf', 'tesi.pdf', 'pausa.iso.bin', 'corre.bin'];
  394 |   const file = Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(20), riprese: true, etag: `"${n}"`, pezzo: 8 * 1024 }]));
  395 |   const srv = await serverCheCade(file);
```