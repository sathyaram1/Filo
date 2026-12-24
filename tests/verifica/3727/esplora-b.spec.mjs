import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

const doc = (dentro) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif">${dentro}</body></html>`;
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"');
const T = 'arrivo alle otto, un bacio';
const val = (page) => page.evaluate(() => { const b = document.getElementById('box'); return (b.value ?? b.innerText).trim(); });

// Il posto cambia un po' fra quando si scrive e la ricarica: il testo deve tornare.
const torna = async (prima, dopo, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(dopo)} : ${JSON.stringify(prima)});</script>`));
  await scrive(page, app, T);
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 9000 }).toBe(T);
};
const post = '<article><h2>La torta di mele della nonna</h2><p>Si sbucciano le mele, si tagliano a fette sottili e si mescolano con lo zucchero e la cannella.</p></article>';

test('P1 «Nessun commento» diventa «1 commento» con un commento nuovo', async (f) => {
  await torna(`${post}<section><h3>Nessun commento</h3><div>${BOX}</div></section>`, `${post}<section><h3>1 commento</h3><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`, { app: f.app, openTab: f.openTab, testServer: f.testServer });
});
test('P1b «Scrivi il primo commento» sparisce quando ce n\'è uno', async ({ app, openTab, testServer }) => {
  await torna(`${post}<section><p>Sii il primo a commentare</p><div>${BOX}</div></section>`, `${post}<section><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`, { app, openTab, testServer });
});
test('P1c l\'editor sopra i commenti, col conteggio in parole', async ({ app, openTab, testServer }) => {
  await torna(`${post}<section><h3>Nessun commento</h3><div>${BOX}</div></section>`, `${post}<section><h3>Un commento</h3><div>${BOX}</div><p>Luca: buonissima</p></section>`, { app, openTab, testServer });
});
const msg = '<div><p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p><p>Fammi sapere entro le sei che faccio la spesa</p></div>';
test('P2 «sta scrivendo» sopra l\'editor mentre si scrive, poi non c\'è più', async ({ app, openTab, testServer }) => {
  await torna(`<h2>Anna Bianchi</h2>${msg}<div><span>Anna sta scrivendo</span>${BOX}</div>`, `<h2>Anna Bianchi</h2>${msg}<div>${BOX}</div>`, { app, openTab, testServer });
});
test('P2b sotto il nome «Online», poi «Ultimo accesso alle 12»', async ({ app, openTab, testServer }) => {
  await torna(`<main><header><h2>Anna Bianchi</h2><p>Online</p></header>${msg}<div>${BOX}</div></main>`, `<main><header><h2>Anna Bianchi</h2><p>Ultimo accesso alle 12</p></header>${msg}<div>${BOX}</div></main>`, { app, openTab, testServer });
});
test('P2c un avviso compare in cima alla pagina', async ({ app, openTab, testServer }) => {
  await torna(`<main><h2>Anna Bianchi</h2>${msg}<div>${BOX}</div></main>`, `<p>Nuova versione disponibile, aggiorna la pagina</p><main><h2>Anna Bianchi</h2>${msg}<div>${BOX}</div></main>`, { app, openTab, testServer });
});
test('P2d un avviso accanto all\'editor compare solo dopo', async ({ app, openTab, testServer }) => {
  await torna(`<main><h2>Anna Bianchi</h2>${msg}<div>${BOX}</div></main>`, `<main><h2>Anna Bianchi</h2>${msg}<div><p>Sei di nuovo in linea</p>${BOX}</div></main>`, { app, openTab, testServer });
});
test('P2e la lista delle chat a fianco si riordina', async ({ app, openTab, testServer }) => {
  const nav = (l) => `<nav>${l.map((x) => `<p>${x}</p>`).join('')}</nav>`;
  const m = `<main><h2>Anna Bianchi</h2>${msg}<div>${BOX}</div></main>`;
  await torna(nav(['Anna Bianchi', 'ci sei', 'Ufficio tecnico', 'preventivo pronto', 'Palestra Rossi', 'corso annullato']) + m,
    nav(['Condominio', 'riunione rimandata a lunedì', 'Mamma', 'chiamami appena puoi', 'Anna Bianchi', 'fammi sapere', 'Ufficio tecnico', 'grazie mille']) + m, { app, openTab, testServer });
});

// Un'altra persona: il testo non deve comparire.
const altra = async (anna, luca, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(luca)} : ${JSON.stringify(anna)});</script>`));
  await scrive(page, app, T);
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await page.waitForTimeout(6000);
  expect(await testo(page)).toBe('');
};
const chat = (nome, m, stato = 'Attivo ora') => `<nav><p>Anna Bianchi</p><p>Luca Bianchi</p><p>Ufficio</p></nav><main><h2>${nome}</h2><p>${stato}</p><div><p>Oggi</p><p>${m}</p><p>Visualizzato</p></div><div>${BOX}</div></main>`;
test('Q1 stesso saluto e stesse scritte del sito, cambia solo il nome in cima', async ({ app, openTab, testServer }) => {
  await altra(chat('Anna Bianchi', 'ciao'), chat('Luca Bianchi', 'ciao'), { app, openTab, testServer });
});
test('Q1b nome e cognome diversi, «ciao» per tutti', async ({ app, openTab, testServer }) => {
  await altra(chat('Anna Bianchi', 'ciao'), chat('Marco Rossi', 'ciao'), { app, openTab, testServer });
});
test('Q1c messaggi corti diversi', async ({ app, openTab, testServer }) => {
  await altra(chat('Anna Bianchi', 'ciao come stai'), chat('Luca Bianchi', 'ci vediamo dopo'), { app, openTab, testServer });
});
test('Q2 «Conversazione con Anna» e «Conversazione con Luca», nessun messaggio', async ({ app, openTab, testServer }) => {
  const c = (n) => `<main><h2>Conversazione con ${n}</h2><div>${BOX}</div></main>`;
  await altra(c('Anna'), c('Luca'), { app, openTab, testServer });
});
test('Q2b solo il nome, nessun messaggio', async ({ app, openTab, testServer }) => {
  const c = (n) => `<main><h2>${n}</h2><p>Scrivi il primo messaggio</p><div>${BOX}</div></main>`;
  await altra(c('Anna Bianchi'), c('Luca Rossi'), { app, openTab, testServer });
});
test('Q3 casella semplice: due conversazioni senza indirizzo', async ({ app, openTab, testServer }) => {
  const A = '<textarea id="box" aria-label="Scrivi un messaggio" style="width:400px;height:60px"></textarea>';
  const c = (n, m) => `<main><h2>${n}</h2><p>${m}</p><div>${A}</div></main>`;
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(c('Ufficio tecnico', 'Il preventivo è pronto'))} : ${JSON.stringify(c('Anna Bianchi', 'Vieni a cena stasera'))});</script>`));
  await scrive(page, app, T);
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await page.waitForTimeout(4000);
  expect(await val(page)).toBe('');
});
