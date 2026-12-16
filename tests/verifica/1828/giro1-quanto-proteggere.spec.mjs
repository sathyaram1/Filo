// Verifica #1828 giro 1: i tre casi del pacchetto rifatti con varianti diverse da quelle della consegna,
// più i controlli che la scelta B promette (ricerche, accessi e filtri si chiudono ancora).

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.describe.configure({ timeout: 180_000 });

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => ({ id: t.id, title: t.title, formDirty: t.formDirty })));
const idDi = async (shell, titolo) => (await schede(shell)).find((t) => t.title === titolo)?.id;

async function archiviaTutto(app, shell, sito) {
  await apri(app, shell, sito.pagina('<!doctype html><title>Ultima</title><p>ultima'));
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: 'archive', reason: 'pulizia' })) });
    return win._filoTabs.runAutoTriage({ trigger: 'manual' });
  });
  return (await schede(shell)).map((t) => t.id);
}

async function sito() {
  const pagine = new Map();
  let n = 0;
  const server = createServer((req, res) => {
    const [percorso] = req.url.split('?');
    let corpo = '';
    req.on('data', (d) => { if (corpo.length < 100_000) corpo += d; });
    req.on('end', () => {
      const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (percorso === '/api/salva') return json({ errore: 'Sessione scaduta, accedi di nuovo' });
      if (percorso === '/api/doppioni') return json({ simili: [] });
      if (percorso === '/api/cerca') return json(['Risultato uno', 'Risultato due']);
      if (percorso === '/api/accesso') return json({ ok: true });
      if (percorso === '/api/lista') return json(['a', 'b']);
      const html = pagine.get(percorso.replace(/^\//, ''));
      if (!html) { res.writeHead(404); res.end('no'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    pagina(html, { host = '127.0.0.1' } = {}) {
      const id = `v${++n}`;
      pagine.set(id, html);
      return `http://${host}:${port}/${id}`;
    },
    async chiudi() { try { server.closeAllConnections(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

test('testo di una riga ricevuto dal sito e non tenuto: XHR con sessione scaduta, doppioni in POST a ogni pausa; ricerca e accesso si chiudono', async ({ app, shell }) => {
  const s = await sito();
  try {
    const ids = {};
    // Un titolo mandato con XMLHttpRequest, risposta 200 con un errore dentro: il testo resta nel campo.
    const p1 = await apri(app, shell, s.pagina(`<!doctype html><title>Ricetta</title>
      <input id="t" style="width:300px" placeholder="Titolo della ricetta"><button id="b">Salva</button><p id="e"></p>
      <script>b.onclick = () => { const x = new XMLHttpRequest(); x.open('POST', '/api/salva'); x.setRequestHeader('Content-Type','application/json');
        x.onload = () => { e.textContent = JSON.parse(x.responseText).errore; }; x.send(JSON.stringify({ t: t.value })); };</script>`));
    await p1.locator('#t').click();
    await p1.keyboard.type('Torta di mele della nonna');
    await p1.locator('#b').click();
    await expect(p1.locator('#e')).toHaveText('Sessione scaduta, accedi di nuovo');
    ids.xhr = await idDi(shell, 'Ricetta');

    // Un titolo controllato in POST a ogni pausa (ricerca dei doppioni).
    const p2 = await apri(app, shell, s.pagina(`<!doctype html><title>Domanda</title>
      <input id="t" style="width:300px" placeholder="Titolo della domanda"><p id="d"></p>
      <script>let k; t.addEventListener('input', () => { clearTimeout(k); k = setTimeout(async () => {
        const r = await (await fetch('/api/doppioni', { method: 'POST', body: JSON.stringify({ t: t.value }) })).json(); d.textContent = 'Nessun doppione ' + r.simili.length; }, 250); });</script>`));
    await p2.locator('#t').click();
    await p2.keyboard.type('Come si cambia la catena della bici');
    await expect(p2.locator('#d')).toHaveText('Nessun doppione 0');
    await p2.waitForTimeout(600);
    ids.doppioni = await idDi(shell, 'Domanda');

    // Controllo: una ricerca in una pagina che carica i risultati senza cambiare pagina, la parola resta nella casella.
    const p3 = await apri(app, shell, s.pagina(`<!doctype html><title>Cerca</title>
      <form role="search" id="f"><input type="search" name="q" id="q"><button>Cerca</button></form><ul id="r"></ul>
      <script>f.onsubmit = async (ev) => { ev.preventDefault(); const l = await (await fetch('/api/cerca?q=' + encodeURIComponent(q.value))).json();
        r.innerHTML = l.map((x) => '<li>' + x + '</li>').join(''); };</script>`));
    await p3.locator('#q').click();
    await p3.keyboard.type('orari treni bologna');
    await p3.keyboard.press('Enter');
    await expect(p3.locator('#r li')).toHaveCount(2);
    await p3.waitForTimeout(600);
    ids.ricerca = await idDi(shell, 'Cerca');

    // Controllo: un accesso riuscito senza cambiare pagina.
    const p4 = await apri(app, shell, s.pagina(`<!doctype html><title>Accedi</title>
      <form id="f"><input name="utente" id="u"><input type="password" name="pw" id="pw"><button>Entra</button></form><p id="o"></p>
      <script>f.onsubmit = async (ev) => { ev.preventDefault(); await fetch('/api/accesso', { method: 'POST', body: new FormData(f) }); o.textContent = 'Benvenuto'; };</script>`));
    await p4.locator('#u').click();
    await p4.keyboard.type('mario.rossi');
    await p4.locator('#pw').click();
    await p4.keyboard.type('segreta123');
    await p4.keyboard.press('Enter');
    await expect(p4.locator('#o')).toHaveText('Benvenuto');
    await p4.waitForTimeout(600);
    ids.accesso = await idDi(shell, 'Accedi');

    const aperte = await archiviaTutto(app, shell, s);
    expect.soft(aperte, 'titolo mandato con XHR, sessione scaduta').toContain(ids.xhr);
    expect.soft(aperte, 'titolo controllato in POST a ogni pausa').toContain(ids.doppioni);
    expect.soft(aperte, 'ricerca fatta').not.toContain(ids.ricerca);
    expect.soft(aperte, 'accesso fatto').not.toContain(ids.accesso);
  } finally { await s.chiudi(); }
});

test('questionario di soli pallini senza tendine, scelto con la tastiera; una spunta sola e i filtri in un modulo GET no', async ({ app, shell }) => {
  const s = await sito();
  try {
    const q = await apri(app, shell, s.pagina(`<!doctype html><title>Sondaggio</title>
      <form action="/fine" method="post">
        <fieldset><legend>Ti piace il nuovo orario?</legend>
          <label><input type="radio" name="a" value="1" id="a1">Molto</label><label><input type="radio" name="a" value="2">Poco</label></fieldset>
        <fieldset><legend>Lo consiglieresti?</legend>
          <label><input type="radio" name="b" value="1" id="b1">Sì</label><label><input type="radio" name="b" value="2" id="b2">No</label></fieldset>
        <button>Invia</button></form>`));
    await q.locator('#a1').click();
    await q.locator('#b1').focus();
    await q.keyboard.press('ArrowRight');
    await expect(q.locator('#b2')).toBeChecked();
    await expect.poll(async () => (await schede(shell)).find((t) => t.title === 'Sondaggio')?.formDirty, { timeout: 8_000 }).toBe(true);
    const idSondaggio = await idDi(shell, 'Sondaggio');

    const una = await apri(app, shell, s.pagina(`<!doctype html><title>Newsletter</title>
      <form action="/fine" method="post"><label><input type="checkbox" id="c">Iscrivimi</label><button>Ok</button></form>`));
    await una.locator('#c').click();
    await una.waitForTimeout(600);
    const idUna = await idDi(shell, 'Newsletter');

    // Filtri dentro un modulo: ogni scelta ricarica subito la lista con una richiesta.
    const neg = await apri(app, shell, s.pagina(`<!doctype html><title>Catalogo</title>
      <form id="f" onsubmit="return false"><label><input type="radio" name="o" id="o1">Prezzo</label><label><input type="radio" name="o" id="o2">Novità</label>
      <label><input type="checkbox" id="sc">Scontati</label><label><input type="checkbox" id="pr">Prime</label></form><ul id="l"></ul>
      <script>f.addEventListener('input', async () => { const r = await (await fetch('/api/lista?x=' + Math.random())).json(); l.innerHTML = r.map((x) => '<li>' + x + '</li>').join(''); });</script>`));
    for (const sel of ['#o1', '#sc', '#pr']) {
      await neg.locator(sel).click();
      await neg.waitForTimeout(300);
    }
    await expect(neg.locator('#l li')).toHaveCount(2);
    await neg.waitForTimeout(600);
    const idNeg = await idDi(shell, 'Catalogo');

    const aperte = await archiviaTutto(app, shell, s);
    expect.soft(aperte, 'sondaggio a metà').toContain(idSondaggio);
    expect.soft(aperte, 'una spunta sola').not.toContain(idUna);
    expect.soft(aperte, 'filtri del catalogo').not.toContain(idNeg);
  } finally { await s.chiudi(); }
});

test('bozza in un campo di una riga lasciata con due collegamenti dello stesso sito resta aperta; un invio del modulo no', async ({ app, shell }) => {
  const s = await sito();
  try {
    const terza = s.pagina('<!doctype html><title>Terza</title><p>terza pagina');
    const seconda = s.pagina(`<!doctype html><title>Seconda</title><a id="avanti" href="${terza}">avanti</a>`);
    const p = await apri(app, shell, s.pagina(`<!doctype html><title>Recensione</title>
      <form action="/nessuna" method="get" onsubmit="return false"><input id="r" style="width:300px"></form><a id="link" href="${seconda}">scheda del prodotto</a>`));
    await p.locator('#r').click();
    await p.keyboard.type('Ottimo prodotto, consegna veloce');
    await expect.poll(async () => (await schede(shell)).find((t) => t.title === 'Recensione')?.formDirty, { timeout: 8_000 }).toBe(true);
    const idBozza = await idDi(shell, 'Recensione');
    await p.locator('#link').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idBozza)?.title, { timeout: 10_000 }).toBe('Seconda');
    await p.locator('#avanti').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idBozza)?.title, { timeout: 10_000 }).toBe('Terza');

    // Controllo: un modulo inviato davvero (cambia pagina col testo) non è una bozza lasciata.
    const dopo = s.pagina('<!doctype html><title>Inviato</title><p>grazie');
    const m = await apri(app, shell, s.pagina(`<!doctype html><title>Contatti</title>
      <form action="${dopo}" method="get"><input name="msg" id="msg" style="width:300px"><button id="go">Manda</button></form>`));
    await m.locator('#msg').click();
    await m.keyboard.type('Vorrei sapere gli orari di apertura');
    await expect.poll(async () => (await schede(shell)).find((t) => t.title === 'Contatti')?.formDirty, { timeout: 8_000 }).toBe(true);
    const idInviato = await idDi(shell, 'Contatti');
    await m.locator('#go').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idInviato)?.title, { timeout: 10_000 }).toBe('Inviato');
    await m.waitForTimeout(600);

    const aperte = await archiviaTutto(app, shell, s);
    expect.soft(aperte, 'bozza lasciata, due passi nello stesso sito').toContain(idBozza);
    expect.soft(aperte, 'modulo inviato').not.toContain(idInviato);
  } finally { await s.chiudi(); }
});
