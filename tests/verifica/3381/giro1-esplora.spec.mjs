// #3381, giro 1.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDF, ascolta, proxyConPassword, pagina, elenco, riga, impostaFornitore, conLaScheda, dallaFrancia } from './aiuti.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

async function sitoOccupato(nome, { biscotto = false } = {}) {
  const stato = { aperto: false, viste: [] };
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(biscotto ? { 'Set-Cookie': 'entrato=si; Path=/' } : {}) });
      res.end(pagina(`/${nome}`)); return;
    }
    if (u.pathname !== `/${nome}`) { res.writeHead(404); res.end(); return; }
    stato.viste.push({ cookie: String(req.headers.cookie || ''), referer: String(req.headers.referer || ''), ua: String(req.headers['user-agent'] || '') });
    if (!stato.aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    if (biscotto && !/entrato=si/.test(String(req.headers.cookie || ''))) { res.writeHead(401, { 'Content-Type': 'text/plain' }); res.end('entra prima'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(PDF);
  });
  return { ...srv, stato };
}

const riprova = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riprova(i), id);
const riscarica = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riscarica(i), id);

test('A proxy con password: Riprova a scheda aperta, poi Ri-scarica a scheda chiusa', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('auth.pdf');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'auth.pdf');
    sito.stato.aperto = true;
    expect(await riprova(shell, id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 30000 }).toBe('completed');
    await conLaScheda(app, tabId, 'closeTab');
    const t0 = Date.now();
    expect(await riscarica(shell, id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await elenco(shell)).filter((x) => /^auth/.test(x.filename) && x.state === 'completed').length, { timeout: 35000 }).toBe(2);
    console.log('MISURA riscarica', Date.now() - t0, JSON.stringify(sito.stato.viste), JSON.stringify(proxy.viste.map((v) => v.chi)));
    expect(sito.stato.viste.length).toBe(proxy.viste.filter((v) => /auth\.pdf/.test(v.url)).length);
  } finally { await sito.close(); await proxy.close(); }
});

function lancia(userData) {
  return electron.launch({
    args: [...argomentiScala, '.'], cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_TEST_IN_PAUSA_APERTE: '1', FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
  });
}

test('B proxy con password, Filo riavviato: Riprova', async () => {
  test.setTimeout(180_000);
  const userData = cartellaTemporanea('filo-3381-');
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('riavvio.pdf');
  let app = await lancia(userData);
  try {
    let shell = await primaFinestra(app);
    await impostaFornitore(app, proxy.port);
    const s0 = shell;
    const { id } = await dallaFrancia(app, shell, (u) => s0.evaluate((x) => window.filoShell.tabs.open(x), u), `${sito.base}/pagina`, 'riavvio.pdf');
    await expect.poll(() => { try { return readFileSync(join(userData, 'storage.json'), 'utf8').includes('"country":"fr"'); } catch (_) { return false; } }, { timeout: 15000 }).toBe(true);
    await chiudiApp(app, { tetto: 15000 });
    app = await lancia(userData);
    shell = await primaFinestra(app);
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 20000 }).toBe('interrupted');
    sito.stato.aperto = true;
    proxy.rifiutate.length = 0;
    const esito = await riprova(shell, id);
    expect(esito).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 45000 }).not.toBe('progressing');
    console.log('MISURA riavvio', JSON.stringify(await riga(shell, id)), 'rifiutate', proxy.rifiutate.length, JSON.stringify(sito.stato.viste));
    expect((await riga(shell, id)).state).toBe('completed');
  } finally {
    await chiudiApp(app); await sito.close(); await proxy.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('C file dietro un accesso, scheda dalla Francia chiusa: Riprova coi cookie della scheda', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('accesso.pdf', { biscotto: true });
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'accesso.pdf');
    await conLaScheda(app, tabId, 'closeTab');
    sito.stato.aperto = true;
    expect(await riprova(shell, id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 45000 }).not.toBe('progressing');
    console.log('MISURA cookie', JSON.stringify(sito.stato.viste));
    expect((await riga(shell, id)).state).toBe('completed');
  } finally { await sito.close(); await proxy.close(); }
});

for (const [come, rifiuta] of [
  ['una pagina 200', (res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<html><body>Scarica dalla nostra pagina</body></html>'); }],
  ['un rimando alla pagina', (res) => { res.writeHead(302, { Location: '/pagina' }); res.end(); }],
]) {
  test(`D sito che senza la provenienza risponde con ${come}: Riprova porta il file, non la pagina`, async ({ shell, openTab }) => {
    test.setTimeout(90_000);
    let base = '';
    let aperto = false;
    const srv = await ascolta((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('/protetto/manuale.pdf')); return; }
      if (!String(req.headers.referer || '').startsWith(base)) { rifiuta(res); return; }
      if (!aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="manuale.pdf"' });
      res.end(PDF);
    });
    base = srv.base;
    try {
      const page = await openTab(`${base}/pagina`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      await page.locator('#l').click();
      let r = null;
      await expect.poll(async () => { r = (await elenco(shell)).find((x) => /manuale/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
      aperto = true;
      expect(await riprova(shell, r.id)).toMatchObject({ ok: true });
      await expect.poll(async () => (await riga(shell, r.id))?.state, { timeout: 45000 }).toBe('completed');
      const dopo = await riga(shell, r.id);
      console.log('MISURA hotlink', JSON.stringify(dopo));
      expect(readFileSync(dopo.savePath).subarray(0, 5).toString()).toBe('%PDF-');
      expect(dopo.filename).toBe('manuale.pdf');
    } finally { await srv.close(); }
  });
}

test('E scheda passata a un altro paese: Riprova resta nel paese del file', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('paese.pdf');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'paese.pdf');
    expect(await conLaScheda(app, tabId, 'setTabProxy', 'DE')).toMatchObject({ ok: true });
    sito.stato.aperto = true;
    const n = proxy.viste.length;
    await riprova(shell, id);
    await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 45000 }).toBe('completed');
    const usati = proxy.viste.slice(n).filter((v) => /paese\.pdf/.test(v.url)).map((v) => v.chi);
    console.log('MISURA paese', JSON.stringify(usati), JSON.stringify((await riga(shell, id)).paese));
    expect(usati.at(-1)).toBe('utente-fr:segreto');
  } finally { await sito.close(); await proxy.close(); }
});
