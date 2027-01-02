// I download nella home (carte a sinistra, «Download» in «altro») e nella pagina «Download»; nella fila in alto
// nessun tasto (#941, prima #1112), e il pannello si apre solo per una domanda sui programmi. Fuori dalla home il via
// di un download lo dice un avviso breve (#941.1), anche per un video o un audio salvato dal tasto destro (#941.2).

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from './helpers/menuContestuale.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(2048));
const EXE = Buffer.from('MZ finto eseguibile di prova\n' + 'z'.repeat(2048));

async function apriServer() {
  const srv = createServer((req, res) => {
    const nome = (String(req.url || '').split('?')[0].split('/').pop()) || 'file.pdf';
    const exe = !nome.endsWith('.pdf');
    res.writeHead(200, {
      'Content-Type': exe ? 'application/octet-stream' : 'application/pdf',
      'Content-Length': exe ? EXE.length : PDF.length,
      'Content-Disposition': `attachment; filename="${nome}"`,
    });
    res.end(exe ? EXE : PDF);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

async function finestraCon(app, prefisso) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`nessuna finestra su ${prefisso}`);
}

const statoDi = async (shell, nome) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return (((r && r.items) || []).find((it) => it.filename === nome) || {}).state ?? null;
};

const paginaConLink = (srv, { openTab, testServer }) => testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina con link</title></head><body style="padding:40px">
  <a id="pdf" href="${srv.base}/report.pdf">Scarica il report</a>
  <a id="exe" href="${srv.base}/setup.exe">Scarica il programma</a></body></html>`);

// #941 — accanto ai tasti della finestra non c'è un tasto dei download, su nessuna scheda: i download stanno
// nella home e nella pagina Download, l'avanzamento sull'icona nella barra delle applicazioni. Si cerca anche
// per nome, così un tasto rinato con un altro id resta rosso.
const tastoDownloadInAlto = (shell) => shell.locator('.tab-row #dl-indicator, .tab-row [data-tip="Download"], .tab-row [aria-label="Download"]');

test('nella fila in alto non c’è un tasto dei download, né su una pagina né nella home, e la pagina si chiama «Download»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await paginaConLink(srv, { openTab, testServer });
    await page.locator('#pdf').click();
    await expect.poll(() => statoDi(shell, 'report.pdf'), { timeout: 20_000 }).toBe('completed');
    await expect(shell.locator('.shell-notif-msg')).toContainText('Scaricato', { timeout: 8000 });
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
    // Un file qualunque non apre niente sopra la pagina: il pannello è per le domande.
    await expect(shell.locator('#dl-panel')).toBeHidden();
    await shell.locator('.tab-row').screenshot({ path: join(SHOTS, 'download-941-fila-pagina.png') });

    await shell.locator('#tabs .tab', { hasText: 'Home' }).click();
    const home = await finestraCon(app, 'filo://newtab');
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: 'report.pdf' })).toBeVisible({ timeout: 15_000 });
    const tessera = home.locator('#altro .dash-altro-app[data-id="scaricamenti"]');
    await expect(tessera).toHaveText('Download');
    await expect(home.getByText('Scaricamenti')).toHaveCount(0);
    await home.screenshot({ path: join(SHOTS, 'download-1112-home.png') });

    await tessera.click();
    const dl = await finestraCon(app, 'filo://downloads');
    await expect(dl.locator('h1')).toHaveText('Download');
    await expect(dl.locator('#search')).toHaveAttribute('placeholder', 'Cerca tra i download…');
    await expect(dl.locator('.dl-item', { hasText: 'report.pdf' })).toBeVisible({ timeout: 15_000 });
    await expect(shell.locator('#tabs .tab.active')).toContainText('Download');
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
  } finally {
    await srv.close();
  }
});

test('una domanda su un programma apre il pannello da solo, la × lo chiude e la domanda resta nella carta della home', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await paginaConLink(srv, { openTab, testServer });
    await shell.locator('#tabs .tab', { hasText: 'Home' }).click();
    const home = await finestraCon(app, 'filo://newtab');
    await expect(shell.locator('#tabs .tab.active')).toContainText('Home');

    // La scheda in secondo piano fa partire un programma mentre si guarda la home.
    await page.evaluate(() => document.getElementById('exe').click());
    await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 20_000 }).toBe('pending');
    const domanda = shell.locator('#dl-panel .dl-row[data-chiede="1"]').filter({ has: shell.locator('.dl-row-ask-nome', { hasText: /^setup\.exe$/ }) });
    await expect(domanda).toBeVisible({ timeout: 10_000 });
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
    const chiudi = shell.locator('#dl-panel #dl-panel-close');
    await expect(chiudi).toBeVisible();
    await expect(chiudi).toHaveAttribute('aria-label', 'Chiudi');
    await shell.locator('#dl-panel').screenshot({ path: join(SHOTS, 'download-941-pannello.png') });
    await shell.emulateMedia({ colorScheme: 'dark' });
    await shell.locator('#dl-panel').screenshot({ path: join(SHOTS, 'download-941-pannello-scuro.png') });
    await shell.emulateMedia({ colorScheme: 'light' });

    await chiudi.click();
    await expect(shell.locator('#dl-panel')).toBeHidden();
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
    // Chiudere non è rispondere: la domanda resta in sospeso, e nella home la dice la sua carta.
    expect(await statoDi(shell, 'setup.exe')).toBe('pending');
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: 'setup.exe' })).toContainText('aspetta il tuo sì', { timeout: 15_000 });
  } finally {
    await srv.close();
  }
});

// #941.1 — Un file grosso che scende da una pagina: fuori dalla home un avviso breve dice che è partito, e quello di
// fine prende il suo posto; con la home davanti nessun avviso, lì lo scaricamento si vede già.
const GROSSO = 4 * 1024 * 1024;
async function apriServerLento() {
  const inCorso = [];
  const srv = createServer((req, res) => {
    const nome = (String(req.url || '').split('?')[0].split('/').pop()) || 'grosso.bin';
    const tipo = nome.endsWith('.mp4') ? 'video/mp4' : (nome.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream');
    res.writeHead(200, {
      'Content-Type': tipo,
      'Content-Length': GROSSO,
      'Content-Disposition': `attachment; filename="${nome}"`,
    });
    res.write(Buffer.alloc(64 * 1024, 1));
    inCorso.push(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    finisci() { for (const res of inCorso.splice(0)) if (!res.destroyed) res.end(Buffer.alloc(GROSSO - 64 * 1024, 1)); },
    rompi() { for (const res of inCorso.splice(0)) res.destroy(); },
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const avvisoDiVia = (dove, nome) => dove.locator('.shell-notif-msg', { hasText: `Scaricamento avviato: ${nome}` });

test('un file grosso scaricato da una pagina lo dice subito, porta alla home, e a fine corsa l’avviso diventa «Scaricato»', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServerLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col file</title></head><body style="padding:40px">
      <a id="grosso" href="${srv.base}/grosso.bin">Scarica il file grosso</a></body></html>`);
    await page.locator('#grosso').click();
    await expect.poll(() => statoDi(shell, 'grosso.bin'), { timeout: 20_000 }).toBe('progressing');

    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'grosso.bin')).toBeVisible({ timeout: 10_000 });
    await expect(shell.locator('#dl-panel')).toBeHidden();
    await expect(tastoDownloadInAlto(shell)).toHaveCount(0);
    await vista.locator('.shell-notif').screenshot({ path: join(SHOTS, 'download-941.1-avviso.png') });

    await vista.locator('.shell-notif-action', { hasText: 'Vedi nella home' }).click();
    await expect(shell.locator('#tabs .tab.active')).toContainText('Home');
    const home = await finestraCon(app, 'filo://newtab');
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: 'grosso.bin' })).toBeVisible({ timeout: 15_000 });
    // La scheda della pagina resta: la home si apre accanto, non al suo posto.
    await expect(shell.locator('#tabs .tab', { hasText: 'Pagina col file' })).toHaveCount(1);

    srv.finisci();
    await expect.poll(() => statoDi(shell, 'grosso.bin'), { timeout: 20_000 }).toBe('completed');
    await expect(shell.locator('.shell-notif-msg', { hasText: 'Scaricato: grosso.bin' })).toHaveCount(1, { timeout: 8000 });
    await expect(avvisoDiVia(shell, 'grosso.bin')).toHaveCount(0, { timeout: 4000 });
  } finally {
    await srv.close();
  }
});

test('con la home davanti uno scaricamento partito da una scheda dietro non porta l’avviso di via', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriServerLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col file</title></head><body style="padding:40px">
      <a id="grosso" href="${srv.base}/dietro.bin">Scarica il file grosso</a></body></html>`);
    await shell.locator('#tabs .tab', { hasText: 'Home' }).click();
    const home = await finestraCon(app, 'filo://newtab');
    await expect(shell.locator('#tabs .tab.active')).toContainText('Home');

    await page.evaluate(() => document.getElementById('grosso').click());
    await expect.poll(() => statoDi(shell, 'dietro.bin'), { timeout: 20_000 }).toBe('progressing');
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: 'dietro.bin' })).toBeVisible({ timeout: 15_000 });
    // L'avviso nascerebbe dopo una frazione di secondo: si guarda ben oltre.
    await page.waitForTimeout(2000);
    await expect(avvisoDiVia(shell, 'dietro.bin')).toHaveCount(0);
    expect(await statoDi(shell, 'dietro.bin')).toBe('progressing');
  } finally {
    await srv.close();
  }
});

// #941.2 — «Salva video/audio come…» sceglie la cartella dopo la partenza: a scelta fatta, se i byte scendono ancora,
// lo stesso avviso di via dei link, che porta alla home dove il file avanza.
test('un video grosso salvato dal tasto destro dice che sta scendendo, e porta alla home', async ({ app, shell, openTab, testServer, avvisi }) => {
  await salvaDalMenu({ app, shell, openTab, testServer, avvisi }, { tag: 'video', voce: 'Salva video come', nome: 'filmato-lento.mp4' });
});
test('un audio grosso salvato dal tasto destro dice che sta scendendo, e porta alla home', async ({ app, shell, openTab, testServer, avvisi }) => {
  await salvaDalMenu({ app, shell, openTab, testServer, avvisi }, { tag: 'audio', voce: 'Salva audio come', nome: 'brano-lento.mp3' });
});

async function salvaDalMenu({ app, shell, openTab, testServer, avvisi }, { tag, voce, nome }) {
  test.setTimeout(120_000);
  const srv = await apriServerLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col ${tag}</title></head><body style="padding:40px">
      <${tag} id="m" src="${srv.base}/${nome}" preload="none" controls width="320" height="180" style="display:block;width:320px;height:180px;background:#333"></${tag}></body></html>`);
    await page.locator('#m').click({ button: 'right', position: { x: 20, y: 20 } });
    const menu = menuDi(page);
    await expect(menu.locator('.sn-menu button', { hasText: voce })).toBeVisible();
    const inizio = Date.now();
    await menu.locator('.sn-menu button', { hasText: voce }).click();
    await expect.poll(() => statoDi(shell, nome), { timeout: 20_000 }).toBe('progressing');

    const vista = await avvisi();
    await expect(avvisoDiVia(vista, nome)).toBeVisible({ timeout: 10_000 });
    // L'attesa si misura: dal clic all'avviso, dialogo compreso (nei test la cartella è già scelta).
    console.log(`[941.2] ${tag}: avviso di via dopo ${Date.now() - inizio} ms`);
    expect(await statoDi(shell, nome)).toBe('progressing');
    if (tag === 'video') await vista.locator('.shell-notif').screenshot({ path: join(SHOTS, 'download-941.2-avviso-video.png') });

    await vista.locator('.shell-notif-action', { hasText: 'Vedi nella home' }).click();
    await expect(shell.locator('#tabs .tab.active')).toContainText('Home');
    const home = await finestraCon(app, 'filo://newtab');
    await expect(home.locator('.dash-carta[data-tipo="download"]', { hasText: nome })).toBeVisible({ timeout: 15_000 });

    srv.finisci();
    await expect.poll(() => statoDi(shell, nome), { timeout: 30_000 }).toBe('completed');
  } finally {
    await srv.close();
  }
}

// #941.4 — Il file arriva, o cade, mentre l'avviso di via è ancora a schermo: lo stesso avviso diventa «Scaricato» o
// l'errore con «Riprova», e la pagina non aggiunge il suo messaggio in un altro angolo.
test('un video salvato dal tasto destro che arriva dopo il via lo dice al posto dell’avviso di via', async ({ shell, openTab, testServer, avvisi }) => {
  await fineDopoIlVia({ shell, openTab, testServer, avvisi }, {
    nome: 'filmato-arrivato.mp4', chiudi: (srv) => srv.finisci(), stato: 'completed', fine: 'Scaricato: filmato-arrivato.mp4', azione: 'Apri file',
    foto: 'download-941.4-scaricato-video.png',
  });
});
test('un video salvato dal tasto destro che cade dopo il via lo dice al posto dell’avviso di via', async ({ app, shell, openTab, testServer, avvisi }) => {
  await ripresaSpenta(app);
  await fineDopoIlVia({ shell, openTab, testServer, avvisi }, {
    nome: 'filmato-caduto.mp4', chiudi: (srv) => srv.rompi(), stato: 'interrupted', fine: 'Scaricamento non riuscito: filmato-caduto.mp4', azione: 'Riprova',
  });
});

async function fineDopoIlVia({ shell, openTab, testServer, avvisi }, { nome, chiudi, stato, fine, azione, foto = '' }) {
  test.setTimeout(120_000);
  const srv = await apriServerLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col video</title></head><body style="padding:40px">
      <video id="m" src="${srv.base}/${nome}" preload="none" controls width="320" height="180" style="display:block;width:320px;height:180px;background:#333"></video></body></html>`);
    await page.locator('#m').click({ button: 'right', position: { x: 20, y: 20 } });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, nome)).toBeVisible({ timeout: 20_000 });

    chiudi(srv);
    await expect.poll(() => statoDi(shell, nome), { timeout: 30_000 }).toBe(stato);
    const finito = vista.locator('.shell-notif', { hasText: fine });
    await expect(finito).toBeVisible({ timeout: 8000 });
    await expect(finito.locator('.shell-notif-action', { hasText: azione })).toBeVisible();
    await expect(vista.locator('.shell-notif', { hasText: nome })).toHaveCount(1, { timeout: 1000 });
    if (foto) await vista.locator('.shell-notif').screenshot({ path: join(SHOTS, foto) });
    // La risposta alla pagina arriva subito dopo la fine: un suo «Video salvato» o errore sarebbe già a schermo.
    await page.waitForTimeout(1500);
    await expect(page.locator('.sn-toast')).toHaveCount(0);
  } finally {
    await srv.close();
  }
}

// #941.2 — «Riprova» con la pagina di provenienza prende i byte dal main come un «Salva come…»: anche lì il via si dice.
test('«Riprova» su un file grosso fermato dice di nuovo che è partito', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServerLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col file</title></head><body style="padding:40px">
      <a id="grosso" href="${srv.base}/ripreso.bin">Scarica il file grosso</a></body></html>`);
    await page.locator('#grosso').click();
    await expect.poll(() => statoDi(shell, 'ripreso.bin'), { timeout: 20_000 }).toBe('progressing');
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'ripreso.bin')).toBeVisible({ timeout: 10_000 });
    const id = await shell.evaluate(async () => ((await window.filoShell.downloads.list()).items || []).find((x) => x.filename === 'ripreso.bin').id);
    await shell.evaluate((x) => window.filoShell.downloads.cancel(x), id);
    await expect.poll(() => statoDi(shell, 'ripreso.bin'), { timeout: 20_000 }).toBe('cancelled');
    await expect(avvisoDiVia(vista, 'ripreso.bin')).toHaveCount(0, { timeout: 15_000 });

    await shell.evaluate((x) => window.filoShell.downloads.riprova(x), id);
    await expect.poll(() => statoDi(shell, 'ripreso.bin'), { timeout: 20_000 }).toBe('progressing');
    await expect(avvisoDiVia(vista, 'ripreso.bin')).toBeVisible({ timeout: 10_000 });

    srv.finisci();
    await expect.poll(() => statoDi(shell, 'ripreso.bin'), { timeout: 30_000 }).toBe('completed');
  } finally {
    await srv.close();
  }
});
