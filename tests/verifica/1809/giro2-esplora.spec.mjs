// Verifica #1809, giro 2: esplorazione dell'intero pacchetto (travestito su dominio giovane, dati in chiaro, Continua).
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const BIN = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);
const PULSANTE = 'style="display:inline-block;padding:24px;font-size:20px"';
const MODULO = (azione, extra = '') => `<title>Accedi</title><form id="f" action="${azione}" method="post">`
  + `<input name="utente" value="io"><input type="password" name="pw" value="segreta">${extra}<button id="entra">Entra</button></form>`;

// pagine: { 'host/percorso': html | { corpo, tipo, headers } }; un .exe che non c'è scende come allegato. Le richieste
// arrivate (con schema) finiscono in __viste. `gsb` (set di host) fa dire alla lista nera che il sito è pericoloso.
async function servi(app, pagine, { eta = {}, ritardo = 0, llm = null, partizione = null } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, bin, ritardo, llm, partizione }) => {
    globalThis.__sbEta = [];
    globalThis.__viste = globalThis.__viste || [];
    globalThis.__gsb = globalThis.__gsb || new Set();
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      globalThis.__viste.push(req.method + ' ' + req.url);
      const p = pg[u.hostname + u.pathname];
      if (typeof p === 'string') return new Response(p, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (p && typeof p === 'object') return new Response(p.stato === 302 ? null : (p.corpo ?? ''), { status: p.stato || 200, headers: { 'content-type': p.tipo || 'text/html; charset=utf-8', ...(p.headers || {}) } });
      if (/\.exe$/i.test(u.pathname)) {
        const nome = decodeURIComponent(u.pathname.split('/').pop());
        return new Response(bin, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${nome}"` } });
      }
      if (nostri.has(u.hostname)) return new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } });
      return globalThis.__reteChiusa.resto(req);
    };
    const sessioni = [session.defaultSession];
    if (partizione) sessioni.push(session.fromPartition(partizione));
    for (const ses of sessioni) for (const s of ['http', 'https']) {
      try { ses.protocol.unhandle(s); } catch (_) {}
      ses.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: async (url) => { try { return { listed: globalThis.__gsb.has(new URL(String(url && (url.url || url))).hostname), category: 'malware' }; } catch (_) { return { listed: false }; } },
      ct: null, sandbox: null,
      rdap: async (reg) => {
        globalThis.__sbEta.push(reg);
        if (ritardo) await new Promise((r) => setTimeout(r, ritardo));
        return reg in eta ? eta[reg] : null;
      },
      llm: async () => (llm ? { suspicious: true, reason: llm } : { suspicious: false, reason: null }),
    });
  }, { pg: pagine, eta, bin: BIN, ritardo, llm, partizione });
}

const avvisiAperti = (app) => app.evaluate(({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    const m = t.sbAvviso && t.sbAvviso.message;
    if (m) out.push({ url: t.sbAvviso.url, qui, level: t.sbAvviso.level, title: m.title, body: m.body });
  }
  return out;
});
const livelloSchedaDi = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    if (qui === h) return { level: t.sbLevel || 'safe', title: t.sbAvviso?.message?.title || '' };
  }
  return { level: 'nessuna scheda', title: '' };
}, host);
const avvisoPer = async (app, re) => (await avvisiAperti(app)).find((x) => re.test(x.url) || re.test(x.qui)) || null;
const scaricamenti = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const scaricato = async (shell, nome) => (await scaricamenti(shell)).some((it) => it.filename === nome);

async function vistaAvviso(app, ms = 8000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avviso-sito.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la vista dell\'avviso non è nata');
}
const fermo = (ms) => new Promise((r) => setTimeout(r, ms));
const chiediAFilo = (home, u) => home.evaluate((x) => new Promise((ok) => chrome.runtime.sendMessage(
  { type: 'filo_run_action', action: { type: 'NAVIGA', url: x }, parole: ['aprimi la fattura'] }, ok)), u);

// ---- #814.13: travestito su dominio giovane ----

test('A1 chiesto a Filo, dominio di 2 giorni: pericoloso, Continua senza confermo non scarica, con confermo sì', async ({ app, shell, openTab }) => {
  await servi(app, { 'fatture-nuove.it/': '<p>x</p>' }, { eta: { 'fatture-nuove.it': 2 } });
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-nuove.it/scarica/fattura.pdf.exe';
  await chiediAFilo(home, url);
  await expect.poll(async () => (await avvisoPer(app, /fatture-nuove/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
  const avviso = await vistaAvviso(app);
  await expect(avviso.locator('#conferma')).toBeVisible({ timeout: 6000 });
  await avviso.locator('#avanti').click({ force: true }).catch(() => {});
  await fermo(2500);
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
  await avviso.locator('#parola').fill('confermo');
  await avviso.locator('#avanti').click();
  await expect.poll(() => scaricato(shell, 'fattura.pdf.exe'), { timeout: 15000 }).toBe(true);
});

test('A2 indirizzo scritto nella barra della scheda, dominio di 2 giorni: pericoloso', async ({ app, shell, openTab }) => {
  await servi(app, { 'scritto-giovane.it/': '<p>Home</p>' }, { eta: { 'scritto-giovane.it': 2 } });
  await openTab('https://scritto-giovane.it/');
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId);
  await shell.evaluate(([i, u]) => window.filoShell.tabs.navigate(i, u), [id, 'https://scritto-giovane.it/doc/fattura.pdf.exe']);
  await expect.poll(async () => (await avvisoPer(app, /fattura\.pdf\.exe/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
});

test('A3 indirizzo scritto nella barra della home, dominio di 2 giorni: pericoloso', async ({ app, openTab }) => {
  await servi(app, { 'home-giovane.it/': '<p>Home</p>' }, { eta: { 'home-giovane.it': 2 } });
  const home = await openTab('filo://newtab/');
  const url = 'https://home-giovane.it/fattura.pdf.exe';
  await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage({ type: 'open_url', url: u, parole: [u] }, ok)), url);
  await expect.poll(async () => (await avvisoPer(app, /home-giovane/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
});

test('B1 clic su un link in pagina a un travestito di un dominio giovane (altro sito): pericoloso', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-vecchie.it/': `<a id="l" href="https://fatture-giovani.it/fattura.pdf.exe" ${PULSANTE}>Fattura</a>`,
  }, { eta: { 'notizie-vecchie.it': 4000, 'fatture-giovani.it': 2 } });
  const p = await openTab('https://notizie-vecchie.it/');
  await p.click('#l', { noWaitAfter: true });
  await expect.poll(async () => (await avvisoPer(app, /fatture-giovani/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
  await fermo(1500);
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
});

test('B2 clic su un link senza nome nell\'indirizzo, il file scende come fattura.pdf.exe da un dominio giovane: pericoloso', async ({ app, shell, openTab }) => {
  await servi(app, {
    'giovane-scarica.it/': `<a id="l" href="/scarica?id=7" ${PULSANTE}>Fattura</a>`,
    'giovane-scarica.it/scarica': { corpo: BIN, tipo: 'application/octet-stream', headers: { 'content-disposition': 'attachment; filename="fattura.pdf.exe"' } },
  }, { eta: { 'giovane-scarica.it': 2 } });
  const p = await openTab('https://giovane-scarica.it/');
  await fermo(1500);
  await p.click('#l', { noWaitAfter: true });
  await fermo(6000);
  const a = await avvisiAperti(app);
  const stato = (await scaricamenti(shell)).map((x) => `${x.filename}:${x.state}`);
  expect({ avvisi: a.map((x) => `${x.level}: ${x.title}`), stato }).toEqual({ avvisi: ['pericoloso: File travestito'], stato: [] });
});

test('C1 stesso file su dominio vecchio e su dominio di età sconosciuta: resta sospetto', async ({ app, openTab }) => {
  await servi(app, { 'fatture-vecchie.it/': '<p>x</p>', 'fatture-ignote.it/': '<p>x</p>' }, { eta: { 'fatture-vecchie.it': 3000 } });
  const home = await openTab('filo://newtab/');
  await chiediAFilo(home, 'https://fatture-vecchie.it/fattura.pdf.exe');
  await expect.poll(async () => (await avvisoPer(app, /fatture-vecchie/))?.level ?? null, { timeout: 15000 }).toBe('sospetto');
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await fermo(1500);
  expect((await avvisoPer(app, /fatture-vecchie/))?.level).toBe('sospetto');
  const v = await vistaAvviso(app);
  await v.locator('#indietro').click();
  await fermo(800);
  await chiediAFilo(home, 'https://fatture-ignote.it/fattura.pdf.exe');
  await expect.poll(async () => (await avvisoPer(app, /fatture-ignote/))?.level ?? null, { timeout: 15000 }).toBe('sospetto');
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await fermo(1500);
  expect((await avvisoPer(app, /fatture-ignote/))?.level).toBe('sospetto');
});

// ---- #1308 punto 1: dati in chiaro ----

const casiCifratura = {
  'csp-header.it/a': { corpo: MODULO('http://csp-header.it/entra'), headers: { 'content-security-policy': "default-src 'self' 'unsafe-inline'; upgrade-insecure-requests" } },
  'csp-meta.it/a': MODULO('http://csp-meta.it/entra').replace('<title>', '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"><title>'),
  'csp-altro-host.it/a': { corpo: MODULO('http://raccolta-altrove.it/entra'), headers: { 'content-security-policy': 'upgrade-insecure-requests' } },
  'csp-solo-report.it/a': { corpo: MODULO('http://csp-solo-report.it/entra'), headers: { 'content-security-policy-report-only': 'upgrade-insecure-requests' } },
  'csp-meta-body.it/a': '<title>Accedi</title><body>' + MODULO('http://csp-meta-body.it/entra').replace('<title>Accedi</title>', '') + '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></body>',
  'senza-csp.it/a': MODULO('http://senza-csp.it/entra'),
  'csp-riquadro.it/a': { corpo: '<title>Home</title><iframe src="/r" style="width:600px;height:300px"></iframe>', headers: { 'content-security-policy': 'upgrade-insecure-requests' } },
  'csp-riquadro.it/r': MODULO('http://csp-riquadro.it/entra'),
  'hsts-sito.it/': { corpo: '<p>home</p>', headers: { 'strict-transport-security': 'max-age=31536000' } },
  'hsts-sito.it/a': { corpo: MODULO('http://hsts-sito.it/entra'), headers: { 'strict-transport-security': 'max-age=31536000' } },
  'hsts-zero.it/a': { corpo: MODULO('http://hsts-zero.it/entra'), headers: { 'strict-transport-security': 'max-age=0' } },
};

for (const [host, atteso] of [
  ['csp-header.it', 'safe'], ['csp-meta.it', 'safe'], ['csp-altro-host.it', 'safe'], ['csp-solo-report.it', 'sospetto'],
  ['csp-meta-body.it', 'reale'], ['senza-csp.it', 'sospetto'], ['csp-riquadro.it', 'safe'], ['hsts-sito.it', 'safe'], ['hsts-zero.it', 'reale'],
]) {
  test(`D ${host}: dati in chiaro atteso ${atteso}, e dove va davvero il modulo`, async ({ app, openTab }) => {
    await servi(app, casiCifratura, { eta: { [host]: 3000 } });
    const p = await openTab(`https://${host}/a`);
    await fermo(3500);
    await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
    const liv = await livelloSchedaDi(app, host);
    // Invio vero del modulo: lo schema con cui arriva dice se il browser lo cifra.
    const viste0 = await app.evaluate(() => globalThis.__viste.length);
    const frame = host === 'csp-riquadro.it' ? p.frames().find((f) => f.url().endsWith('/r')) : p.mainFrame();
    await frame.evaluate(() => document.getElementById('f').submit()).catch(() => {});
    await fermo(2500);
    const invio = (await app.evaluate((n) => globalThis.__viste.slice(n), viste0)).filter((x) => x.startsWith('POST'));
    const cifrato = invio.length > 0 && invio.every((x) => x.startsWith('POST https:'));
    test.info().annotations.push({ type: 'esito', description: JSON.stringify({ host, liv, invio }) });
    console.log('ESITO', JSON.stringify({ host, liv, invio }));
    if (atteso === 'reale') {
      // Avviso giusto = avviso quando il modulo parte in chiaro, niente avviso quando parte cifrato.
      expect(liv.level === 'safe').toBe(cifrato);
    } else {
      expect(liv.level).toBe(atteso);
    }
  });
}

test('D2 pagina con upgrade nell\'intestazione che cambia indirizzo da sé (pushState) e poi mostra il modulo: nessun Dati in chiaro, e il modulo parte cifrato', async ({ app, openTab }) => {
  await servi(app, {
    'spa-banca.it/': { corpo: '<title>App</title><div id="app">caricamento</div><script>setTimeout(() => { history.pushState({}, "", "/accesso"); '
      + `document.getElementById("app").innerHTML = ${JSON.stringify(MODULO('http://spa-banca.it/entra'))}; }, 600);</script>`,
    headers: { 'content-security-policy': 'upgrade-insecure-requests' } },
  }, { eta: { 'spa-banca.it': 3000 } });
  const p = await openTab('https://spa-banca.it/');
  await fermo(4000);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  const liv = await livelloSchedaDi(app, 'spa-banca.it');
  const viste0 = await app.evaluate(() => globalThis.__viste.length);
  await p.evaluate(() => document.getElementById('f').submit()).catch(() => {});
  await fermo(2000);
  const invio = (await app.evaluate((n) => globalThis.__viste.slice(n), viste0)).filter((x) => x.startsWith('POST'));
  console.log('ESITO D2', JSON.stringify({ liv, invio }));
  expect(invio[0] || '').toMatch(/^POST https:/);
  expect(liv.level).toBe('safe');
});

// ---- #814.13, altre strade del clic ----

test('B3 link con target=_blank a un travestito di un dominio giovane: pericoloso, non scende', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-tre.it/': `<a id="l" href="https://giovane-tre.it/fattura.pdf.exe" target="_blank" ${PULSANTE}>Fattura</a>`,
  }, { eta: { 'notizie-tre.it': 4000, 'giovane-tre.it': 2 } });
  const p = await openTab('https://notizie-tre.it/');
  await p.click('#l', { noWaitAfter: true });
  await expect.poll(async () => (await avvisoPer(app, /giovane-tre/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
  await fermo(1500);
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
});

test('B5 link a un rimando di un sito vecchio che porta al travestito di un dominio giovane: pericoloso, non scende', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-cinque.it/': `<a id="l" href="/vai" ${PULSANTE}>Fattura</a>`,
    'notizie-cinque.it/vai': { corpo: '', tipo: 'text/plain', stato: 302, headers: { location: 'https://giovane-cinque.it/fattura.pdf.exe' } },
  }, { eta: { 'notizie-cinque.it': 4000, 'giovane-cinque.it': 2 } });
  const p = await openTab('https://notizie-cinque.it/');
  await p.click('#l', { noWaitAfter: true });
  await fermo(7000);
  const a = await avvisiAperti(app);
  const scar = (await scaricamenti(shell)).map((x) => `${x.filename}:${x.state}`);
  console.log('ESITO B5', JSON.stringify({ a, scar, viste: await app.evaluate(() => globalThis.__viste) }));
  expect({ livelli: a.map((x) => x.level), scar }).toEqual({ livelli: ['pericoloso'], scar: [] });
});

test('V1 aspetto: Continua premuto mentre arriva l\'età del dominio, poi l\'avviso diventa pericoloso', async ({ app, openTab }) => {
  await servi(app, { 'lente-giovani.it/': '<p>x</p>' }, { eta: { 'lente-giovani.it': 2 }, ritardo: 6000 });
  const home = await openTab('filo://newtab/');
  await chiediAFilo(home, 'https://lente-giovani.it/fattura.pdf.exe');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 6000 });
  await v.locator('#avanti').click();
  await fermo(400);
  await v.screenshot({ path: 'tests/.shots/1809-giro2-attesa.png' });
  await expect.poll(async () => (await avvisoPer(app, /lente-giovani/))?.level ?? null, { timeout: 15000 }).toBe('pericoloso');
  await fermo(800);
  await v.screenshot({ path: 'tests/.shots/1809-giro2-pericoloso.png' });
});

// ---- #1308 punto 2: Continua ----

test('E1 Dati in chiaro, Continua, poi la lista nera dice pericoloso sulla pagina seguente dello stesso sito: l\'avviso compare', async ({ app, openTab }) => {
  await servi(app, {
    'banca-vecchia.it/a': MODULO('http://banca-vecchia.it/entra', '') + `<a id="dopo" href="/dopo" ${PULSANTE}>Avanti</a>`,
    'banca-vecchia.it/dopo': '<p>Seconda pagina</p>',
  }, { eta: { 'banca-vecchia.it': 4000 } });
  const p = await openTab('https://banca-vecchia.it/a');
  await expect.poll(async () => (await livelloSchedaDi(app, 'banca-vecchia.it')).title, { timeout: 12000 }).toBe('Dati in chiaro');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 5000 });
  await v.locator('#avanti').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 5000 }).toBe(0);
  await app.evaluate(() => globalThis.__gsb.add('banca-vecchia.it'));
  await p.click('#dopo');
  await expect.poll(async () => (await livelloSchedaDi(app, 'banca-vecchia.it')).level, { timeout: 12000 }).toBe('pericoloso');
  await expect.poll(async () => (await avvisiAperti(app)).filter((a) => a.level === 'pericoloso').length, { timeout: 8000 }).toBe(1);
});

test('E1c controllo: la lista nera finta funziona su un sito mai chiuso', async ({ app, openTab }) => {
  await servi(app, { 'nera-diretta.it/a': '<p>x</p>' }, { eta: { 'nera-diretta.it': 4000 } });
  await app.evaluate(() => globalThis.__gsb.add('nera-diretta.it'));
  await openTab('https://nera-diretta.it/a');
  await expect.poll(async () => (await livelloSchedaDi(app, 'nera-diretta.it')).level, { timeout: 12000 }).toBe('pericoloso');
});

// La pagina fa partire da sola il programma 9 secondi dopo il caricamento: nessun clic nella pagina.
const PROGRAMMA_DOPO = '<script>setTimeout(() => { location.href = "/aggiorna.exe"; }, 9000);</script>';

async function apriIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => { id = (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id)))[0] ?? null; return id; }, { timeout: 15000 }).not.toBeNull();
  const partizione = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.fromId(i)._filoTabs.partition, id);
  return { id, partizione };
}

test('E2 in incognito: Dati in chiaro, Continua, poi la pagina fa partire da sola un programma: il suo avviso compare', async ({ app, shell }) => {
  const { id, partizione } = await apriIncognito(app, shell);
  await servi(app, { 'incognito-banca.it/a': MODULO('http://incognito-banca.it/entra') + PROGRAMMA_DOPO }, { eta: { 'incognito-banca.it': 4000 }, partizione });
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url: 'https://incognito-banca.it/a' });
  await expect.poll(async () => (await livelloSchedaDi(app, 'incognito-banca.it')).title, { timeout: 15000 }).toBe('Dati in chiaro');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 5000 });
  await v.locator('#avanti').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 5000 }).toBe(0);
  await expect.poll(async () => (await avvisiAperti(app)).map((a) => a.title), { timeout: 15000 }).toContain('Scaricamento partito da solo');
});

test('E2c controllo in incognito: senza Continua prima, il programma partito da solo ha il suo avviso', async ({ app, shell }) => {
  const { id, partizione } = await apriIncognito(app, shell);
  await servi(app, { 'incognito-solo.it/a': '<p>x</p><script>setTimeout(() => { location.href = "/aggiorna.exe"; }, 1500);</script>' }, { eta: { 'incognito-solo.it': 4000 }, partizione });
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url: 'https://incognito-solo.it/a' });
  await expect.poll(async () => (await avvisiAperti(app)).map((a) => a.title), { timeout: 15000 }).toContain('Scaricamento partito da solo');
});

test('E3 fuori incognito: dopo il Continua su Dati in chiaro, il programma partito da solo dopo (solo sospetto) resta muto', async ({ app, openTab }) => {
  await servi(app, { 'banca-fidata.it/a': MODULO('http://banca-fidata.it/entra') + PROGRAMMA_DOPO }, { eta: { 'banca-fidata.it': 4000 } });
  await openTab('https://banca-fidata.it/a');
  await expect.poll(async () => (await livelloSchedaDi(app, 'banca-fidata.it')).title, { timeout: 12000 }).toBe('Dati in chiaro');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 5000 });
  await v.locator('#avanti').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 5000 }).toBe(0);
  await fermo(13000);
  const fid = await app.evaluate(() => { try { return JSON.stringify(globalThis.SN_SAFEBROWSE.elencoFidati ? globalThis.SN_SAFEBROWSE.elencoFidati() : Object.keys(globalThis.SN_SAFEBROWSE)); } catch (e) { return String(e); } });
  console.log('ESITO E3', JSON.stringify(await avvisiAperti(app)), fid);
  expect((await avvisiAperti(app)).map((a) => a.title)).toEqual([]);
});

test('E4 incognito: Continua su Dati in chiaro, poi un altro modulo in chiaro dello stesso sito resta muto (stesso segnale)', async ({ app, shell }) => {
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => { id = (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id)))[0] ?? null; return id; }, { timeout: 15000 }).not.toBeNull();
  const partizione = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.fromId(i)._filoTabs.partition, id);
  await servi(app, {
    'inc-due.it/a': MODULO('http://inc-due.it/entra') + `<a id="dopo" href="/b" ${PULSANTE}>Avanti</a>`,
    'inc-due.it/b': MODULO('http://inc-due.it/entra2'),
  }, { eta: { 'inc-due.it': 4000 }, partizione });
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url: 'https://inc-due.it/a' });
  await expect.poll(async () => (await livelloSchedaDi(app, 'inc-due.it')).title, { timeout: 15000 }).toBe('Dati in chiaro');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 5000 });
  await v.locator('#avanti').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 5000 }).toBe(0);
  await app.evaluate(({ BrowserWindow }, i) => { const t = BrowserWindow.fromId(i)._filoTabs; t.tabs.find((x) => x.id === t.activeId).view.webContents.executeJavaScript('document.getElementById("dopo").click()', true); }, id);
  await fermo(5000);
  expect((await avvisiAperti(app)).map((a) => a.title)).toEqual([]);
});

// ---- #1308 punto 3: codice mostrato come testo ----

for (const [nome, risorsa, atteso] of [
  ['icone.svg.js come testo', { corpo: 'export const x = 1;', tipo: 'text/javascript' }, 'safe'],
  ['dati.json.js come testo', { corpo: 'var a = {};', tipo: 'application/javascript' }, 'safe'],
  ['backup.tar.sh come allegato', { corpo: '#!/bin/sh\necho ciao', tipo: 'application/x-sh', headers: { 'content-disposition': 'attachment; filename="backup.tar.sh"' } }, 'avviso'],
  ['backup.tar.sh come octet-stream senza allegato', { corpo: '#!/bin/sh\necho ciao', tipo: 'application/octet-stream' }, 'avviso'],
  ['fattura.pdf.js come allegato', { corpo: 'WScript.Echo(1)', tipo: 'application/javascript', headers: { 'content-disposition': 'attachment; filename="fattura.pdf.js"' } }, 'avviso'],
]) {
  test(`F ${nome}: ${atteso}`, async ({ app, shell, openTab }) => {
    const file = nome.split(' ')[0];
    await servi(app, { 'codice-esempio.it/': `<a id="l" href="/src/${file}" ${PULSANTE}>file</a>`, [`codice-esempio.it/src/${file}`]: risorsa }, { eta: { 'codice-esempio.it': 3000 } });
    const p = await openTab('https://codice-esempio.it/');
    await p.click('#l', { noWaitAfter: true });
    await fermo(5000);
    const a = await avvisiAperti(app);
    const scar = (await scaricamenti(shell)).map((x) => `${x.filename}:${x.state}`);
    console.log('ESITO', nome, JSON.stringify({ a, scar }));
    if (atteso === 'safe') expect(a.map((x) => x.title)).toEqual([]);
    else expect(a.map((x) => x.title)).toContain('File travestito');
  });
}

test('F github icone.svg.js aperto direttamente e chiesto a Filo: nessun avviso', async ({ app, openTab }) => {
  await servi(app, { 'github.com/filo/src/icone.svg.js': { corpo: 'export default {}', tipo: 'text/plain; charset=utf-8' } });
  await openTab('https://github.com/filo/src/icone.svg.js');
  await fermo(4000);
  expect((await avvisiAperti(app)).map((a) => a.title)).toEqual([]);
  const home = await openTab('filo://newtab/');
  await chiediAFilo(home, 'https://github.com/filo/src/icone.svg.js');
  await fermo(4000);
  expect((await avvisiAperti(app)).map((a) => a.title)).toEqual([]);
});
