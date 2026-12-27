// I PDF che un sito mostra, crea o dà in risposta a un modulo finiscono nel lettore di Filo, e ci restano (#3490).
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect, argomentiScala, aspettaFinestraDelleSchede, chiudiApp } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { pdf } from './helpers/documentiFinti.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { finestraASchermo, sulloSchermo, clic } from './helpers/gestiVeri.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const CREA = "fetch('/bolletta.pdf').then(r=>r.blob()).then(b=>window.URL.createObjectURL(b))";

async function sito(app, corpo) {
  await home(app);
  const file = pdf([['Totale da pagare 95,40 EUR']], {}, { titolo: 'Bolletta luce di marzo' });
  const server = createServer((req, res) => {
    if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end(`<title>Area clienti</title>${corpo}`); return; }
    if (req.url === '/certificato' && req.method !== 'POST') { res.statusCode = 405; res.end('solo dal modulo'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': file.length }); res.end(file);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const id = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u), base);
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (x) => x.url().startsWith(base)))).toBe(true);
  return { pagina, base, chiudi: () => { server.close(); server.closeAllConnections(); } };
}

const schedaDavanti = (app, fai = '') => app.evaluate(({ BrowserWindow }, cosa) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  if (cosa) tm[cosa](tm.activeId);
  return { id: tm.activeId, url: tm.tabs.find((t) => t.id === tm.activeId).url };
}, fai);

const siLegge = (app) => expect.poll(async () => {
  const p = await paginaDellaScheda(app, (await schedaDavanti(app)).id, (x) => x.url().startsWith('filo://pdf/'));
  return p ? p.locator('.textLayer').first().textContent({ timeout: 500 }).catch(() => '') : '';
}, { timeout: 15_000, message: 'il PDF non si legge nel lettore' }).toContain('Totale da pagare');

test('un PDF creato dalla pagina o dato da un modulo si apre nel lettore, regge Ricarica e Indietro torna al sito', async ({ app }) => {
  test.setTimeout(120_000);
  const { pagina, base, chiudi } = await sito(app, `<button id="qui" onclick="${CREA}.then(u=>{location.href=u})">Qui</button>
    <button id="nuova" onclick="${CREA}.then(u=>window.open(u))">Nuova</button><form method="post" action="/certificato"><button id="modulo">Certificato</button></form>`);
  try {
    await pagina.locator('#nuova').click();
    await siLegge(app);
    await schedaDavanti(app, 'closeTab');
    await expect.poll(async () => (await schedaDavanti(app)).url).toBe(base);
    for (const tasto of ['#qui', '#modulo']) {
      const sullaPagina = await paginaDellaScheda(app, (await schedaDavanti(app)).id, (x) => x.url().startsWith(base));
      await sullaPagina.locator(tasto).click();
      await siLegge(app);
      await schedaDavanti(app, 'reload');
      await new Promise((r) => setTimeout(r, 1_500));
      await siLegge(app);
      await schedaDavanti(app, 'goBack');
      await expect.poll(async () => (await schedaDavanti(app)).url).toBe(base);
      await expect.poll(async () => Boolean(await paginaDellaScheda(app, (await schedaDavanti(app)).id, (x) => x.url() === base))).toBe(true);
    }
  } finally { chiudi(); }
});

// Gli oggetti cambiano lunghezza: chi legge il file rifà la sua tabella.
const conCollegamenti = () => Buffer.from(pdf([['Vedi allegato B'], ['Capitolo due'], ['Capitolo tre']]).toString('latin1')
  .replace('/Type /Catalog', '/Type /Catalog /Dests << /capitolo3 [8 0 R /XYZ 0 842 0] >>')
  .replace('/MediaBox', '/Annots [<< /Type /Annot /Subtype /Link /Rect [40 780 300 820] /Border [0 0 0] /A << /S /URI /URI (B.pdf) >> >>] /MediaBox'), 'latin1');

test('un punto con nome si apre lì, e un collegamento a un altro PDF accanto lo apre, sul web e sul computer', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  const cartella = cartellaTemporanea('lettore-');
  writeFileSync(join(cartella, 'contratto.pdf'), conCollegamenti());
  writeFileSync(join(cartella, 'B.pdf'), pdf([['Totale da pagare']]));
  const server = createServer((req, res) => { res.setHeader('Content-Type', 'application/pdf'); res.end(req.url === '/gara/B.pdf' ? pdf([['Totale da pagare']]) : conCollegamenti()); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/gara`;
  const apri = async (u) => {
    await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: x }, { confirmed: true, parole: `apri ${x}` }), u);
    let p = null;
    await expect.poll(async () => {
      const t = await schedaDavanti(app);
      return t.url.includes('contratto.pdf') && Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
    }, { timeout: 15_000 }).toBe(true);
    return p;
  };
  try {
    await expect((await apri(`${base}/contratto.pdf#nameddest=capitolo3`)).locator('#numero')).toHaveText('3 di 3', { timeout: 10_000 });
    await schedaDavanti(app, 'closeTab');
    for (const dove of [`${base}/contratto.pdf#page=1`, join(cartella, 'contratto.pdf')]) {
      await (await apri(dove)).locator('.annotationLayer a').first().click({ timeout: 10_000 });
      await expect.poll(async () => (await schedaDavanti(app)).url, { timeout: 10_000 }).toContain('B.pdf');
      await siLegge(app);
    }
  } finally { server.close(); server.closeAllConnections(); }
});

// I nomi delle voci di tutti i menu del tasto destro aperti adesso: una voce doppia sono due menu insieme.
const menuAperti = (app) => app.windows().filter((w) => /^(data:|filo:\/\/menu)/.test(w.url()));
const vociDelMenu = async (app) => (await Promise.all(menuAperti(app).map((w) => w.evaluate(() => [...document.querySelectorAll('button')]
  .map((b) => b.getAttribute('aria-label') || b.textContent.trim())).catch(() => [])))).flat();
const quante = async (app, voce) => (await vociDelMenu(app)).filter((v) => v === voce).length;

async function destroSulPdf(app, pagina, sel) {
  await finestraASchermo(app);
  await expect.poll(() => pagina.frames().length, { timeout: 15_000 }).toBeGreaterThan(sel === 'body' ? 2 : 3);
  await pagina.waitForTimeout(1_500);
  const q = await sulloSchermo(app, pagina, pagina, sel);
  return async (volta) => {
    clic({ x: q.x + 60, y: q.y + 40 }, 60, 3);
    await pagina.waitForTimeout(1_200);
    expect(await quante(app, 'Chiedi a Filo'), `${volta}: un menu, e uno solo`).toBe(1);
  };
}

const DENTRO = {
  'creato dalla pagina': `<iframe id="r" width="700" height="400"></iframe><script>${CREA}.then(u=>{r.src=u})</script>`,
  'scritto nella pagina': `<iframe id="r" width="700" height="400" src="data:application/pdf;base64,${pdf([['Totale da pagare']]).toString('base64')}"></iframe>`,
  'di una pagina del computer': null,
};
for (const [quale, corpo] of Object.entries(DENTRO)) {
  test(`il tasto destro su un PDF in un riquadro, ${quale}, dà un menu solo e «Apri nel lettore» lo apre`, async ({ app }) => {
    test.setTimeout(90_000);
    let pagina = null;
    let chiudi = () => {};
    if (corpo) ({ pagina, chiudi } = await sito(app, corpo));
    else {
      await home(app);
      const cartella = cartellaTemporanea('pagina-');
      writeFileSync(join(cartella, 'b.pdf'), pdf([['Totale da pagare']]));
      writeFileSync(join(cartella, 'area.html'), '<title>Area</title><iframe id="r" src="b.pdf" width="700" height="400"></iframe>');
      await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), join(cartella, 'area.html'));
      await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, (await schedaDavanti(app)).id, (x) => x.url().includes('area.html')))).toBe(true);
    }
    try {
      const destro = await destroSulPdf(app, pagina, '#r');
      for (const volta of ['primo clic', 'secondo clic']) {
        await destro(volta);
        expect(await quante(app, 'Apri nel lettore'), volta).toBe(1);
      }
      await app.windows().find((w) => w.url().startsWith('filo://menu')).locator('button[aria-label="Apri nel lettore"]').click({ timeout: 5_000 });
      await siLegge(app);
    } finally { chiudi(); }
  });
}

test('a lettore spento il PDF a tutta scheda tiene il menu di Filo', async ({ app, openTab, shell }) => {
  test.setTimeout(90_000);
  const { base, chiudi } = await sito(app, '');
  try {
    const pref = await openTab('filo://preferences/preferences.html');
    await pref.locator('#lettorePdfAttivo').evaluate((e) => { if (e.checked) e.click(); });
    await expect.poll(() => app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => JSON.stringify(s.lettorePdf || '')))).toContain('false');
    const { id } = await shell.evaluate((u) => window.filoShell.tabs.open(u), `${base}b.pdf`);
    let pagina = null;
    await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (x) => x.url().endsWith('/b.pdf')))).toBe(true);
    await (await destroSulPdf(app, pagina, 'body'))('sul foglio');
  } finally { chiudi(); }
});

test('un PDF che la pagina apre e libera subito si legge, e si chiama come il titolo del documento', async ({ app }) => {
  test.setTimeout(90_000);
  const { pagina, chiudi } = await sito(app, `<button id="qui" onclick="${CREA}.then(u=>{location.href=u;window.URL.revokeObjectURL(u)})">Qui</button>
    <button id="nuova" onclick="${CREA}.then(u=>{window.open(u);window.URL.revokeObjectURL(u)})">Nuova</button>`);
  const nome = () => app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.tabs.find((t) => t.id === tm.activeId).title; });
  try {
    await pagina.locator('#nuova').click();
    await siLegge(app);
    await expect.poll(nome).toBe('Bolletta luce di marzo.pdf');
    await schedaDavanti(app, 'closeTab');
    await pagina.locator('#qui').click();
    await siLegge(app);
  } finally { chiudi(); }
});

test('un PDF creato dalla pagina, ritrovato all\'avvio, si legge ancora', async () => {
  test.setTimeout(120_000);
  const dati = cartellaTemporanea('filo-riavvio-');
  const lancia = async () => {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: process.cwd(), env: { ...process.env, FILO_USER_DATA: dati, FILO_TEST_ACCOLTO: '1', FILO_DOWNLOAD_DIR: join(dati, 'downloads'), NODE_ENV: 'test' } });
    await aspettaFinestraDelleSchede(app);
    return app;
  };
  let app = await lancia();
  let chiudi = () => {};
  try {
    const s = await sito(app, `<button id="nuova" onclick="${CREA}.then(u=>window.open(u))">Nuova</button>`);
    chiudi = s.chiudi;
    await s.pagina.locator('#nuova').click();
    await siLegge(app);
    // Le schede aperte si scrivono poco dopo l'ultimo cambio.
    await new Promise((r) => setTimeout(r, 2_500));
  } finally { await chiudiApp(app); }
  app = await lancia();
  try {
    await expect.poll(async () => (await schedaDavanti(app).catch(() => ({ url: '' }))).url, { timeout: 15_000 }).toContain('blob:');
    await expect.poll(async () => {
      const p = await paginaDellaScheda(app, (await schedaDavanti(app)).id);
      return p ? p.locator('body').innerText({ timeout: 1_000 }).catch(() => '') : '';
    }, { timeout: 15_000, message: 'la scheda resta bianca e muta' }).toContain('Totale da pagare');
  } finally { await chiudiApp(app); chiudi(); }
});
