// #4307 — un download chiesto una volta arriva in fondo da solo: rete caduta, Filo ammazzato e riaperto, sito senza
// riprese, file cambiato. In pausa o annullato resta com'è; per spazio o accesso si ferma e lo dice una volta.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { test as base, expect, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { lancio } from './helpers/appCondivisa.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { MB, corpoACaso, impronta, serverCheCade } from './helpers/serverCheCade.mjs';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';
import { stratoConMenu } from './helpers/menuContestuale.mjs';
import { fornitoreConPassword, impostaFornitore, apriDallaFrancia } from './helpers/fileDaUnPaese.mjs';

// Filo che si riapre sullo stesso profilo, chiuso bene o ammazzato.
const test = base.extend({
  filo: async ({}, use) => {
    const userData = cartellaTemporanea('filo-riprende-');
    const stato = { app: null, shell: null, dir: join(userData, 'downloads'), pezzi: () => resti(stato.dir) };
    stato.apri = async () => {
      stato.app = await electron.launch(lancio(userData));
      stato.shell = await primaFinestra(stato.app);
      await stato.shell.waitForFunction(() => !!window.filoShell?.downloads);
    };
    stato.chiudi = async () => { const a = stato.app; stato.app = null; if (a) await chiudiApp(a); };
    stato.ammazza = async () => {
      const a = stato.app;
      stato.app = null;
      const finito = new Promise((r) => a.process().once('exit', r));
      a.process().kill('SIGKILL');
      await finito;
    };
    stato.elenco = async () => ((await stato.shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
    stato.voce = async (nome) => (await stato.elenco()).find((r) => r.url.endsWith(`/${nome}`)) || {};
    // Una scheda nuova sulla pagina del sito, e un clic vero sul collegamento.
    stato.clicca = async (srv, nome) => {
      await stato.shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
      let page = null;
      await expect.poll(() => Boolean(page = stato.app.windows().filter((w) => w.url() === `${srv.base}/`).pop())).toBe(true);
      await page.locator(`a[href="/${nome}"]`).click();
    };
    stato.oltre = (nome, byte) => expect.poll(async () => (await stato.voce(nome)).receivedBytes || 0, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(byte);
    stato.diventa = (nome, s, timeout = 40_000) => expect.poll(async () => (await stato.voce(nome)).state, { timeout, intervals: [150] }).toBe(s);
    await stato.apri();
    await use(stato);
    await stato.chiudi();
    togliCartella(userData);
  },
});
const resti = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.includes('filo-part')) : []);
const arrivato = (filo, nome) => impronta(readFileSync(join(filo.dir, nome)));
const avvisiErrore = (filo) => filo.shell.evaluate(() => [...document.querySelectorAll('.shell-notif-msg')].map((e) => e.textContent).filter((t) => !/avviato/i.test(t)));

test('rete tolta a metà: il file arriva intero senza un clic, senza riscaricare la prima metà e senza avvisi', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  const srv = await serverCheCade({ 'girato.bin': { corpo, riprese: true, etag: '"uno"', pezzo: 32 * 1024 } });
  try {
    await filo.clicca(srv, 'girato.bin');
    await filo.oltre('girato.bin', 3 * MB);
    srv.cadi();
    await filo.diventa('girato.bin', 'waiting');
    const ferma = await filo.voce('girato.bin');
    expect(ferma.receivedBytes).toBeGreaterThan(3 * MB - 1);
    expect(filo.pezzi()).toHaveLength(1);
    expect(await avvisiErrore(filo)).toEqual([]);
    await new Promise((r) => setTimeout(r, 6000));
    expect((await filo.voce('girato.bin')).state).toBe('waiting');
    const prima = srv.richieste.length;
    srv.torna();
    await filo.diventa('girato.bin', 'completed', 60_000);
    expect(arrivato(filo, 'girato.bin')).toBe(impronta(corpo));
    const dopo = srv.richieste.slice(prima).filter((r) => r.nome === 'girato.bin');
    expect(dopo.map((r) => r.range)).toEqual([`bytes=${ferma.receivedBytes}-`]);
    expect(filo.pezzi()).toEqual([]);
    expect(await filo.elenco()).toHaveLength(1);
  } finally { await srv.close(); }
});

test('Filo ammazzato a metà e riaperto: il file riparte da solo dal punto in cui era', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso(12);
  const srv = await serverCheCade({ 'girato.bin': { corpo, riprese: true, etag: '"uno"', pezzo: 24 * 1024 } });
  try {
    await filo.clicca(srv, 'girato.bin');
    await filo.oltre('girato.bin', 7 * MB);
    await filo.ammazza();
    const prima = srv.richieste.length;
    await filo.apri();
    await filo.diventa('girato.bin', 'completed', 60_000);
    expect(arrivato(filo, 'girato.bin')).toBe(impronta(corpo));
    const [da] = srv.richieste.slice(prima).map((r) => Number((/bytes=(\d+)-/.exec(r.range) || [])[1] || 0));
    expect(da).toBeGreaterThan(2 * MB);
    expect(filo.pezzi()).toEqual([]);
  } finally { await srv.close(); }
});

test('chiuso e riaperto: quello in corso riparte, quello in pausa resta in pausa col suo pezzo, quello annullato non torna', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpi = { 'corre.bin': corpoACaso(), 'fermo.bin': corpoACaso(), 'via.bin': corpoACaso() };
  const srv = await serverCheCade(Object.fromEntries(Object.entries(corpi).map(([n, corpo]) => [n, { corpo, riprese: true, etag: `"${n}"`, pezzo: 16 * 1024 }])));
  try {
    for (const n of Object.keys(corpi)) await filo.clicca(srv, n);
    for (const n of Object.keys(corpi)) await filo.oltre(n, MB);
    const id = async (n) => (await filo.voce(n)).id;
    await filo.shell.evaluate((i) => window.filoShell.downloads.pause(i), await id('fermo.bin'));
    await filo.shell.evaluate((i) => window.filoShell.downloads.cancel(i), await id('via.bin'));
    await filo.diventa('fermo.bin', 'paused');
    await filo.diventa('via.bin', 'cancelled');
    await filo.chiudi();
    await filo.apri();
    await filo.diventa('corre.bin', 'completed', 60_000);
    expect(arrivato(filo, 'corre.bin')).toBe(impronta(corpi['corre.bin']));
    const fermo = await filo.voce('fermo.bin');
    expect(fermo.state).toBe('paused');
    expect(fermo.receivedBytes).toBeGreaterThan(MB - 1);
    expect((await filo.voce('via.bin')).state).toBe('cancelled');
    expect(filo.pezzi()).toHaveLength(1);
    const prima = srv.richieste.length;
    await filo.shell.evaluate((i) => window.filoShell.downloads.resume(i), fermo.id);
    await filo.diventa('fermo.bin', 'completed', 60_000);
    expect(arrivato(filo, 'fermo.bin')).toBe(impronta(corpi['fermo.bin']));
    expect(srv.richieste[prima].range).toBe(`bytes=${fermo.receivedBytes}-`);
  } finally { await srv.close(); }
});

test('sito che non regge le riprese, e file che cambia a metà: arrivano interi ricominciando, mai due versioni attaccate', async ({ filo }) => {
  test.setTimeout(150_000);
  const secco = corpoACaso();
  const vecchio = corpoACaso();
  const nuovo = corpoACaso();
  const file = { 'secco.bin': { corpo: secco, pezzo: 48 * 1024 }, 'cambia.bin': { corpo: vecchio, riprese: true, etag: '"vecchio"', pezzo: 48 * 1024 } };
  const srv = await serverCheCade(file);
  try {
    await filo.clicca(srv, 'secco.bin');
    await filo.clicca(srv, 'cambia.bin');
    await filo.oltre('secco.bin', 2 * MB);
    await filo.oltre('cambia.bin', 2 * MB);
    srv.cadi();
    await filo.diventa('secco.bin', 'waiting');
    await filo.diventa('cambia.bin', 'waiting');
    Object.assign(file['cambia.bin'], { corpo: nuovo, etag: '"nuovo"' });
    srv.torna();
    await expect.poll(async () => (await filo.voce('cambia.bin')).daCapo, { timeout: 40_000, intervals: [60] }).toBe('cambiato');
    await filo.diventa('secco.bin', 'completed', 60_000);
    await filo.diventa('cambia.bin', 'completed', 60_000);
    expect(arrivato(filo, 'secco.bin')).toBe(impronta(secco));
    expect(arrivato(filo, 'cambia.bin')).toBe(impronta(nuovo));
  } finally { await srv.close(); }
});

test('la connessione cade un attimo: una pagina di accesso non diventa il file, e due versioni non si attaccano', async ({ filo }) => {
  test.setTimeout(150_000);
  const nuovo = corpoACaso();
  const file = Object.fromEntries(['certificato.pdf', 'girato.bin'].map((n) => [n, { corpo: corpoACaso(), riprese: true, etag: '"a"', pezzo: 32 * 1024, distratto: true }]));
  const srv = await serverCheCade(file);
  try {
    for (const n of Object.keys(file)) await filo.clicca(srv, n);
    for (const n of Object.keys(file)) await filo.oltre(n, 2 * MB);
    file['certificato.pdf'].rispondi = (_q, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><html><body><form><input type="password"></form></body></html>');
      return true;
    };
    Object.assign(file['girato.bin'], { corpo: nuovo, etag: '"b"' });
    srv.singhiozza();
    await filo.diventa('certificato.pdf', 'interrupted');
    expect(await filo.voce('certificato.pdf')).toMatchObject({ causa: 'accesso' });
    await filo.diventa('girato.bin', 'completed', 60_000);
    expect(arrivato(filo, 'girato.bin')).toBe(impronta(nuovo));
    expect(existsSync(join(filo.dir, 'certificato.pdf'))).toBe(false);
  } finally { await srv.close(); }
});

test('rete giù con sei download insieme: nessuna riga resta «In corso»', async ({ filo }) => {
  test.setTimeout(200_000);
  // Chromium a volte non dice la caduta di uno dei sei: un giro solo può andare bene per caso.
  for (let giro = 0; giro < 3; giro++) {
    const nomi = [1, 2, 3, 4, 5, 6].map((n) => `g${giro}-${n}.bin`);
    const srv = await serverCheCade(Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(20), riprese: true, etag: `"${n}"`, pezzo: 8 * 1024 }])));
    try {
      for (const n of nomi) await filo.clicca(srv, n);
      for (const n of nomi) await filo.oltre(n, MB / 4);
      srv.cadi();
      await expect.poll(async () => (await filo.elenco()).filter((r) => r.state !== 'waiting').length, { timeout: 15_000 }).toBe(0);
    } finally {
      for (const r of await filo.elenco()) await filo.shell.evaluate((i) => window.filoShell.downloads.remove(i), r.id);
      await srv.close();
    }
  }
});

test('collegamento scaduto: Filo prende quello nuovo dalla pagina del clic e continua dal punto in cui era', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  let firma = 'k1';
  const scaduto = (req, res) => {
    if (new URL(req.url, 'http://x').searchParams.get('firma') === firma) return false;
    res.writeHead(403);
    res.end();
    return true;
  };
  const srv = await serverCheCade({ 'film.bin': { corpo, riprese: true, etag: '"f"', pezzo: 32 * 1024, rispondi: scaduto } },
    { pagina: () => `<a id="firmato" href="/film.bin?firma=${firma}">film</a>` });
  const riga = async () => (await filo.elenco())[0] || {};
  try {
    await filo.shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = filo.app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    await page.locator('#firmato').click();
    await expect.poll(async () => (await riga()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(2 * MB);
    firma = 'k2';
    srv.singhiozza();
    await expect.poll(async () => (await riga()).state, { timeout: 60_000 }).toBe('completed');
    expect(arrivato(filo, 'film.bin')).toBe(impronta(corpo));
    expect(Number(/bytes=(\d+)-/.exec(srv.richieste.at(-1).range)[1])).toBeGreaterThan(MB);
  } finally { await srv.close(); }
});

test('«riprendi il download» detto a Filo vale per uno che aspetta e per uno fermo', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  const srv = await serverCheCade({ 'girato.mov': { corpo, riprese: true, etag: '"a"', pezzo: 32 * 1024 } });
  const riprendi = () => filo.app.evaluate(({ BrowserWindow }) => {
    const richiedi = process.getBuiltinModule('node:module').createRequire(`${process.cwd()}/x.js`);
    return richiedi(`${process.cwd()}/src/main/services/scaricamentiAParole.js`).esegui(BrowserWindow.getAllWindows().find((w) => w._filoTabs), 'download_resume', 'girato');
  });
  try {
    await filo.clicca(srv, 'girato.mov');
    await filo.oltre('girato.mov', MB);
    srv.cadi();
    await filo.diventa('girato.mov', 'waiting');
    expect(await riprendi()).toMatchObject({ ok: true });
    await ripresaSpenta(filo.app);
    await filo.diventa('girato.mov', 'interrupted');
    srv.torna();
    expect(await riprendi()).toMatchObject({ ok: true });
    await filo.diventa('girato.mov', 'completed', 60_000);
    expect(arrivato(filo, 'girato.mov')).toBe(impronta(corpo));
  } finally { await srv.close(); }
});

test('un file che il sito dà solo compresso, caduta la rete, arriva lo stesso', async ({ filo }) => {
  test.setTimeout(150_000);
  const testo = Buffer.from(Array.from({ length: 300_000 }, (_, i) => `${i};${Math.random().toString(36)}\n`).join(''));
  const srv = await serverCheCade({ 'dati.csv': { corpo: gzipSync(testo), etag: '"g"', pezzo: 32 * 1024, altre: { 'Content-Type': 'text/csv', 'Content-Encoding': 'gzip' } } });
  try {
    await filo.clicca(srv, 'dati.csv');
    await filo.oltre('dati.csv', MB);
    srv.singhiozza();
    await filo.diventa('dati.csv', 'completed', 60_000);
    expect(arrivato(filo, 'dati.csv')).toBe(impronta(testo));
  } finally { await srv.close(); }
});

test('il file di un modulo, caduta la rete, si ferma e non lascia un pezzo inutile nella cartella', async ({ filo }) => {
  test.setTimeout(150_000);
  const srv = await serverCheCade({ 'ordine.pdf': { corpo: corpoACaso(), riprese: true, etag: '"o"', pezzo: 32 * 1024 } },
    { pagina: '<form method="post" action="/ordine.pdf"><button id="ordina">ordina</button></form>' });
  try {
    await filo.shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = filo.app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    await page.locator('#ordina').click();
    await filo.oltre('ordine.pdf', MB);
    srv.singhiozza();
    await filo.diventa('ordine.pdf', 'interrupted');
    expect(await filo.voce('ordine.pdf')).toMatchObject({ causa: 'modulo' });
    await expect.poll(() => filo.pezzi(), { timeout: 10_000 }).toEqual([]);
    expect(srv.richieste).toHaveLength(1);
  } finally { await srv.close(); }
});

test('disco pieno: un avviso solo che dice cosa fare, e liberato lo spazio i file ripartono da soli', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpi = { 'uno.bin': corpoACaso(), 'due.bin': corpoACaso() };
  const srv = await serverCheCade(Object.fromEntries(Object.entries(corpi).map(([n, corpo]) => [n, { corpo, riprese: true, etag: `"${n}"`, pezzo: 64 * 1024 }])));
  const liberi = (mb) => filo.app.evaluate((_e, n) => {
    const fs = process.getBuiltinModule('node:fs');
    globalThis._statfs = globalThis._statfs || fs.promises.statfs;
    fs.promises.statfs = n ? async () => ({ bavail: n, bsize: 1024 * 1024 }) : globalThis._statfs;
  }, mb);
  const avvisi = () => filo.app.evaluate(() => (globalThis._avvisi || []).filter((a) => /spazio/.test(a)));
  try {
    await filo.app.evaluate(({ BrowserWindow }) => {
      globalThis._avvisi = [];
      const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents;
      const send = wc.send.bind(wc);
      wc.send = (canale, ...a) => { if (/toast/.test(canale)) globalThis._avvisi.push(JSON.stringify(a)); return send(canale, ...a); };
    });
    await liberi(2);
    await filo.clicca(srv, 'uno.bin');
    await filo.clicca(srv, 'due.bin');
    for (const n of Object.keys(corpi)) await filo.diventa(n, 'interrupted');
    expect(await filo.voce('uno.bin')).toMatchObject({ causa: 'spazio' });
    await expect.poll(avvisi, { timeout: 10_000 }).toHaveLength(1);
    expect((await avvisi())[0]).toContain('2 download aspettano spazio');
    expect((await avvisi())[0]).toContain('Liberane un po’ e riprendo da solo');
    await new Promise((r) => setTimeout(r, 7000));
    expect(await avvisi()).toHaveLength(1);
    await liberi(0);
    for (const n of Object.keys(corpi)) { await filo.diventa(n, 'completed', 60_000); expect(arrivato(filo, n)).toBe(impronta(corpi[n])); }
  } finally { await srv.close(); }
});

test('accesso scaduto: la pagina di accesso non diventa il file, e rientrati nel sito il file arriva senza un altro clic', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  let chiede = false;
  const srv = await serverCheCade({
    'certificato.pdf': {
      corpo, riprese: true, etag: '"uno"', pezzo: 48 * 1024,
      rispondi(req, res) {
        if (!chiede || /entrato=si/.test(req.headers.cookie || '')) return false;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<!doctype html><html><body><form action="/accedi"><input type="password"></form></body></html>');
        return true;
      },
    },
    entra: { rispondi(_req, res) { res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'entrato=si; Path=/' }); res.end('<!doctype html><html><body>Bentornato</body></html>'); return true; } },
  });
  try {
    await filo.clicca(srv, 'certificato.pdf');
    await filo.oltre('certificato.pdf', 2 * MB);
    chiede = true;
    srv.cadi();
    await filo.diventa('certificato.pdf', 'waiting');
    srv.torna();
    await filo.diventa('certificato.pdf', 'interrupted');
    const ferma = await filo.voce('certificato.pdf');
    expect(ferma).toMatchObject({ causa: 'accesso', rimedio: `${srv.base}/` });
    expect(existsSync(join(filo.dir, 'certificato.pdf'))).toBe(false);
    await filo.shell.evaluate((i) => window.filoShell.downloads.rimedia(i), ferma.id);
    await expect.poll(() => filo.app.windows().filter((w) => w.url() === `${srv.base}/`).length).toBe(2);
    await filo.app.windows().filter((w) => w.url() === `${srv.base}/`).pop().locator('a[href="/entra"]').click();
    await filo.diventa('certificato.pdf', 'completed', 60_000);
    expect(arrivato(filo, 'certificato.pdf')).toBe(impronta(corpo));
  } finally { await srv.close(); }
});

test('un programma senza risposta la aspetta ancora dopo il riavvio, e fino al sì non è nella cartella', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = Buffer.concat([Buffer.from('MZ'), corpoACaso(2)]);
  const srv = await serverCheCade({ 'installa.exe': { corpo, riprese: true, etag: '"exe"' } });
  try {
    await filo.clicca(srv, 'installa.exe');
    await filo.diventa('installa.exe', 'pending');
    await new Promise((r) => setTimeout(r, 1500));
    await filo.chiudi();
    await filo.apri();
    await filo.diventa('installa.exe', 'pending');
    expect(existsSync(join(filo.dir, 'installa.exe'))).toBe(false);
    expect(filo.pezzi()).toEqual([]);
    await filo.shell.evaluate((i) => window.filoShell.downloads.confirm(i, true), (await filo.voce('installa.exe')).id);
    await filo.diventa('installa.exe', 'completed', 60_000);
    expect(arrivato(filo, 'installa.exe')).toBe(impronta(corpo));
  } finally { await srv.close(); }
});

test('un programma già accettato che alla ripresa arriva da un altro sito si richiede, e prima del sì non scende niente', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = Buffer.concat([Buffer.from('MZ'), corpoACaso()]);
  const voce = { corpo, riprese: true, etag: '"exe"', pezzo: 32 * 1024 };
  const altro = await serverCheCade({ 'installa.exe': voce }, { host: '127.0.0.2' });
  const file = { 'installa.exe': { ...voce } };
  const srv = await serverCheCade(file);
  const conferma = async () => filo.shell.evaluate((i) => window.filoShell.downloads.confirm(i, true), (await filo.voce('installa.exe')).id);
  try {
    await filo.clicca(srv, 'installa.exe');
    await filo.diventa('installa.exe', 'pending');
    await conferma();
    await filo.oltre('installa.exe', 2 * MB);
    file['installa.exe'].rispondi = (_q, res) => { res.writeHead(302, { Location: `${altro.base}/installa.exe` }); res.end(); return true; };
    srv.singhiozza();
    await filo.diventa('installa.exe', 'pending');
    await new Promise((r) => setTimeout(r, 1500));
    const scesi = (await filo.voce('installa.exe')).receivedBytes;
    expect(scesi).toBeLessThan(corpo.length);
    expect(existsSync(join(filo.dir, 'installa.exe'))).toBe(false);
    await conferma();
    await filo.diventa('installa.exe', 'completed', 60_000);
    expect(arrivato(filo, 'installa.exe')).toBe(impronta(corpo));
  } finally { await srv.close(); await altro.close(); }
});

test('un programma salvato dal tasto destro resta un programma anche se alla ripresa il sito gli dà un altro nome', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = Buffer.concat([Buffer.from('MZ'), corpoACaso()]);
  const voce = { corpo, riprese: true, etag: '"v"', pezzo: 24 * 1024, altre: { 'Content-Type': 'video/mp4' } };
  const innocuo = { ...voce, altre: { ...voce.altre, 'Content-Disposition': 'inline; filename="foto.png"' } };
  const altro = await serverCheCade({ 'clip.exe': innocuo }, { host: '127.0.0.2' });
  const file = { 'clip.exe': { ...voce } };
  const srv = await serverCheCade(file, { pagina: '<video id="v" src="/clip.exe" preload="none" width="320" height="180" style="background:#888"></video>' });
  const conferma = async () => filo.shell.evaluate((i) => window.filoShell.downloads.confirm(i, true), (await filo.voce('clip.exe')).id);
  try {
    await filo.shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = filo.app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    await page.locator('#v').click({ button: 'right' });
    await (await stratoConMenu(page)).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
    await filo.diventa('clip.exe', 'pending');
    await conferma();
    await filo.oltre('clip.exe', 2 * MB);
    file['clip.exe'].rispondi = (_q, res) => { res.writeHead(302, { Location: `${altro.base}/clip.exe` }); res.end(); return true; };
    srv.singhiozza();
    await filo.diventa('clip.exe', 'pending');
    expect((await filo.voce('clip.exe')).filename).toBe('clip.exe');
    expect(existsSync(join(filo.dir, 'clip.exe'))).toBe(false);
    await conferma();
    await filo.diventa('clip.exe', 'completed', 60_000);
    expect(arrivato(filo, 'clip.exe')).toBe(impronta(corpo));
    const { id, exe } = await filo.voce('clip.exe');
    expect(exe).toBe(true);
    expect(await filo.shell.evaluate((i) => window.filoShell.downloads.openFile(i), id)).toMatchObject({ ok: false, needsConfirm: true });
  } finally { await srv.close(); await altro.close(); }
});

test('un altro clic sullo stesso link mentre quel download aspetta riprende quello: una riga e un file',async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  const srv = await serverCheCade({ 'dati.bin': { corpo, riprese: true, etag: '"uno"', pezzo: 48 * 1024 } });
  try {
    await filo.clicca(srv, 'dati.bin');
    await filo.oltre('dati.bin', 2 * MB);
    await filo.shell.evaluate((i) => window.filoShell.downloads.pause(i), (await filo.voce('dati.bin')).id);
    await filo.diventa('dati.bin', 'paused');
    await filo.clicca(srv, 'dati.bin');
    await filo.diventa('dati.bin', 'completed', 60_000);
    expect(await filo.elenco()).toHaveLength(1);
    expect(readdirSync(filo.dir)).toEqual(['dati.bin']);
    expect(arrivato(filo, 'dati.bin')).toBe(impronta(corpo));
  } finally { await srv.close(); }
});

test('un file chiesto da un altro paese, riaperto Filo senza quella connessione, la aspetta: niente esce da quella normale', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso(6);
  const srv = await serverCheCade({ 'fr.bin': { corpo, riprese: true, etag: '"fr"', pezzo: 32 * 1024 } });
  const proxy = await fornitoreConPassword();
  const chieste = () => srv.richieste.filter((r) => r.nome === 'fr.bin').length;
  const apriScheda = async (u) => {
    await filo.shell.evaluate((x) => window.filoShell.tabs.open(x), u);
    let p = null;
    await expect.poll(() => Boolean(p = filo.app.windows().filter((w) => w.url() === u).pop())).toBe(true);
    return p;
  };
  try {
    await impostaFornitore(filo.app, proxy.port);
    const { page } = await apriDallaFrancia(filo.app, apriScheda, `${srv.base}/`, 'a');
    await page.locator('a').first().click();
    await filo.oltre('fr.bin', 2 * MB);
    await impostaFornitore(filo.app, 0);
    // Chiuso bene: ammazzato adesso, l'impostazione appena tolta può non essere ancora su disco.
    await filo.chiudi();
    await filo.apri();
    await expect.poll(async () => (await filo.voce('fr.bin')).attesa?.motivo, { timeout: 40_000 }).toBe('paese');
    await new Promise((r) => setTimeout(r, 6000));
    expect(chieste()).toBe(proxy.dalPaese('fr.bin').length);
    await impostaFornitore(filo.app, proxy.port);
    await filo.diventa('fr.bin', 'completed', 60_000);
    expect(chieste()).toBe(proxy.dalPaese('fr.bin').length);
    expect(arrivato(filo, 'fr.bin')).toBe(impronta(corpo));
  } finally { await srv.close(); await proxy.close(); }
});

const nellIncognito = (filo, nome, arg) => filo.app.evaluate(({ BrowserWindow }, [n, a]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
  return w && w.webContents.executeJavaScript(`window.filoShell.downloads.${n}(${a ? JSON.stringify(a) : ''})`);
}, [nome, arg]);
async function apriIncognito(filo, url) {
  await filo.shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => filo.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs))).toBe(true);
  await filo.app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, url);
  let page = null;
  await expect.poll(() => Boolean(page = filo.app.windows().find((w) => w.url() === url))).toBe(true);
  return page;
}

test('in incognito «Lascia finire» vale anche per un video salvato dal tasto destro, e il suo pezzo non dice il nome', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso();
  const srv = await serverCheCade({ 'segreto.mp4': { corpo, riprese: true, etag: '"v"', pezzo: 24 * 1024, altre: { 'Content-Type': 'video/mp4' } } },
    { pagina: '<video id="v" src="/segreto.mp4" preload="none" width="320" height="180" style="background:#888"></video>' });
  try {
    const page = await apriIncognito(filo, `${srv.base}/`);
    await page.locator('#v').click({ button: 'right' });
    await (await stratoConMenu(page)).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
    const voce = async () => (((await nellIncognito(filo, 'list')) || {}).items || [])[0] || {};
    await expect.poll(async () => (await voce()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(2 * MB);
    expect(filo.pezzi()).toHaveLength(1);
    expect(filo.pezzi()[0]).not.toContain('segreto');
    await nellIncognito(filo, 'chiusura', 'finire').catch(() => {});
    await expect.poll(() => filo.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito))).toBe(false);
    await expect.poll(() => existsSync(join(filo.dir, 'segreto.mp4')), { timeout: 30_000 }).toBe(true);
    expect(arrivato(filo, 'segreto.mp4')).toBe(impronta(corpo));
    expect(filo.pezzi()).toEqual([]);
  } finally { await srv.close(); }
});

test('in incognito, chiusa la finestra, non restano né la voce né il pezzo', async ({ filo }) => {
  test.setTimeout(150_000);
  const srv = await serverCheCade({ 'segreto.bin': { corpo: corpoACaso(), riprese: true, etag: '"uno"', pezzo: 32 * 1024 } });
  try {
    const page = await apriIncognito(filo, `${srv.base}/`);
    await page.locator('a').first().click();
    const voce = async () => (((await nellIncognito(filo, 'list')) || {}).items || [])[0] || {};
    await expect.poll(async () => (await voce()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(MB);
    srv.cadi();
    await expect.poll(async () => (await voce()).state, { timeout: 40_000 }).toBe('waiting');
    expect(filo.pezzi()).toHaveLength(1);
    expect(filo.pezzi()[0]).not.toContain('segreto');
    await nellIncognito(filo, 'chiusura', 'annulla').catch(() => {});
    await filo.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito); if (w) w.destroy(); });
    await expect.poll(() => filo.pezzi(), { timeout: 10_000 }).toEqual([]);
    expect(await filo.elenco()).toEqual([]);
    await filo.chiudi();
    await filo.apri();
    expect(await filo.elenco()).toEqual([]);
    const dati = join(filo.dir, '..', 'scaricamenti', 'riprese.json');
    if (existsSync(dati) && statSync(dati).size) expect(readFileSync(dati, 'utf8')).not.toContain('segreto');
  } finally { await srv.close(); }
});
