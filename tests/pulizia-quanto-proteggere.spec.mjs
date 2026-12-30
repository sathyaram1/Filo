// #1828 (pacchetto #824.1, #824.2, #824.5, scelta B dell'owner): la pulizia delle schede tiene aperto il lavoro che il
// sito non ha salvato: un testo ancora nel suo campo, una bozza lasciata seguendo un collegamento, un questionario a metà.
// La decisione del modello è simulata («archivia tutto»). Le altre prove della pulizia: tab-auto-archive.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test.describe.configure({ timeout: 180_000 });

async function apriEsatta(app, shell, url) {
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

async function sporca(shell, titolo) {
  await expect.poll(async () => (await schede(shell)).find((t) => t.title === titolo)?.formDirty, { timeout: 8_000 }).toBe(true);
  return idDi(shell, titolo);
}

async function archiviaTutto(app, shell, sito) {
  await apriEsatta(app, shell, sito.pagina('<!doctype html><title>Altra</title><p>altra pagina'));
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({ decisions: tabs.map((t, i) => ({ i, action: 'archive', reason: 'pulizia' })) });
    return win._filoTabs.runAutoTriage({ trigger: 'manual' });
  });
  return (await schede(shell)).map((t) => t.id);
}

const PRODOTTI = ['Scarpe da corsa', 'Zaino da città', 'Borraccia termica', 'Giacca a vento'];

async function apriSito() {
  const pagine = new Map();
  let n = 0;
  const server = createServer((req, res) => {
    const [percorso, qs] = req.url.split('?');
    let corpo = '';
    req.on('data', (d) => { if (corpo.length < 100_000) corpo += d; });
    req.on('end', () => {
      const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (percorso === '/api/anteprima') {
        let t = '';
        try { t = JSON.parse(corpo).testo || ''; } catch (_) {}
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<h2>${t.replace(/[<&]/g, '')}</h2>`);
        return;
      }
      // Risposta senza errore che dice di no: il sito non ha tenuto niente.
      if (percorso === '/api/pubblica') return json({ ok: false, messaggio: 'Sessione scaduta: accedi di nuovo' });
      if (percorso === '/api/verifica') return json({ valido: true });
      if (percorso === '/api/commento') return json({ ok: true, id: 41 });
      if (percorso === '/api/prodotti') {
        const p = new URLSearchParams(qs || '');
        const lista = p.get('disponibili') === '1' ? PRODOTTI.slice(0, 3) : PRODOTTI;
        return json(p.get('ordine') === 'nome' ? [...lista].sort() : lista);
      }
      const html = pagine.get(percorso.replace(/^\//, ''));
      if (!html) { res.writeHead(404); res.end('no'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    pagina(html, { altra = false } = {}) {
      const id = `p${++n}`;
      pagine.set(id, html);
      return `http://${altra ? 'sito-pubblico.test' : '127.0.0.1'}:${port}/${id}`;
    },
    async chiudi() { try { server.closeAllConnections(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

const POST_JSON = (percorso, valore) => `fetch('${percorso}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testo: ${valore} }) })`;

test('un testo di una riga che il sito ha ricevuto ma non tenuto tiene aperta la scheda; pubblicato col campo svuotato no (#824.1)', async ({ app, shell }) => {
  const sito = await apriSito();
  try {
    const ids = {};
    // Anteprima: il campo si nasconde e la pagina mostra il titolo, ma l'annuncio non è salvato.
    const annuncio = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Annuncio</title>
      <div id="ed"><label>Titolo dell'annuncio <input id="titolo" style="width:320px"></label><button id="ant">Anteprima</button></div><div id="vista"></div>
      <script>ant.onclick = async () => { vista.innerHTML = await (await ${POST_JSON('/api/anteprima', 'titolo.value')}).text(); ed.style.display = 'none'; };</script>`));
    await annuncio.locator('#titolo').click();
    await annuncio.keyboard.type('Bicicletta da città, telaio 54, come nuova');
    ids.anteprima = await sporca(shell, 'Annuncio');
    await annuncio.locator('#ant').click();
    await expect(annuncio.locator('#vista h2')).toHaveText('Bicicletta da città, telaio 54, come nuova');

    // «Pubblica» a cui il sito risponde senza errore, ma con la sessione scaduta: il testo resta nel campo.
    const stato = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Stato</title>
      <label>A cosa stai pensando? <input id="stato" style="width:320px"></label><button id="pub">Pubblica</button><p id="esito"></p>
      <script>pub.onclick = async () => { const r = await (await ${POST_JSON('/api/pubblica', 'stato.value')}).json(); esito.textContent = r.messaggio; };</script>`));
    await stato.locator('#stato').click();
    await stato.keyboard.type('Finalmente in vacanza al lago di Garda');
    ids.scaduta = await sporca(shell, 'Stato');
    await stato.locator('#pub').click();
    await expect(stato.locator('#esito')).toHaveText('Sessione scaduta: accedi di nuovo');

    // Un indirizzo che il sito controlla a ogni pausa: basta scrivere, e la richiesta parte da sola.
    const spedizione = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Spedizione</title>
      <label>Indirizzo di consegna <input id="via" style="width:320px"></label><p id="ok"></p>
      <script>let t = null; via.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
        const r = await (await fetch('/api/verifica?indirizzo=' + encodeURIComponent(via.value))).json(); ok.textContent = r.valido ? 'Indirizzo trovato' : ''; }, 300); });</script>`));
    await spedizione.locator('#via').click();
    await spedizione.keyboard.type('Via Garibaldi 12, Bologna');
    ids.pausa = await sporca(shell, 'Spedizione');
    await expect(spedizione.locator('#ok')).toHaveText('Indirizzo trovato');

    // Controllo: un commento pubblicato, col campo svuotato dalla pagina, non ha più niente da perdere.
    const commento = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Commento</title>
      <label>Commenta <input id="c" style="width:320px"></label><button id="invia">Invia</button><ul id="lista"></ul>
      <script>invia.onclick = async () => { const v = c.value; c.value = ''; await ${POST_JSON('/api/commento', 'v')};
        const li = document.createElement('li'); li.textContent = v; lista.append(li); };</script>`));
    await commento.locator('#c').click();
    await commento.keyboard.type('Bellissima foto, dove l\'hai scattata?');
    ids.pubblicato = await sporca(shell, 'Commento');
    await commento.locator('#invia').click();
    await expect(commento.locator('#lista li')).toHaveText('Bellissima foto, dove l\'hai scattata?');
    await commento.waitForTimeout(800);

    const aperte = await archiviaTutto(app, shell, sito);
    expect.soft(aperte, 'anteprima').toContain(ids.anteprima);
    expect.soft(aperte, 'sessione scaduta in una risposta buona').toContain(ids.scaduta);
    expect.soft(aperte, 'controllo a ogni pausa').toContain(ids.pausa);
    expect.soft(aperte, 'commento pubblicato').not.toContain(ids.pubblicato);
    expect(await stato.locator('#stato').inputValue()).toBe('Finalmente in vacanza al lago di Garda');
  } finally { await sito.chiudi(); }
});

test('un questionario a metà tiene aperta la scheda; i filtri di un negozio no (#824.5)', async ({ app, shell }) => {
  const sito = await apriSito();
  try {
    const questionario = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Questionario</title>
      <form action="/grazie" method="post">
        <p>Usi la bicicletta per andare al lavoro?</p>
        <label><input type="radio" name="bici" value="si" id="si"> Sì</label><label><input type="radio" name="bici" value="no"> No</label>
        <p>Quanto spesso prendi il treno?</p>
        <select name="treno" id="treno"><option value="">Scegli</option><option>Mai</option><option>A volte</option><option>Spesso</option></select>
        <p><label><input type="checkbox" name="news" id="news"> Voglio ricevere i risultati</label></p>
        <button>Invia le risposte</button>
      </form>`));
    await questionario.locator('#si').click();
    await questionario.locator('#treno').focus();
    await questionario.keyboard.press('s');
    await expect(questionario.locator('#treno')).toHaveValue('Spesso');
    await questionario.locator('#news').click();
    const idQuestionario = await sporca(shell, 'Questionario');

    // Ogni filtro ricarica i prodotti fuori dal modulo: sono scelte del negozio, non risposte da perdere.
    const negozio = await apriEsatta(app, shell, sito.pagina(`<!doctype html><title>Negozio</title>
      <form id="filtri" onsubmit="event.preventDefault()">
        <label><input type="checkbox" id="disp"> Solo disponibili</label>
        <select id="ordine"><option value="">In evidenza</option><option value="nome">Nome</option></select>
      </form><ul id="prodotti"></ul>
      <script>const carica = async () => { const l = await (await fetch('/api/prodotti?disponibili=' + (disp.checked ? 1 : 0) + '&ordine=' + ordine.value)).json();
        prodotti.innerHTML = ''; for (const p of l) { const li = document.createElement('li'); li.textContent = p; prodotti.append(li); } };
        filtri.addEventListener('change', carica); carica();</script>`));
    await expect(negozio.locator('#prodotti li')).toHaveCount(4);
    await negozio.locator('#disp').click();
    await expect(negozio.locator('#prodotti li')).toHaveCount(3);
    await negozio.locator('#ordine').focus();
    await negozio.keyboard.press('n');
    await expect(negozio.locator('#prodotti li').first()).toHaveText('Borraccia termica');
    await negozio.waitForTimeout(800);
    expect((await schede(shell)).find((t) => t.title === 'Negozio')?.formDirty).toBe(false);
    const idNegozio = await idDi(shell, 'Negozio');

    const aperte = await archiviaTutto(app, shell, sito);
    expect.soft(aperte, 'questionario a metà').toContain(idQuestionario);
    expect.soft(aperte, 'filtri del negozio').not.toContain(idNegozio);
    expect(await questionario.locator('#treno').inputValue()).toBe('Spesso');
  } finally { await sito.chiudi(); }
});

test('una bozza lasciata seguendo un collegamento tiene aperta la scheda finché resta sullo stesso sito (#824.2)', async ({ app, shell }) => {
  const sito = await apriSito();
  try {
    const altrove = sito.pagina('<!doctype html><title>Altrove</title><p>un altro sito', { altra: true });
    const fonte = sito.pagina(`<!doctype html><title>Fonte</title><p>La fonte dell'articolo. <a id="via" href="${altrove}">Un altro sito</a>`);
    const articolo = (titolo) => sito.pagina(`<!doctype html><title>${titolo}</title>
      <article><p>Il comune ha approvato la nuova pista ciclabile, come spiega <a id="fonte" href="${fonte}">la fonte</a>.</p></article>
      <form onsubmit="event.preventDefault()"><textarea id="risposta" style="width:400px;height:100px"></textarea><button>Rispondi</button></form>`);

    const resta = await apriEsatta(app, shell, articolo('Articolo'));
    await resta.locator('#risposta').click();
    await resta.keyboard.type('Finalmente! Ma chi la pulirà d\'inverno?');
    const idResta = await sporca(shell, 'Articolo');
    await resta.locator('#fonte').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idResta)?.title, { timeout: 10_000 }).toBe('Fonte');

    // Con la scelta B la protezione si ferma al sito: da lì su un altro sito la scheda si chiude.
    const esce = await apriEsatta(app, shell, articolo('Articolo due'));
    await esce.locator('#risposta').click();
    await esce.keyboard.type('Bella notizia, la userò per andare in ufficio');
    const idEsce = await sporca(shell, 'Articolo due');
    await esce.locator('#fonte').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idEsce)?.title, { timeout: 10_000 }).toBe('Fonte');
    await esce.locator('#via').click();
    await expect.poll(async () => (await schede(shell)).find((t) => t.id === idEsce)?.title, { timeout: 10_000 }).toBe('Altrove');

    const aperte = await archiviaTutto(app, shell, sito);
    expect.soft(aperte, 'bozza lasciata, stesso sito').toContain(idResta);
    expect.soft(aperte, 'bozza lasciata, poi un altro sito').not.toContain(idEsce);
  } finally { await sito.chiudi(); }
});
