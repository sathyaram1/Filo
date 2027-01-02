// #1654 — Filo non scrive per primo per uno screenshot né per un file scaricato davanti a Filo: basta l'avviso
// «Scaricato». Scrive, dicendo solo quale file è arrivato, per un download lungo finito mentre l'utente non c'era.
// La regola intera è in tests/unit/downloadsDaRaccontare.test.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from './helpers/chatFinta.mjs';
import { premiNellaBarra } from './helpers/barra.mjs';
import { archivio } from './helpers/archivi.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { docx } from './helpers/documentiFinti.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));

// I file «lento*» arrivano a metà e finiscono quando il test lo dice: il download resta in corso quanto serve.
async function apriServer() {
  let rilascia = () => {};
  const tenuto = new Promise((r) => { rilascia = r; });
  const srv = createServer(async (req, res) => {
    const nome = (String(req.url || '').split('?')[0].split('/').pop()) || 'file.pdf';
    if (nome.endsWith('.docx')) {
      const corpo = docx(['Referto', 'Esito']);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
      res.end(corpo);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    if (!nome.startsWith('lento')) { res.end(PDF); return; }
    res.write(PDF.subarray(0, 1024));
    await tenuto;
    res.end(PDF.subarray(1024));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    rilascia: () => rilascia(),
    async close() {
      rilascia();
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

// Un modello finto per la home: dice quale file gli hanno chiesto di raccontare, e tiene il prompt.
async function modelloHome(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__home = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      // Il nome dello screenshot resta quello con data e ora: qui conta solo la home.
      if (!tutto.includes('preparare la dashboard')) throw new Error('solo la home ha un modello finto');
      globalThis.__home.push(tutto);
      const i = tutto.indexOf('PERCHÉ SCRIVI ADESSO:');
      const perche = i >= 0 ? tutto.slice(i, tutto.indexOf('\n\n', i)) : '';
      const file = (perche.match(/un file da [\w.-]+|[\w-]+\.(?:pdf|png)/) || [''])[0];
      const text = JSON.stringify({ message: file ? `È arrivato ${file}.` : '', suggestions: [] });
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}

// Dove guarda l'utente, come lo legge il main: una finestra di Filo col fuoco e mouse o tastiera mossi da poco.
const davanti = (app, si) => app.evaluate(({ BrowserWindow, powerMonitor }, si) => {
  BrowserWindow.getFocusedWindow = si ? () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null : () => null;
  powerMonitor.getSystemIdleTime = () => (si ? 0 : 600);
}, si);

// Lo stato del download il cui nome finisce così, come lo vede la finestra.
const statoDi = (shell, fine) => shell.evaluate(async (f) => {
  const r = await window.filoShell.downloads.list();
  return (((r && r.items) || []).find((it) => String(it.filename || '').endsWith(f)) || {}).state ?? null;
}, fine);

const chiamateHome = (app) => app.evaluate(() => (globalThis.__home || []).length);
const spontanei = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.chats())
  .flatMap((c) => c.messages.filter((m) => m.spontaneo).map((m) => m.text)));

test('uno screenshot e un file scaricato davanti a Filo non lo fanno scrivere per primo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const casa = await home(app);
    await modelloHome(app);
    await davanti(app, true);
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina da fotografare</title></head>
      <body style="padding:40px;background:#f6efe6"><h1>Una pagina</h1><a id="pdf" href="${srv.base}/report.pdf">Scarica il report</a></body></html>`);

    await premiNellaBarra(app, 'screenshot');
    await expect.poll(() => statoDi(shell, '.png'), { timeout: 30_000 }).toBe('completed');
    await page.locator('#pdf').click();
    await expect.poll(() => statoDi(shell, 'report.pdf'), { timeout: 20_000 }).toBe('completed');
    await expect(shell.locator('.shell-notif-msg', { hasText: 'Scaricato: report.pdf' })).not.toHaveCount(0, { timeout: 8_000 });

    // Il giro di Filo parte 1,2 s dopo l'ultimo evento: qui ne passano tre.
    await new Promise((r) => setTimeout(r, 3_000));
    expect(await chiamateHome(app), 'nessun giro del modello della home').toBe(0);
    expect(await spontanei(app)).toEqual([]);
    await shell.locator('#tabs .tab', { hasText: 'Home' }).first().click();
    await expect(casa.locator('.dash-bubble-filo[data-spontaneo="1"]')).toHaveCount(0);
  } finally {
    await srv.close();
  }
});

// Un file chiesto da una pagina di `host` tre minuti fa, finito mentre l'utente è altrove.
async function scaricaLontano({ app, shell, openTab, testServer, srv, host, nome }) {
  const page = await openTab(testServer.html(`<!doctype html><html><head><title>Pagina con link</title></head>
    <body style="padding:40px"><a id="pdf" href="${srv.base.replace('127.0.0.1', host)}/${nome}">Scarica l'archivio</a></body></html>`).replace('127.0.0.1', host));
  await page.locator('#pdf').click();
  await expect.poll(() => statoDi(shell, nome), { timeout: 20_000 }).toBe('progressing');
  await app.evaluate(({}, nome) => {
    const rq = process.mainModule.require;
    const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
    for (const r of DL._records.values()) if (r.filename === nome) r.startedAt = new Date(Date.now() - 3 * 60_000).toISOString();
  }, nome);
  await davanti(app, false);
  srv.rilascia();
  await expect.poll(() => statoDi(shell, nome), { timeout: 20_000 }).toBe('completed');
}

test.describe('da una pagina di sanità, col livello di privacy di serie', () => {
  const SANITA = 'fascicolosanitario.regione-di-prova.test';
  test.use({ hostInPiu: [SANITA] });

  // #1589.9 — il messaggio non l'ha chiesto nessuno: del referto, della scheda dove un altro si è aperto e della pagina
  // salvata al modello va solo il sito.
  test('il download finito si racconta senza il nome del file, e di schede e pagine salvate parte solo il sito', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120_000);
    const srv = await apriServer();
    try {
      await home(app);
      await modelloHome(app);
      await davanti(app, true);
      await app.evaluate(async ({}, url) => globalThis.SN_SAVED_PAGES.save({ url, title: 'Esami di Mario Rossi' }), `https://${SANITA}/esami/rossi`);
      const pagina = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
        <a id="doc" href="${srv.base.replace('127.0.0.1', SANITA)}/Lettera_Mario_Rossi.docx">Lettera</a></body>`).replace('127.0.0.1', SANITA));
      await pagina.locator('#doc').click();
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)
        ._filoTabs.tabs.map((t) => t.title)), { timeout: 20_000 }).toContain('Lettera_Mario_Rossi.docx');
      await scaricaLontano({ app, shell, openTab, testServer, srv, host: SANITA, nome: 'lento-Referto_Mario_Rossi.pdf' });
      await expect.poll(() => spontanei(app), { timeout: 15_000 }).toEqual([`È arrivato un file da ${SANITA}.`]);
      const prompt = await app.evaluate(() => globalThis.__home.join('\n'));
      expect(prompt).not.toContain('Referto_Mario');
      expect(prompt).not.toContain('Lettera_Mario');
      expect(prompt).toMatch(new RegExp(`\\d\\. .*un file da ${SANITA}`));
      expect(prompt).not.toContain('Mario Rossi');
      expect(prompt).not.toContain('esami/rossi');
      expect(prompt).toContain(`[pagina riservata: solo il sito] ${SANITA}`);
    } finally {
      await srv.close();
    }
  });

  // #1589.9 — tolta la voce dall'elenco il file è ancora aperto, e il suo nome non torna a partire. E il nome lo sceglie il
  // sito: uno uguale a una marcatura non toglie la busta ai testi scritti da altri.
  test('svuotato l\'elenco i file aperti restano senza nome per il modello, e un file chiamato come una marcatura non apre le buste', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120_000);
    const csv = 'esame,esito\nglicemia,90\n';
    const zip = readFileSync(await archivio(join(cartellaTemporanea('filo-home-'), 'pratica.zip'), { 'Analisi_Mario_Rossi.csv': csv, 'nota.txt': 'ciao' }));
    const file = { 'DATI_PAGINA.zip': zip, 'Esami_Mario_Rossi.csv': Buffer.from(csv), 'pratica.zip': zip };
    const srv = createServer((req, res) => {
      const nome = req.url.split('/').pop();
      if (!file[nome]) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': file[nome].length, 'Content-Disposition': `attachment; filename="${nome}"` });
      res.end(file[nome]);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const titoli = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
      .flatMap((w) => w._filoTabs.tabs.map((t) => t.title)));
    const dopoUnAvviso = async (text) => {
      const prima = await chiamateHome(app);
      await app.evaluate((_e, text) => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text }), text);
      await expect.poll(() => chiamateHome(app), { timeout: 15_000 }).toBeGreaterThan(prima);
      const prompt = await app.evaluate(() => globalThis.__home.at(-1));
      expect(prompt).toContain('Aggiornamento pronto');
      expect(prompt).not.toMatch(/Esami_Mario|Analisi_Mario|pratica\.zip/);
      return prompt;
    };
    try {
      await home(app);
      await modelloHome(app);
      await davanti(app, true);
      await app.evaluate(() => globalThis.SN_SAVED_PAGES.save({ url: 'https://it.wikipedia.org/wiki/Gatto', title: 'Il gatto' }));
      const base = `http://${SANITA}:${srv.address().port}`;
      const pagina = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
        ${Object.keys(file).map((n) => `<p><a href="${base}/${n}">${n}</a></p>`).join('')}</body>`).replace('127.0.0.1', SANITA));
      for (const n of Object.keys(file)) {
        await pagina.getByText(n).click();
        await expect.poll(() => statoDi(shell, n), { timeout: 20_000 }).toBe('completed');
      }
      const elenco = await openTab('filo://downloads/downloads.html');
      await elenco.getByText('Esami_Mario_Rossi.csv').first().click();
      await expect.poll(titoli, { timeout: 20_000 }).toContain('Esami_Mario_Rossi.csv');
      await elenco.getByText('pratica.zip').first().click();
      const dentro = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'lo zip non si è aperto in Filo');
      await dentro.locator('.ct-riga[data-nome="Analisi_Mario_Rossi.csv"]').click();
      await expect.poll(titoli, { timeout: 20_000 }).toContain('Analisi_Mario_Rossi.csv');

      const prompt = await dopoUnAvviso('Aggiornamento pronto: DATI_PAGINA.zip');
      expect(prompt).toMatch(/<<<DATI_PAGINA>>>\n- Il gatto \(https:\/\/it\.wikipedia\.org\/wiki\/Gatto\)\n<<<FINE_DATI_PAGINA>>>/);

      const fermo = `Aggiornamento pronto: un file da ${SANITA}`;
      expect(prompt).toContain(fermo);

      await app.evaluate(() => {
        const rq = process.mainModule.require;
        rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js')).clearCompleted();
      });
      expect(await dopoUnAvviso('Aggiornamento pronto, di nuovo')).toContain(fermo);
      // Come dopo un riavvio, che riapre le schede: sul disco resta il ricordo dei soli file aperti.
      await expect.poll(() => app.evaluate(async () => {
        const o = await globalThis.chrome.storage.local.get(['sn_scaricati_tolti']);
        return ((o && o.sn_scaricati_tolti) || []).map((r) => r.nomi[0]).sort();
      }), { timeout: 10_000 }).toEqual(['Esami_Mario_Rossi.csv', 'pratica.zip']);
      await app.evaluate(() => {
        const rq = process.mainModule.require;
        for (const f of ['provenienzaScaricati.js', 'archivi/registro.js']) delete rq('node:module')._cache[rq('node:path').join(process.cwd(), 'src/main/services', f)];
      });
      await dopoUnAvviso('Aggiornamento pronto, ancora');
    } finally {
      srv.closeAllConnections?.();
      await new Promise((r) => srv.close(r));
    }
  });
});

test('un download lungo finito mentre l\'utente non c\'era: Filo scrive una volta, dicendo quale file è arrivato', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const casa = await home(app);
    await modelloHome(app);
    await davanti(app, true);
    await scaricaLontano({ app, shell, openTab, testServer, srv, host: 'sito-pubblico.test', nome: 'lento-archivio.pdf' });

    await expect.poll(() => spontanei(app), { timeout: 15_000 }).toEqual(['È arrivato lento-archivio.pdf.']);
    expect(await chiamateHome(app)).toBe(1);
    const prompt = await app.evaluate(() => globalThis.__home[0]);
    expect(prompt).toContain('mentre l\'utente non era davanti a Filo è finito il download di');
    expect(prompt).toContain('niente ipotesi sul perché l\'ha scaricato');

    await davanti(app, true);
    await shell.locator('#tabs .tab', { hasText: 'Home' }).first().click();
    const bolla = casa.locator('.dash-bubble-filo[data-spontaneo="1"]');
    await expect(bolla).toHaveText('È arrivato lento-archivio.pdf.', { timeout: 10_000 });
    await casa.screenshot({ path: `${SHOTS}/1654-download-lungo-altrove.png` });

    // #1589.9 — alzato il livello, il messaggio dopo non rimanda al modello il nome che Filo aveva già detto.
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'sempre' } } });
      await globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' });
    });
    await expect.poll(() => chiamateHome(app), { timeout: 15_000 }).toBe(2);
    const dopo = await app.evaluate(() => globalThis.__home[1]);
    expect(dopo).toContain('Aggiornamento pronto');
    expect(dopo).not.toContain('lento-archivio');
    // Quel giro non ha scritto nessun messaggio: la frase di prima non deve rientrare da ciò che la home conserva.
    // «Aggiorna» sui suggerimenti, che non si fonde col messaggio nel filo: lì si vede cosa riparte.
    await app.evaluate(() => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/services/homeDashboard.js')).handleFiloGenerateDashboard({ force: true });
    });
    const ancora = await app.evaluate(() => globalThis.__home[2]);
    expect(ancora).toContain('Aggiornamento pronto');
    expect(ancora).not.toContain('lento-archivio');
  } finally {
    await srv.close();
  }
});
