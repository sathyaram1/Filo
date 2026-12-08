// #2294 — una pagina che fa partire più file senza un clic: il primo arriva, dal secondo Filo chiede nella cornice della
// scheda e i file aspettano fuori dalla cartella Download; la risposta vale per il sito. Le regole: tests/unit/
// scaricamentiSenzaGesto.test.mjs (la domanda) e tests/unit/filoParlaRitmo.test.mjs (il ritmo dei messaggi della home).

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

// La pagina scarica da sola, senza input: `n` file, numerati da `da`, uno ogni 300 ms dopo il caricamento.
const PAGINA = `<!doctype html><meta charset="utf-8"><title>Scarica da sola</title>
<body style="padding:40px;background:#f6efe6"><h1>Una pagina che scarica</h1><script>
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('n') || 0);
  let i = Number(q.get('da') || 1);
  const prefisso = q.get('p') || 'pezzo';
  let fatti = 0;
  const ogni = Number(q.get('ogni') || 300);
  const estensioni = (q.get('est') || '').split(',');
  const t = setInterval(() => {
    if (fatti++ >= n) { clearInterval(t); return; }
    const a = document.createElement('a');
    a.href = '/' + prefisso + '-' + (i++) + '.' + (estensioni[fatti - 1] || 'txt');
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, ogni);
</script></body>`;

async function apriServer() {
  const srv = createServer((req, res) => {
    const nome = String(req.url || '').split('?')[0].split('/').pop();
    if (!nome) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGINA); return; }
    const corpo = Buffer.from(`file ${nome}\n`);
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

const voci = (shell, prefisso) => shell.evaluate(async (p) => {
  const r = await window.filoShell.downloads.list();
  return ((r && r.items) || []).filter((it) => String(it.filename || '').startsWith(p + '-'))
    .map((it) => ({ nome: it.filename, stato: it.state, chiede: it.chiede || '' }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));
}, prefisso);
const nellaCartella = (dir, prefisso) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith(prefisso + '-')).sort((a, b) => a.localeCompare(b, 'it', { numeric: true })) : []);
const barra = (shell) => shell.locator('#permesso-bar');

test('cinque file senza un clic: il primo arriva, gli altri aspettano la domanda; Consenti li fa arrivare e il sito non chiede più', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    const page = await openTab(`${srv.base}/?n=5`);
    await expect.poll(() => voci(shell, 'pezzo').then((v) => v.length), { timeout: 20_000 }).toBe(5);
    await expect.poll(() => voci(shell, 'pezzo').then((v) => v.map((x) => x.stato)), { timeout: 10_000 })
      .toEqual(['completed', 'pending', 'pending', 'pending', 'pending']);
    expect((await voci(shell, 'pezzo')).slice(1).every((x) => x.chiede === 'piuFile')).toBe(true);
    expect(nellaCartella(dir, 'pezzo'), 'finché l\'utente non risponde gli altri non sono in Download').toEqual(['pezzo-1.txt']);

    await expect(barra(shell)).toBeVisible();
    await expect(barra(shell)).toContainText('vuole scaricare più file senza un tuo clic');
    await expect(barra(shell)).toContainText('127.0.0.1');
    await shell.screenshot({ path: `${SHOTS}/2294-domanda-piu-file.png` });

    const si = barra(shell).locator('.permesso-si');
    await expect(si).toBeEnabled({ timeout: 5_000 });
    await si.click();
    await expect.poll(() => voci(shell, 'pezzo').then((v) => v.map((x) => x.stato)), { timeout: 15_000 })
      .toEqual(['completed', 'completed', 'completed', 'completed', 'completed']);
    expect(nellaCartella(dir, 'pezzo')).toEqual(['pezzo-1.txt', 'pezzo-2.txt', 'pezzo-3.txt', 'pezzo-4.txt', 'pezzo-5.txt']);
    await expect(barra(shell)).toBeHidden();

    // Il sì resta per il sito: la stessa pagina riaperta scarica altri tre file senza domanda.
    await page.goto(`${srv.base}/?n=3&da=6`);
    await expect.poll(() => nellaCartella(dir, 'pezzo').length, { timeout: 15_000 }).toBe(8);
    await expect(barra(shell)).toBeHidden();
    const ricordate = await app.evaluate(() => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).righeRicordate();
    });
    expect(ricordate.some((r) => /Più file senza un tuo clic: consentiti/.test(r)), JSON.stringify(ricordate)).toBe(true);
  } finally {
    await srv.close();
  }
});

test('#586.1 Solo questa volta: i file in attesa arrivano, la pagina aperta scarica senza domanda, niente si ricorda e la pagina nuova richiede', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    const page = await openTab(`${srv.base}/?n=4&p=volta`);
    await expect.poll(() => voci(shell, 'volta').then((v) => v.map((x) => x.stato)), { timeout: 20_000 })
      .toEqual(['completed', 'pending', 'pending', 'pending']);
    const una = barra(shell).locator('.permesso-una-volta');
    await expect(una).toBeEnabled({ timeout: 5_000 });
    await una.click();
    await expect.poll(() => nellaCartella(dir, 'volta'), { timeout: 15_000 })
      .toEqual(['volta-1.txt', 'volta-2.txt', 'volta-3.txt', 'volta-4.txt']);
    await expect(barra(shell)).toBeHidden();

    // La stessa pagina, ancora senza un clic: altri due file arrivano senza domanda.
    await page.evaluate(() => {
      for (const n of [5, 6]) {
        const a = document.createElement('a');
        a.href = `/volta-${n}.txt`;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    });
    await expect.poll(() => nellaCartella(dir, 'volta').length, { timeout: 15_000 }).toBe(6);
    await expect(barra(shell)).toBeHidden();
    const ricordate = await app.evaluate(() => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).righeRicordate();
    });
    expect(ricordate.some((r) => /Più file senza un tuo clic/.test(r)), JSON.stringify(ricordate)).toBe(false);

    // Una pagina nuova nella stessa scheda torna a chiedere, e i suoi file aspettano.
    await page.goto(`${srv.base}/?n=3&da=7&p=volta`);
    await expect(barra(shell)).toContainText('vuole scaricare più file', { timeout: 15_000 });
    await expect.poll(() => voci(shell, 'volta').then((v) => v.find((x) => x.nome === 'volta-9.txt')?.stato), { timeout: 15_000 }).toBe('pending');
    expect(nellaCartella(dir, 'volta')).not.toContain('volta-9.txt');
  } finally {
    await srv.close();
  }
});

test('Non consentire: i file in attesa se ne vanno, la scheda ne porta il segno e il sito non scarica più da solo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    const page = await openTab(`${srv.base}/?n=4&p=spam`);
    await expect.poll(() => voci(shell, 'spam').then((v) => v.map((x) => x.stato)), { timeout: 20_000 })
      .toEqual(['completed', 'pending', 'pending', 'pending']);
    await expect(barra(shell)).toBeVisible();
    await barra(shell).locator('.permesso-no').click();
    await expect.poll(() => voci(shell, 'spam').then((v) => v.map((x) => x.nome)), { timeout: 10_000 }).toEqual(['spam-1.txt']);
    expect(nellaCartella(dir, 'spam')).toEqual(['spam-1.txt']);
    await expect(shell.locator('#tabs .segno.negato[data-parte="scaricamenti"]')).toHaveCount(1, { timeout: 5_000 });

    await page.goto(`${srv.base}/?n=3&da=5&p=spam`);
    await expect(shell.locator('#tabs .segno.negato[data-parte="scaricamenti"]')).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(2_000);
    expect(nellaCartella(dir, 'spam')).toEqual(['spam-1.txt']);
    expect((await voci(shell, 'spam')).map((x) => x.nome)).toEqual(['spam-1.txt']);
    await expect(barra(shell)).toBeHidden();
    await shell.screenshot({ path: `${SHOTS}/2294-segno-negato.png` });
  } finally {
    await srv.close();
  }
});

test('un programma partito da solo dopo un altro file tiene la sua domanda: Consenti ai file multipli non lo fa arrivare', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    await openTab(`${srv.base}/?n=3&p=prog&est=txt,exe,txt`);
    await expect.poll(() => voci(shell, 'prog'), { timeout: 20_000 }).toEqual([
      { nome: 'prog-1.txt', stato: 'completed', chiede: '' },
      { nome: 'prog-2.exe', stato: 'pending', chiede: '' },
      { nome: 'prog-3.txt', stato: 'pending', chiede: 'piuFile' },
    ]);
    await expect(barra(shell)).toContainText('vuole scaricare più file', { timeout: 10_000 });
    await barra(shell).locator('.permesso-si').click();
    await expect.poll(() => voci(shell, 'prog').then((v) => v.map((x) => x.stato)), { timeout: 15_000 })
      .toEqual(['completed', 'pending', 'completed']);
    expect(nellaCartella(dir, 'prog'), 'il programma resta fuori finché non si risponde alla sua domanda').toEqual(['prog-1.txt', 'prog-3.txt']);
  } finally {
    await srv.close();
  }
});

test('una raffica oltre il tetto: cento file aspettano, gli altri non scendono e la riga lo dice; Consenti fa arrivare i cento', async ({ app, shell, openTab }) => {
  test.setTimeout(180_000);
  const srv = await apriServer();
  try {
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    // Più fitti di così Chromium stesso lascia cadere dei clic sul link, prima che il file parta.
    await openTab(`${srv.base}/?n=103&ogni=150&p=tanti`);
    await expect.poll(() => voci(shell, 'tanti').then((v) => v.filter((x) => x.stato === 'pending').length), { timeout: 60_000 }).toBe(100);
    await expect.poll(() => shell.evaluate(async () => {
      const r = await window.filoShell.downloads.list();
      return ((r && r.items) || []).reduce((n, it) => n + (it.fermati || 0), 0);
    }), { timeout: 20_000 }).toBe(2);
    expect(nellaCartella(dir, 'tanti')).toEqual(['tanti-1.txt']);

    // La riga del pannello dice del singolo file e di quelli fermati.
    await app.evaluate(({ BrowserWindow }) => {
      const rq = process.mainModule.require;
      const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
      const r = [...DL._records.values()].find((x) => x._fermati);
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      w.webContents.send('shell:download', { kind: 'ask', item: DL._publicRecord(r) });
    });
    const riga = shell.locator('#dl-panel .dl-row[data-chiede="1"]', { hasText: 'Altri 2 li ho fermati' });
    await expect(riga).toHaveCount(1, { timeout: 10_000 });
    await expect(riga).toContainText('La pagina sta scaricando più file da sola, senza un tuo clic');
    await shell.screenshot({ path: `${SHOTS}/2294-pannello-oltre-il-tetto.png` });

    // La pagina Download e la carta della home dicono perché aspetta, e la pagina quanti ne ho fermati.
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: /^tanti-101\.txt$/ }) });
    await expect(voce.locator('.dl-meta')).toContainText('partito da solo, senza un tuo clic · altri 2 fermati', { timeout: 10_000 });
    await shell.locator('#tabs .tab', { hasText: 'Home' }).first().click();
    const home = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: 'tanti-101.txt' }))
      .toContainText('partito da solo: aspetta il tuo sì', { timeout: 15_000 });
    await shell.locator('#tabs .tab', { hasText: 'Scarica da sola' }).first().click();

    const si = barra(shell).locator('.permesso-si');
    await expect(si).toBeEnabled({ timeout: 5_000 });
    await si.click();
    await expect.poll(() => nellaCartella(dir, 'tanti').length, { timeout: 60_000 }).toBe(101);
  } finally {
    await srv.close();
  }
});

test('il ritmo dei messaggi sui download si sceglie in Preferenze, con la sua stima, e Filo lo usa subito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const prefs = await openTab('filo://preferences/preferences.html#sec-filo-parla');
  const scelta = prefs.locator('#filoParlaDownload');
  await expect(scelta).toHaveValue('10');
  await expect(scelta.locator('option[value="10"]')).toContainText('$ all\'ora');
  await scelta.selectOption('30');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).filoParla), { timeout: 5_000 })
    .toEqual({ downloadOgniMin: 30 });
  await expect.poll(() => app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/filoParla.js'))._ritmoMs();
  }), { timeout: 5_000 }).toBe(30 * 60_000);
  await prefs.locator('#sec-filo-parla').screenshot({ path: `${SHOTS}/2294-preferenze-ritmo.png` });
});
