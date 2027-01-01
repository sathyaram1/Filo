// #1829 — uno scaricamento chiesto in chat si ferma dove si fermerebbe il clic dell'utente (sito pericoloso o bloccato:
// l'indirizzo, un rimando, la pagina, il link di esportazione) e Filo sa perché; dove il clic darebbe il file, arriva.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';

const PERICOLOSO = 'paypa1.com';
const BLOCCATO = 'example.org';
test.use({ hostInPiu: [PERICOLOSO, BLOCCATO] });

const SCARICA = `const scarica = (nome) => { window.premuto = 1; const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['a,b'], { type: 'text/csv' })); a.download = nome; document.body.appendChild(a); a.click(); };`;

async function sito() {
  const visti = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const verso = `http://${u.searchParams.get('verso')}:${srv.address().port}/f/estratto.csv`;
    const pagina = (corpo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${corpo}`); };
    visti.push(`${String(req.headers.host).split(':')[0]}${u.pathname}`);
    if (u.pathname === '/f/estratto.csv') {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="estratto.csv"' });
      res.end('a,b\n1,2\n');
    } else if (u.pathname === '/rapporto') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Disposition': 'attachment; filename="rapporto.html"' });
      res.end('<!doctype html><title>Rapporto</title>');
    } else if (u.pathname === '/rimando') {
      res.writeHead(302, { Location: verso });
      res.end();
    } else if (u.pathname === '/muto') {
      // Accetta la richiesta e non risponde mai.
    } else if (u.pathname === '/lento') {
      // Il file comincia, ma i byte non arrivano: c'è il tempo di annullarlo.
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="lento.csv"', 'Content-Length': 9000000 });
      res.flushHeaders();
    } else if (u.pathname === '/link') pagina(`<a id="e" href="${verso}">Esporta CSV</a>`);
    else if (u.pathname === '/azione') {
      pagina(`<a id="e" href="/ripiego">Esporta CSV</a><script>${SCARICA} document.getElementById('e').onclick = (ev) => { ev.preventDefault(); scarica('mazzo.csv'); };</script>`);
    } else if (u.pathname === '/da-sola') pagina(`<script>${SCARICA} scarica('da-sola.csv');</script>`);
    else pagina(`<button id="e" onclick="scarica('mazzo.csv')">Esporta CSV</button><script>${SCARICA}</script>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const porta = srv.address().port;
  return { visti, su: (host, p) => `http://${host}:${porta}${p}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}

const PULITO = 'sito-pubblico.test';
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const arrivati = async (shell) => (await voci(shell)).filter((v) => v.state === 'completed').map((v) => v.filename);
const esito = (app) => app.evaluate(() => {
  const m = (globalThis.__chatFinta_calls || []).flat().find((x) => x.role === 'tool' && x.tool_call_id === 'd1');
  return m ? JSON.stringify(m.content) : '';
});

/** Chiede in chat lo scaricamento e torna ciò che il modello ne sente. `intanto`: cosa succede mentre la chat aspetta. */
async function chiediFile(app, args, intanto = null) {
  await modelloFinto(app, [
    { toolCalls: [{ id: 'p1', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) },
      { id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify(args) }] },
    { text: 'Ho finito.' },
  ]);
  const page = await home(app);
  await chiedi(page, args.pulsante ? `scaricami l'esportazione csv della pagina che ho aperto (${args.url})` : `scaricami ${args.url}`);
  if (intanto) await intanto();
  await expect.poll(() => esito(app), { timeout: 40_000 }).not.toBe('');
  return esito(app);
}

async function conSito(app, shell, fai) {
  const s = await sito();
  try {
    await shell.evaluate((h) => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: true, useAdblockLists: false, blacklist: [h] } } } }), BLOCCATO);
    await fai(s);
  } finally { await ripristina(app); await s.chiudi(); }
}

const MOTIVI = [['bloccato dall\'utente', BLOCCATO, 'nella lista dei siti bloccati dell\'utente'], ['pericoloso', PERICOLOSO, 'riconosce come pericoloso']];
for (const [come, host, motivo] of MOTIVI) {
  for (const [strada, prepara] of [
    ['il suo indirizzo', (s) => ({ url: s.su(host, '/f/estratto.csv') })],
    ['un indirizzo buono che ci rimanda', (s) => ({ url: s.su(PULITO, `/rimando?verso=${host}`) })],
    ['il link di esportazione di una pagina buona', (s) => ({ url: s.su(PULITO, `/link?verso=${host}`), pulsante: 'Esporta CSV' })],
  ]) {
    test(`da un sito ${come} il file non arriva e Filo dice perché: ${strada}`, async ({ app, shell, openTab }) => {
      test.setTimeout(90_000);
      await conSito(app, shell, async (s) => {
        const args = prepara(s);
        if (args.pulsante) await expect((await openTab(args.url)).locator('#e')).toBeVisible({ timeout: 15_000 });
        const detto = await chiediFile(app, args);
        expect(detto).toContain(`NON scaricato: ${host}`);
        expect(detto).toContain(motivo);
        expect(detto).not.toContain('[object');
        expect(await voci(shell)).toEqual([]);
        if (!args.url.includes('/rimando')) expect(s.visti.filter((v) => v.includes('/f/')), 'il sito non è stato contattato').toEqual([]);
      });
    });
  }
}

test('in una pagina coperta dall\'avviso del sito pericoloso il pulsante di esportazione non si preme', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, shell, async (s) => {
    const url = s.su(PERICOLOSO, '/mazzo');
    const scheda = await openTab(url);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.sbAvviso && t.sbAvviso.level === 'pericoloso'))), { timeout: 15_000 }).toBe(true);
    const detto = await chiediFile(app, { url, pulsante: 'Esporta CSV' });
    expect(detto).toContain('riconosce come pericoloso');
    expect(detto).not.toContain('[object');
    expect(await scheda.evaluate(() => window.premuto || 0)).toBe(0);
    expect(await voci(shell)).toEqual([]);
  });
});

test('«Esporta CSV» è un link con la sua azione e un indirizzo di ripiego: arriva il file del clic, non il ripiego', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, shell, async (s) => {
    const url = s.su(PULITO, '/azione');
    const scheda = await openTab(url);
    await expect(scheda.locator('#e')).toBeVisible({ timeout: 15_000 });
    expect(await chiediFile(app, { url, pulsante: 'Esporta CSV' })).toContain('Scaricamento partito');
    await expect.poll(() => arrivati(shell), { timeout: 10_000 }).toEqual(['mazzo.csv']);
    expect(scheda.url()).toBe(url);
  });
});

test('un rapporto .html che il sito manda come allegato arriva nei Download', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await conSito(app, shell, async (s) => {
    expect(await chiediFile(app, { url: s.su(PULITO, '/rapporto') })).toContain('Scaricamento partito');
    await expect.poll(() => arrivati(shell), { timeout: 10_000 }).toEqual(['rapporto.html']);
  });
});

test('un sito che non risponde in tempo: Filo dice che il file non è arrivato, non che è partito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await conSito(app, shell, async (s) => {
    const detto = await chiediFile(app, { url: s.su(PULITO, '/muto') });
    expect(detto).toContain('NON scaricato: il sito non ha risposto entro 20 secondi');
  });
});

test('annullato mentre la chat aspetta: Filo dice che è stato annullato, non che è partito', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await conSito(app, shell, async (s) => {
    const url = s.su(PULITO, '/lento');
    const detto = await chiediFile(app, { url }, async () => {
      let id = '';
      await expect.poll(async () => { id = ((await voci(shell)).find((v) => v.url === url) || {}).id || ''; return id; }, { timeout: 20_000, intervals: [50] }).not.toBe('');
      await shell.evaluate((x) => window.filoShell.downloads.cancel(x), id);
    });
    expect(detto).toContain('NON scaricato: lo scaricamento è stato annullato');
  });
});

test('un sito che ha già scaricato un file da solo: il file chiesto aspetta la risposta dell\'utente, e Filo lo dice', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, shell, async (s) => {
    await openTab(s.su(PULITO, '/da-sola'));
    await expect.poll(() => arrivati(shell), { timeout: 15_000 }).toEqual(['da-sola.csv']);
    const detto = await chiediFile(app, { url: s.su(PULITO, '/f/estratto.csv') });
    expect(detto).toContain('aspetta la risposta dell\'utente alla domanda sul sito che scarica più file');
    expect(await arrivati(shell)).toEqual(['da-sola.csv']);
  });
});
