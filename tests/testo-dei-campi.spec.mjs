// #2378 — il testo scritto in un campo di un sito non si perde: alla ricarica, alla scheda chiusa e riaperta e alla
// ripartenza di Filo il campo si ripresenta com'era, e il sito lo riceve come scritto. Mai password, carte e codici,
// mai un modulo inviato, niente con la voce spenta; in Preferenze si spegne e si cancella.
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { apriEAspetta } from './helpers/menuLinguetta.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { clickConfirm } from './helpers/confirm.mjs';
import { statoDi } from './helpers/riquadri.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Il campo «ricevuto» è quello che il sito ha in mano dai suoi eventi, come lo terrebbe React: senza l'evento il testo
// a schermo non partirebbe.
const PAGINA = `<!doctype html><html><head><title>Scrivi</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  <form method="post" id="modulo">
    <input type="text" name="oggetto" id="oggetto" style="width:320px;height:28px">
    <textarea name="messaggio" id="messaggio" style="width:420px;height:120px"></textarea>
    <input type="text" name="cardnumber" id="carta" placeholder="Numero della carta" style="width:220px;height:28px">
    <input type="text" id="otp" autocomplete="one-time-code" style="width:120px;height:28px">
    <input type="text" name="riferimento" id="riferimento" style="width:220px;height:28px">
    <button id="invia">Invia</button>
  </form>
  <p id="ricevuto"></p>
  <script>
    const m = document.getElementById('messaggio');
    m.addEventListener('input', () => { document.getElementById('ricevuto').textContent = m.value; });
  </script>
</body></html>`;

async function scrivi(page, sel, testo) {
  await page.locator(sel).click();
  await page.keyboard.type(testo);
}

const valore = (page, sel) => page.locator(sel).inputValue();

// I campi conservati, chiesti al modulo del main con lo stesso require dell'app.
function quanti(app) {
  return app.evaluate(async () => {
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
    return (await T.stato()).campi;
  });
}

test.describe.configure({ mode: 'parallel' });

test('alla ricarica il testo torna nei campi com\'era, e il sito lo riceve; carta e codice no', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await scrivi(page, '#oggetto', 'Domanda sul reso');
  await scrivi(page, '#messaggio', 'Buongiorno, vorrei restituire 😀 il pacco <b>n. 42</b>.');
  await scrivi(page, '#carta', '4111 1111 1111 1111');
  await scrivi(page, '#otp', '123456');
  // Un numero di carta in un campo che non lo dice: è una carta solo dalla quinta cifra in poi.
  await scrivi(page, '#riferimento', '5555 5555 5555 4444');
  await page.waitForTimeout(1000);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await expect.poll(() => valore(page, '#messaggio')).toBe('Buongiorno, vorrei restituire 😀 il pacco <b>n. 42</b>.');
  expect(await valore(page, '#oggetto')).toBe('Domanda sul reso');
  await expect(page.locator('#ricevuto')).toHaveText('Buongiorno, vorrei restituire 😀 il pacco <b>n. 42</b>.');
  expect(await valore(page, '#carta')).toBe('');
  expect(await valore(page, '#otp')).toBe('');
  expect(await valore(page, '#riferimento')).toBe('');
});

test('un modulo d\'accesso e una ricerca non si conservano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px">
    <form onsubmit="return false"><input type="text" name="utente" id="utente" style="width:200px;height:28px">
      <input type="password" name="pw" id="pw" style="width:200px;height:28px"></form>
    <input type="search" id="cerca" style="width:200px;height:28px">
    <textarea id="nota" name="nota" style="width:300px;height:60px"></textarea></body>`);
  await page.locator('#utente').evaluate((el) => el.focus());
  await page.keyboard.type('mario.rossi');
  await page.locator('#pw').evaluate((el) => el.focus());
  await page.keyboard.type('segretissima');
  await page.locator('#cerca').evaluate((el) => el.focus());
  await page.keyboard.type('scarpe da corsa');
  await page.locator('#nota').evaluate((el) => el.focus());
  await page.keyboard.type('questa sì');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(800);
  expect(await quanti(app)).toBe(1);
});

test('chiusa la scheda per sbaglio e riaperta, il testo è lì', async ({ app, shell, testServer }) => {
  const url = testServer.html(PAGINA);
  const id = await apriEAspetta(app, url);
  const page = await paginaDellaScheda(app, id);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await scrivi(page, '#messaggio', 'Una risposta lunga che non voglio riscrivere');
  // Chiusa subito, dentro l'attesa prima del salvataggio: l'ultimo tasto parte alla chiusura.
  await shell.evaluate((x) => window.filoShell.tabs.close(x), id);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);

  const nuovo = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.riapriChiusa());
  expect(nuovo).toBeTruthy();
  let riaperta = null;
  await expect.poll(async () => Boolean(riaperta = await paginaDellaScheda(app, nuovo, (p) => p.url() === url)), { timeout: 10000 }).toBe(true);
  await expect.poll(() => valore(riaperta, '#messaggio'), { timeout: 10000 }).toBe('Una risposta lunga che non voglio riscrivere');
  await expect(riaperta.locator('#ricevuto')).toHaveText('Una risposta lunga che non voglio riscrivere');
});

test('dentro un riquadro di un altro sito il testo torna alla ricarica, senza toccare il riquadro', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(`<!doctype html><body style="margin:0"><textarea name="commento" style="width:300px;height:80px"></textarea><p id="ricevuto"></p>
    <script>const t = document.querySelector('textarea'); t.addEventListener('input', () => { document.getElementById('ricevuto').textContent = t.value; });</script></body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><iframe src="${dentro}" style="width:400px;height:200px"></iframe></body>`);
  const riquadro = () => page.frames().find((f) => f.url() === dentro);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await riquadro().locator('textarea').click();
  await page.keyboard.type('commento scritto nel riquadro');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await expect.poll(() => (riquadro() ? riquadro().locator('textarea').inputValue().catch(() => '') : ''), { timeout: 10000 })
    .toBe('commento scritto nel riquadro');
  await expect(riquadro().locator('#ricevuto')).toHaveText('commento scritto nel riquadro');
});

test('inviato il modulo il testo se ne va: tornando sulla pagina il campo è vuoto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await scrivi(page, '#messaggio', 'Messaggio già partito');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await Promise.all([page.waitForNavigation(), page.locator('#invia').click()]);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(0);
  await page.waitForTimeout(800);
  expect(await valore(page, '#messaggio')).toBe('');
});

test('svuotato il campo dall\'utente il testo se ne va', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await scrivi(page, '#messaggio', 'ci ripenso');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.locator('#messaggio').press('Control+A');
  await page.keyboard.press('Backspace');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(0);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(800);
  expect(await valore(page, '#messaggio')).toBe('');
});

test('una seconda scheda sulla stessa pagina non riceve il testo di quella ancora aperta', async ({ app, openTab, testServer }) => {
  const url = testServer.html(PAGINA);
  const prima = await openTab(url);
  await prima.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await scrivi(prima, '#messaggio', 'solo qui');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  const id = await apriEAspetta(app, url);
  const seconda = await paginaDellaScheda(app, id);
  await seconda.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await seconda.waitForTimeout(1000);
  expect(await valore(seconda, '#messaggio')).toBe('');
  expect(await valore(prima, '#messaggio')).toBe('solo qui');
});

test('in Preferenze si spegne (e quello tenuto se ne va), si sceglie la durata e si cancella', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await scrivi(page, '#messaggio', 'primo testo');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);

  const pref = await openTab('filo://preferences/preferences.html');
  const sezione = pref.locator('#sec-testo-campi');
  await expect(sezione.locator('#testoCampiAttivo')).toBeChecked();
  await expect(sezione.locator('#testoCampiGiorni')).toHaveValue('7');
  await expect(sezione.locator('#testoCampiStato')).toHaveText('Un campo in una pagina');
  await sezione.screenshot({ path: 'tests/.shots/testo-dei-campi-preferenze.png' });

  await sezione.locator('#testoCampiGiorni').selectOption('30');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).testoDeiCampi)).toMatchObject({ giorni: 30 });

  await sezione.locator('#testoCampiCancella').click();
  await clickConfirm(pref, 'ok');
  await expect(sezione.locator('#testoCampiStato')).toHaveText('Nessun testo conservato');
  await expect(sezione.locator('#testoCampiCancella')).toBeDisabled();
  expect(await quanti(app)).toBe(0);

  // Spento: quello scritto adesso non si tiene, e quello di prima se n'è andato.
  await page.bringToFront();
  await scrivi(page, '#messaggio', ' e ancora');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await pref.bringToFront();
  await sezione.locator('#testoCampiAttivo').uncheck();
  await expect(sezione.locator('#testoCampiGiorni')).toBeDisabled();
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(0);
  await expect(sezione.locator('#testoCampiStato')).toHaveText('Nessun testo conservato');
  const altra = await testServer.openReady(openTab, PAGINA);
  await scrivi(altra, '#messaggio', 'con la voce spenta');
  await altra.waitForTimeout(1500);
  expect(await quanti(app)).toBe(0);
});

test('in incognito non si tiene niente, e alla ricarica il campo resta vuoto', async ({ app, shell, testServer }) => {
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w && w._filoTabs ? w._filoTabs.tabs.length : 0;
  }), { timeout: 15_000 }).toBe(1);
  const url = testServer.html(PAGINA);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u), url);
  let page = null;
  await expect.poll(async () => {
    page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }) || null;
    return page ? page.evaluate(() => document.documentElement.dataset.filoReady === '1').catch(() => false) : false;
  }, { timeout: 10_000 }).toBe(true);
  await scrivi(page, '#messaggio', 'in incognito');
  await page.waitForTimeout(1500);
  expect(await quanti(app)).toBe(0);
});

// #2378.1 — una discussione con una casella «rispondi» uguale sotto ogni messaggio.
const DISCUSSIONE = (nascoste) => `<!doctype html><html><head><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  ${[['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, qualcuno è allergico alle noci?']]
    .map(([chi, cosa]) => `<article style="margin-bottom:16px"><p><b>${chi}</b> · 3 minuti fa</p><p>${cosa}</p>
    ${nascoste ? '<button class="rispondi">Rispondi</button><div class="box" hidden>' : '<div class="box">'}<textarea name="risposta" style="width:420px;height:60px"></textarea></div></article>`).join('')}
  <script>
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', () => {
      const box = b.nextElementSibling; box.hidden = false; box.querySelector('textarea').focus();
    });
  </script>
</body></html>`;
const risposta = (page, i) => page.locator('article').nth(i).locator('textarea');

test('fra tre caselle di risposta uguali il testo torna in quella del messaggio a cui rispondevi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DISCUSSIONE(false));
  await risposta(page, 2).click();
  await page.keyboard.type('Nessuno, porta pure la torta!');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await expect.poll(() => risposta(page, 2).inputValue()).toBe('Nessuno, porta pure la torta!');
  expect(await risposta(page, 0).inputValue()).toBe('');
  expect(await risposta(page, 1).inputValue()).toBe('');
});

test('una casella di risposta che si apre col suo tasto ritrova il suo testo quando la riapri, anche dopo un po\'', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, DISCUSSIONE(true));
  await page.locator('.rispondi').nth(1).click();
  await page.keyboard.type('Ti teniamo il posto');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(800);
  await page.locator('.rispondi').nth(0).click();
  await page.waitForTimeout(800);
  expect(await risposta(page, 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
  // Oltre l'attesa dei campi che la pagina disegna da sé: la riapre l'utente, quando vuole.
  await page.waitForTimeout(15_500);
  await page.locator('.rispondi').nth(1).click();
  await expect.poll(() => risposta(page, 1).inputValue(), { timeout: 3000 }).toBe('Ti teniamo il posto');
  await expect(risposta(page, 1)).toBeFocused();
  expect(await risposta(page, 0).inputValue()).toBe('');
});

// #3377 — la casella di risposta è spesso una sola in tutta la pagina: nasce al clic su «Rispondi», o è quella dei
// commenti che si sposta sotto il messaggio. Il suo nome non dice a chi si rispondeva.
const MESSAGGI = [['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, va bene?']];
const UNA_CASELLA = ({ generale = false, sposta = false } = {}) => `<!doctype html><html><head><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif"><h1>Uscita di sabato sera con tutto il gruppo del corso</h1>
  <div id="fondo">${generale || sposta ? '<div class="box"><textarea name="risposta" class="generale" style="width:420px;height:60px"></textarea></div>' : ''}</div>
  ${MESSAGGI.map(([chi, cosa]) => `<article style="margin-bottom:16px"><p><b>${chi}</b> · <span class="ora">adesso</span></p><p>${cosa}</p><button class="rispondi">Rispondi</button></article>`).join('')}
  <script>
    for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora || 'adesso';
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', () => {
      let box = document.querySelector(${sposta} ? '.box' : 'article .box');
      if (!${sposta}) {
        if (box) box.remove();
        box = document.createElement('div'); box.className = 'box';
        box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea><button class="annulla">Annulla</button>';
        box.lastChild.addEventListener('click', () => box.remove());
      }
      b.after(box); box.querySelector('textarea').focus();
    });
  </script>
</body></html>`;

async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(1000);
}

for (const [nome, opz] of [['creata al clic', {}], ['creata al clic, con un commento generale dallo stesso nome', { generale: true }], ['unica, che si sposta sotto il messaggio', { sposta: true }]]) {
  test(`la risposta scritta a Carla non finisce altrove: casella ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, UNA_CASELLA(opz));
    await page.locator('.rispondi').nth(2).click();
    await page.keyboard.type('Certo, porta pure la torta!');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    if (opz.generale || opz.sposta) expect(await page.locator('.generale').inputValue(), 'il commento generale resta vuoto').toBe('');
    await page.locator('.rispondi').nth(0).click();
    await page.waitForTimeout(800);
    expect(await risposta(page, 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
    await page.locator('.rispondi').nth(2).click();
    await expect.poll(() => risposta(page, 2).inputValue(), { timeout: 4000 }).toBe('Certo, porta pure la torta!');
  });
}

test('con le caselle numerate in ordine, un messaggio nuovo in cima non porta la risposta a un\'altra persona', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif"><script>
    const m = ${JSON.stringify(MESSAGGI)};
    if (localStorage.nuovo) m.unshift(['Dario', 'Ho trovato un ristorante aperto fino a mezzanotte in centro']);
    m.forEach(([chi, cosa], i) => document.write('<article><p><b>' + chi + '</b></p><p>' + cosa + '</p><textarea id="risposta-' + i + '" style="width:420px;height:60px"></textarea></article>'));
  </script></body>`);
  await risposta(page, 1).click();
  await page.keyboard.type('Ti teniamo il posto');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.nuovo = '1'; });
  await ricarica(page);
  for (const i of [0, 1, 3]) expect(await risposta(page, i).inputValue()).toBe('');
});

test('in una chat con una casella sola il testo torna anche se intanto sono arrivati messaggi nuovi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif"><p>Buonasera, come posso aiutarla con il suo ordine di ieri?</p><p id="ultimo"></p>
    <textarea name="messaggio" style="width:420px;height:60px"></textarea>
    <script>document.getElementById('ultimo').textContent = localStorage.ultimo || '';</script></body>`);
  await page.locator('textarea').click();
  await page.keyboard.type('Il pacco è arrivato rotto');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.ultimo = 'È ancora lì? Fra cinque minuti questa conversazione si chiude'; });
  await page.reload();
  await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 8000 }).toBe('Il pacco è arrivato rotto');
});

test('chiusa e riscritta la stessa risposta, alla ricarica torna l\'ultima', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, UNA_CASELLA());
  await page.locator('.rispondi').nth(2).click();
  await page.keyboard.type('prima bozza');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.locator('.annulla').click();
  await page.evaluate(() => { localStorage.ora = 'un minuto fa'; for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora; });
  await page.waitForTimeout(2500);
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => risposta(page, 2).inputValue(), { timeout: 4000 }).toBe('prima bozza');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('seconda bozza');
  await page.waitForTimeout(1500);
  await ricarica(page);
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => risposta(page, 2).inputValue(), { timeout: 4000 }).toBe('seconda bozza');
});

for (const come of ['tolto dall\'elenco', 'cancellato con tutti gli altri']) {
  test(`un testo ${come} non torna quando si apre la sua casella nella pagina già aperta`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, DISCUSSIONE(true));
    await page.locator('.rispondi').nth(1).click();
    await page.keyboard.type('Ti teniamo il posto');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);

    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#testoCampiStato')).toHaveText('Un campo in una pagina');
    if (come.startsWith('tolto')) {
      await pref.locator('#testoCampiStato').click();
      await pref.locator('.tc-togli').click();
    } else {
      await pref.locator('#testoCampiCancella').click();
      await clickConfirm(pref, 'ok');
    }
    await expect.poll(() => quanti(app)).toBe(0);

    await page.bringToFront();
    await page.locator('.rispondi').nth(1).click();
    await page.waitForTimeout(1200);
    expect(await risposta(page, 1).inputValue()).toBe('');
  });
}

test('una casella minuscola o invisibile, come quelle con cui gli editor ricevono i tasti, non si conserva né si riempie', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px">
    <textarea name="nota" id="nota" style="width:300px;height:60px"></textarea>
    <textarea name="tasti" id="tasti" style="position:absolute;width:1px;height:1px;opacity:0"></textarea>
    <textarea name="trasparente" id="trasparente" style="width:300px;height:60px;opacity:0"></textarea>
    <script>if (localStorage.piccola) document.getElementById('nota').style.cssText = 'position:absolute;width:1px;height:1px';</script></body>`);
  for (const id of ['#tasti', '#trasparente']) {
    await page.locator(id).evaluate((el) => el.focus());
    await page.keyboard.type('battute di un editor');
  }
  await page.waitForTimeout(1500);
  expect(await quanti(app)).toBe(0);

  await page.locator('#nota').click();
  await page.keyboard.type('nota vera');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  // La stessa casella, dopo la ricarica, è diventata quella minuscola di un editor: lì non si scrive.
  await page.evaluate(() => { localStorage.piccola = '1'; });
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(1500);
  expect(await page.locator('#nota').inputValue()).toBe('');
});

test('un testo oltre il tetto non si conserva, e chi scrive lo sa', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#messaggio').click();
  await page.evaluate((n) => {
    const m = document.getElementById('messaggio');
    m.value = 'x'.repeat(n);
    m.dispatchEvent(new Event('input', { bubbles: true }));
  }, 1_000_001);
  await expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.testo || '', { timeout: 8000 })
    .toContain('Questo testo non si conserva: supera 1.000.000 caratteri');
  expect(await quanti(app)).toBe(0);
});

test('in Preferenze il conto si apre sui testi: si leggono, si copiano, se ne toglie uno e lo si rimette', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await scrivi(page, '#oggetto', 'Domanda sul reso');
  await scrivi(page, '#messaggio', `Buongiorno, ${'vorrei restituire il pacco. '.repeat(30)}Grazie`);
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(2);

  const pref = await openTab('filo://preferences/preferences.html');
  const sezione = pref.locator('#sec-testo-campi');
  const conto = sezione.locator('#testoCampiStato');
  await expect(conto).toHaveText('2 campi in una pagina');
  await expect(sezione.locator('#testoCampiElenco')).toBeHidden();
  await conto.click();
  const righe = sezione.locator('.tc-riga');
  await expect(righe).toHaveCount(2);
  const lunga = righe.filter({ hasText: 'Buongiorno' });
  await expect(lunga.locator('.doc-dove')).toContainText(new URL(page.url()).hostname);
  await expect(lunga.locator('.doc-dove')).toContainText('messaggio');
  // Lungo: tagliato a tre righe, il clic lo apre intero.
  const alta = async () => (await lunga.locator('.tc-testo').boundingBox()).height;
  const chiusa = await alta();
  await lunga.locator('.tc-testo').click();
  expect(await alta()).toBeGreaterThan(chiusa);
  await sezione.screenshot({ path: 'tests/.shots/testo-dei-campi-elenco.png' });

  await lunga.locator('.tc-copia').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('vorrei restituire il pacco.');

  const breve = righe.filter({ hasText: 'Domanda sul reso' });
  await breve.locator('.tc-togli').click();
  await expect(breve.locator('.doc-rimetti')).toBeVisible();
  await expect(conto).toHaveText('Un campo in una pagina');
  expect(await quanti(app)).toBe(1);
  await breve.locator('.doc-rimetti').click();
  await expect(breve.locator('.tc-togli')).toBeVisible();
  await expect(conto).toHaveText('2 campi in una pagina');
  expect(await quanti(app)).toBe(2);

  // Il campo tolto non torna alla ricarica, quello rimasto sì.
  await breve.locator('.tc-togli').click();
  await expect(conto).toHaveText('Un campo in una pagina');
  await page.bringToFront();
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await expect.poll(() => valore(page, '#messaggio')).toContain('vorrei restituire');
  expect(await valore(page, '#oggetto')).toBe('');
});

test('riavviato Filo, la scheda torna col testo che c\'era', async ({ testServer }) => {
  const url = testServer.html(PAGINA);
  const host = new URL(url).hostname;
  const userData = cartellaTemporanea('filo-testo-campi-');
  const lancia = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  const sulPosto = (w) => { try { return new URL(w.url()).hostname === host; } catch (_) { return false; } };
  let app = null;
  try {
    app = await lancia();
    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().find(sulPosto)), { timeout: 15000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    // La scheda deve essere già nella sessione; il testo no: Filo si chiude subito dopo l'ultimo tasto (#2378.1).
    await page.waitForTimeout(1300);
    await scrivi(page, '#messaggio', 'scritto prima che Filo si chiudesse');
    await chiudiApp(app);
    app = null;

    app = await lancia();
    let tornata = null;
    await expect.poll(() => Boolean(tornata = app.windows().find(sulPosto)), { timeout: 20000 }).toBe(true);
    await expect.poll(() => tornata.locator('#messaggio').inputValue().catch(() => ''), { timeout: 15000 }).toBe('scritto prima che Filo si chiudesse');
    await expect(tornata.locator('#ricevuto')).toHaveText('scritto prima che Filo si chiudesse');
  } finally {
    if (app) await chiudiApp(app);
    togliCartella(userData);
  }
});
