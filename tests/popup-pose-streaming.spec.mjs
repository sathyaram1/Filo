// #502 — il riquadro della risposta nasce vuoto e la risposta, la domanda dopo, lo zoom e la finestra gli cambiano lo
// spazio: la riga per scrivere deve restare dentro lo schermo e cliccabile, e il riquadro dove l'utente l'ha messo.
// Le altre pose (menu, selezioni ai bordi) stanno in popup-pose*.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { neiRiquadri, statoDi, conta, clicca, scrivi, tastieraDi } from './helpers/riquadri.mjs';

// Il tasto apre il riquadro con Traduci: quello della spiegazione estesa su un sito apre la chat della home (#2259), e
// la posa del riquadro è la stessa.
// Sui siti il riquadro sta nello strato sopra la scheda (#1509.1): le misure si prendono lì, nel mondo dei content
// script, in px della vista; sulle pagine di Filo è nel documento e le stesse funzioni lo trovano lì.
const valuta = (app, page, fn, frame = null) => neiRiquadri(app, page, fn, null, frame);
const testoDi = async (app, page, sel, frame = null) => (await statoDi(app, page, sel, frame))?.testo || '';
const valoreDi = async (app, page, sel, frame = null) => (await statoDi(app, page, sel, frame))?.valore ?? null;
const CASELLA = '.sn-popup .sn-popup-input';

// Un modello finto che manda una risposta lunga a pezzi: abbastanza da portare il riquadro al suo tetto, con le pause per
// guardarlo mentre cresce. `attesaMs`: quanto resta aperto e vuoto prima.
async function preparaProvider(app, attesaMs = 300) {
  await app.evaluate(async (_electron, attesa) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash', [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const pezzi = Array.from({ length: 12 }, (_, i) =>
      `Paragrafo ${i + 1}: una spiegazione distesa della parola selezionata, con abbastanza testo da far crescere il riquadro fino al suo tetto di altezza. `);
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...globalThis.SN_PROVIDER_OPENROUTER,
      streamComplete: async ({ onDelta }) => {
        await new Promise((r) => setTimeout(r, attesa));
        for (const p of pezzi) {
          onDelta(p);
          await new Promise((r) => setTimeout(r, 40));
        }
        return { text: pezzi.join(''), usage: {} };
      },
    };
  }, attesaMs);
}

// La dissolvenza d'ingresso scivola di 2px: chi misura prima che finisca legge una posizione che nessuno ha deciso.
const attendiIngresso = (app, page, frame = null) => valuta(app, page, async () => {
  const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
  const root = T ? T.trova('.sn-popup') : document.querySelector('.sn-popup');
  if (!root?.getAnimations) return;
  await Promise.all(root.getAnimations().map((a) => a.finished.catch(() => {})));
}, frame);
const rispostaFinita = (app, page, frame = null) => expect
  .poll(() => testoDi(app, page, '.sn-popup .sn-popup-meta', frame), { timeout: 20_000 }).toContain('€');

const misura = () => {
  const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
  const root = T ? T.trova('.sn-popup') : document.querySelector('.sn-popup');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const i = root.querySelector('.sn-popup-input').getBoundingClientRect();
  const s = root.querySelector('.sn-popup-send').getBoundingClientRect();
  const c = root.querySelector('.sn-popup-compose').getBoundingClientRect();
  return {
    vh: window.innerHeight,
    vw: window.innerWidth,
    // Senza la trasformazione: la compensazione dello zoom ne mette una anche al 125% dello schermo di sistema.
    larghezzaDiLayout: root.offsetWidth,
    top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height,
    inputTop: i.top, inputBottom: i.bottom, inputHeight: i.height, sendRight: s.right, composeBottom: c.bottom,
    corpo: root.querySelector('.sn-popup-body').getBoundingClientRect().height,
    ancoratoSopra: !!root.style.bottom && root.style.bottom !== 'auto',
  };
};

// Da dove il riquadro, o la riga per scrivere, sta uscendo. Vuoto = è tutto dentro. Il primo controllo è sul riquadro
// stesso: sotto la somma dei minimi dei suoi pezzi la riga per scrivere ne sporgerebbe.
const fuoriDaiBordi = (m) => {
  if (!m) return ['riquadro sparito'];
  const fuori = [];
  const esce = (cosa, px, tolleranza = 1) => { if (px > tolleranza) fuori.push(`${cosa} di ${Math.round(px)}px`); };
  esce('riga per scrivere oltre il bordo del riquadro', m.composeBottom - m.bottom);
  esce('fondo oltre il bordo', m.bottom - m.vh);
  esce('cima oltre il bordo', -m.top);
  esce('riga per scrivere sotto il bordo', m.inputBottom - m.vh, 0);
  esce('riga per scrivere sopra il bordo', -m.inputTop, 0);
  esce('destra oltre il bordo', m.right - m.vw);
  esce('sinistra oltre il bordo', -m.left);
  esce('tasto di invio oltre il bordo destro', m.sendRight - m.vw);
  return fuori;
};

// Sotto il cursore, al centro della casella e del tasto di invio, ci sono davvero loro.
const cliccabili = () => {
  const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
  const root = T ? T.trova('.sn-popup') : document.querySelector('.sn-popup');
  return ['.sn-popup-input', '.sn-popup-send'].filter((sel) => {
    const e = root && root.querySelector(sel);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const el = T ? T.daPunto(x, y) : document.elementFromPoint(x, y);
    return !!el && (el === e || e.contains(el));
  });
};
const TUTTI = ['.sn-popup-input', '.sn-popup-send'];

// Il successo di ogni caso: tutto dentro, e la domanda dopo si scrive e si manda.
async function tuttoUsabile(app, page, cosa, frame = null) {
  await expect.poll(async () => fuoriDaiBordi(await valuta(app, page, misura, frame)), { timeout: 5000, message: cosa }).toEqual([]);
  expect(await valuta(app, page, cliccabili, frame), `${cosa}: casella e tasto di invio si cliccano`).toEqual(TUTTI);
}

// Guarda il riquadro mentre la risposta arriva: nessun istante fuori dallo schermo.
async function guardaCrescere(app, page) {
  const visti = [];
  const finoA = Date.now() + 20_000;
  while (Date.now() < finoA) {
    const m = await valuta(app, page, misura);
    if (!m) break;
    visti.push(m);
    if ((await testoDi(app, page, '.sn-popup .sn-popup-meta')).includes('€')) break;
    await page.waitForTimeout(60);
  }
  expect(visti.filter((m) => m.bottom > m.vh + 1 || m.top < -1 || m.left < -1 || m.right > m.vw + 1).slice(0, 3), 'fuori dallo schermo durante la risposta').toEqual([]);
  return visti;
}

const PAGINA = `<!doctype html><meta charset="utf-8">
<style>
  body { margin: 0; font: 16px/1.6 system-ui, sans-serif; }
  #riempitivo { height: 300vh; padding: 20px; }
  #bersaglio { position: fixed; left: 40px; top: 75vh; font-size: 20px; }
</style>
<div id="riempitivo">Testo di contorno, serve solo a dare corpo alla pagina.</div>
<p id="bersaglio">supercalifragilistico</p>`;

// Doppio clic sulla parola, poi quello che fa la scorciatoia dopo aver riconosciuto il tasto.
async function scorciatoia(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__filoShortcuts.dispatch('translate-selection', BrowserWindow.getAllWindows().find((w) => w._filoTabs));
  });
}
async function sullaParola(app, page, frame = null) {
  const dove = frame || page;
  await dove.locator('#bersaglio').dblclick();
  await expect.poll(() => dove.evaluate(() => String(window.getSelection())), { timeout: 5000 }).toContain('supercalifragilistico');
  // Il fuoco nella riga per scrivere spegne la selezione della pagina: il rettangolo si legge prima.
  const parola = await dove.evaluate(() => { const r = window.getSelection().getRangeAt(0).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; });
  await scorciatoia(app);
  await expect.poll(() => conta(app, page, '.sn-popup', frame), { timeout: 10_000 }).toBeGreaterThan(0);
  await attendiIngresso(app, page, frame);
  return parola;
}

test('scorciatoia su una parola in basso: il riquadro cresce dentro lo schermo, la parola si legge, e si continua da tastiera', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await preparaProvider(app, 4000);
  const parola = await sullaParola(app, page);
  const daVuoto = await valuta(app, page, misura);
  expect(daVuoto.height, 'la risposta è arrivata prima della misura da vuoto').toBeLessThan(350);
  const visti = await guardaCrescere(app, page);
  expect(Math.max(...visti.map((m) => m.height)), 'il riquadro non è cresciuto').toBeGreaterThan(daVuoto.height + 100);
  await rispostaFinita(app, page);
  await tuttoUsabile(app, page, 'a risposta finita');
  const m = await valuta(app, page, misura);
  expect(m.bottom, 'il riquadro copre la parola').toBeLessThanOrEqual(parola.top + 0.5);
  expect(parola.top - m.bottom, 'il riquadro si è allontanato dalla parola').toBeLessThanOrEqual(12);

  // Il cursore è già nella riga per scrivere: tastiera e basta.
  const tastiera = (await tastieraDi(app, page)).keyboard;
  await tastiera.type('e questo cosa vuol dire?');
  await expect.poll(() => valoreDi(app, page, CASELLA)).toBe('e questo cosa vuol dire?');
  // Chiuso il riquadro la parola torna selezionata: la cosa dopo si fa senza rifare la selezione.
  await tastiera.press('Escape');
  await expect.poll(() => conta(app, page, '.sn-popup')).toBe(0);
  await expect.poll(() => page.evaluate(() => String(window.getSelection())), { timeout: 3000 }).toContain('supercalifragilistico');
});

// La scorciatoia ancora il riquadro al fondo della selezione, che può stare sotto la piega; lo zoom massimo lascia poco
// più di 150px di altezza.
test('selezione che prosegue sotto la piega, e zoom al massimo: il riquadro nasce e resta dentro lo schermo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await preparaProvider(app, 1000);
  const lunga = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.6 system-ui}</style>
    <div style="height:60vh;padding:20px">Intestazione della pagina.</div>
    <p id="lungo" style="padding:0 20px">${'Un paragrafo che comincia in fondo alla finestra e prosegue ben oltre la piega, tanto da avere il fondo fuori dallo schermo. '.repeat(40)}</p>`);
  const fuori = await lunga.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('#lungo'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    return range.getBoundingClientRect().bottom - window.innerHeight;
  });
  expect(fuori).toBeGreaterThan(0);
  await scorciatoia(app);
  await expect.poll(() => conta(app, lunga, '.sn-popup'), { timeout: 10_000 }).toBeGreaterThan(0);
  await attendiIngresso(app, lunga);
  expect(fuoriDaiBordi(await valuta(app, lunga, misura)), 'nasce già fuori').toEqual([]);
  await rispostaFinita(app, lunga);
  await tuttoUsabile(app, lunga, 'sotto la piega');

  const page = await testServer.openReady(openTab, PAGINA);
  await zoomScheda(app, 5);
  await expect.poll(() => page.evaluate(() => window.innerHeight), { timeout: 5000 }).toBeLessThan(220);
  await sullaParola(app, page);
  await rispostaFinita(app, page);
  await tuttoUsabile(app, page, 'zoom al massimo');
  await scrivi(app, page, CASELLA, 'e adesso?');
  await expect.poll(() => valoreDi(app, page, CASELLA)).toBe('e adesso?');
});

// Dentro un riquadro incorporato basso e stretto (i box dei commenti) il browser taglierebbe ciò che esce: dal #1509.1 il
// popup sta nello strato sopra la scheda.
test('scorciatoia dentro un riquadro incorporato basso e stretto: la risposta si legge e la domanda dopo, anche lunga, si manda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const src = testServer.html('<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;font:16px/1.5 system-ui}</style><p id="bersaglio">supercalifragilistico</p>');
  const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><h1>Pagina con un riquadro</h1>
    <iframe src="${src}" style="width:280px;height:130px;border:1px solid #ccc"></iframe>`);
  await preparaProvider(app, 1000);
  await expect.poll(() => page.frames().some((f) => f.url() === src), { timeout: 8000 }).toBe(true);
  const frame = page.frames().find((f) => f.url() === src);
  await sullaParola(app, page, frame);
  expect((await statoDi(app, page, '.sn-popup', frame))?.nelloStrato, 'il popup non sta nello strato sopra la scheda').toBe(true);
  expect(fuoriDaiBordi(await valuta(app, page, misura, frame)), 'nasce già fuori').toEqual([]);
  await rispostaFinita(app, page, frame);
  expect((await valuta(app, page, misura, frame)).corpo, 'della risposta si legge una fessura').toBeGreaterThan(100);
  expect(await testoDi(app, page, '.sn-popup .sn-msg-assistant .sn-msg-text', frame)).toContain('Paragrafo 12');
  const dove = await clicca(app, page, CASELLA, { frame });
  await dove.keyboard.type(DOMANDA, { delay: 0 });
  await expect.poll(() => valoreDi(app, page, CASELLA, frame)).toBe(DOMANDA);
  await tuttoUsabile(app, page, 'con la domanda lunga', frame);
});

const DOMANDA = 'e questo invece cosa vorrebbe dire nel contesto della frase che avevo selezionato prima, e in che modo cambia se la frase parlasse di altro? aggiungi anche un esempio pratico che si capisca subito';

// Ctrl +/-, pinch e rotella passano tutti dallo zoom della scheda.
async function zoomScheda(app, fattore) {
  await app.evaluate(({ BrowserWindow }, f) => {
    for (const t of BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs) {
      try { t.view.webContents.setZoomFactor(f); } catch (_) {}
    }
  }, fattore);
}

// Con la finestra di prova fuori schermo `setBounds` non arriva al renderer: `setViewportSize` gli dà la stessa cosa,
// una vista più piccola e un `resize`.
async function finestra(page, { width, height }) {
  const ora = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  await page.setViewportSize({ width: width || ora.width, height: height || ora.height });
  await expect.poll(() => page.evaluate(() => [window.innerWidth, window.innerHeight]), { timeout: 5000 })
    .toEqual([width || ora.width, height || ora.height]);
}

// Nella home, dove il riquadro sta nel documento: ogni apertura chiude quella di prima.
async function casa(openTab) {
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  return page;
}
async function apri(app, page, frazione, { finita = true } = {}) {
  await page.evaluate((f) => {
    window.SN_POPUP.close();
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: 'parola', sentence: 'una frase con parola dentro' },
      anchor: { x: 120, y: Math.round(window.innerHeight * f) },
      title: 'Approfondisci',
    });
  }, frazione);
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 8000 }).toBe(1);
  if (finita) await rispostaFinita(app, page);
  await attendiIngresso(app, page);
  return valuta(app, page, misura);
}

async function trascina(page, dx, dy) {
  const hb = await page.locator('.sn-popup-header').boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + hb.width / 2 + dx, hb.y + hb.height / 2 + dy, { steps: 10 });
  await page.mouse.up();
}

test('mentre la risposta arriva il riquadro non salta, e spostato dall\'utente non si stira e resta dov\'è', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await casa(openTab);
  // Attesa lunga: il trascinamento avviene col riquadro ancora vuoto, o non si distingue la crescita da uno stiramento.
  await preparaProvider(app, 4000);
  const daVuoto = await apri(app, page, 0.5, { finita: false });
  expect(daVuoto.height, 'la risposta è arrivata prima della misura da vuoto').toBeLessThan(350);
  const visti = await guardaCrescere(app, page);
  expect([...new Set(visti.map((m) => Math.round(m.top)))], 'la cima si è mossa').toEqual([Math.round(daVuoto.top)]);
  await tuttoUsabile(app, page, 'a metà finestra');
  await expect(page.locator('.sn-popup .sn-msg-assistant .sn-msg-text').last()).toContainText('Paragrafo 12', { timeout: 5000 });

  // Posato sopra la parola il riquadro è agganciato col fondo; preso in mano, passa alla cima.
  const prima = await apri(app, page, 0.75, { finita: false });
  await trascina(page, -60, -120);
  const dopo = await valuta(app, page, misura);
  expect(dopo.top).toBeLessThan(prima.top - 60);
  expect(dopo.left).toBeLessThan(prima.left - 30);
  expect(Math.abs(dopo.height - prima.height), 'si è stirato').toBeLessThanOrEqual(2);
  await rispostaFinita(app, page);
  expect(Math.round((await valuta(app, page, misura)).left)).toBe(Math.round(dopo.left));
  await tuttoUsabile(app, page, 'spostato, a risposta finita');
});

// Lo spazio può cambiare dopo la posa: il riquadro si stringe per starci, e quando torna riprende la sua misura.
test('zoom, finestra bassa o stretta col riquadro aperto, ancorato o spostato: resta usabile, e tornato lo spazio torna com\'era', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const page = await casa(openTab);
  await preparaProvider(app);
  for (const [nome, { spostato, cambia, ripristina }] of Object.entries({
    'zoom al 150%': { cambia: () => zoomScheda(app, 1.5), ripristina: () => zoomScheda(app, 1) },
    'finestra bassa': { cambia: () => finestra(page, { height: 420 }) },
    'finestra stretta': { cambia: () => finestra(page, { width: 300 }) },
    'finestra bassa, riquadro spostato': { spostato: true, cambia: () => finestra(page, { height: 380 }) },
  })) {
    const prima = await apri(app, page, 0.75);
    expect(prima.larghezzaDiLayout, nome).toBeGreaterThan(300);
    if (spostato) await trascina(page, -80, -140);
    await cambia();
    await expect.poll(() => page.evaluate(() => window.innerWidth + window.innerHeight), { timeout: 5000, message: nome }).toBeLessThan(prima.vw + prima.vh - 50);
    await tuttoUsabile(app, page, nome);
    await scrivi(app, page, CASELLA, 'e adesso?');
    await expect.poll(() => valoreDi(app, page, CASELLA)).toBe('e adesso?');
    if (ripristina) await ripristina(); else await finestra(page, { width: prima.vw, height: prima.vh });
    await expect.poll(async () => { const m = await valuta(app, page, misura); return m.height > prima.height - 3 && m.larghezzaDiLayout === prima.larghezzaDiLayout; },
      { timeout: 5000, message: `${nome}: tornato lo spazio, il riquadro è rimasto stretto` }).toBe(true);
    await tuttoUsabile(app, page, `${nome}, tornato lo spazio`);
  }
});

// A crescere è anche la riga per scrivere, con una domanda di più righe.
test('in una finestra bassa il riquadro nasce usabile, la domanda lunga non esce, e cancellata ridà lo spazio alla risposta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await casa(openTab);
  await preparaProvider(app);
  const alta = await page.evaluate(() => window.innerHeight);
  await finestra(page, { height: 260 });
  await apri(app, page, 0.75);
  await tuttoUsabile(app, page, 'finestra di 260px');

  const casella = page.locator(CASELLA);
  for (const [altezza, frazione, spostato] of [[480, 0.5], [380, 0.65], [460, 0.6, true]]) {
    const nome = `finestra di ${altezza}px, parola a ${frazione}${spostato ? ', riquadro spostato' : ''}`;
    await finestra(page, { height: spostato ? alta : altezza });
    await apri(app, page, frazione);
    if (spostato) { await trascina(page, 40, 180); await finestra(page, { height: altezza }); }
    await tuttoUsabile(app, page, nome);
    const prima = await valuta(app, page, misura);
    await casella.click();
    await casella.pressSequentially(DOMANDA, { delay: 0 });
    expect((await valuta(app, page, misura)).inputHeight, `${nome}: la casella non si è allungata`).toBeGreaterThan(80);
    await tuttoUsabile(app, page, `${nome}, domanda lunga`);
    await casella.fill('');
    await expect.poll(async () => { const m = await valuta(app, page, misura); return m.corpo > prima.corpo - 5 && m.inputHeight <= prima.inputHeight + 0.5; },
      { timeout: 5000, message: `${nome}: cancellata la domanda, la risposta è rimasta schiacciata` }).toBe(true);
  }
  await casella.fill(DOMANDA);
  await page.locator('.sn-popup .sn-popup-send').click();
  await expect(page.locator('.sn-popup .sn-msg-user .sn-msg-text').last()).toContainText('cosa vorrebbe dire', { timeout: 5000 });
});

// La compensazione dello zoom scala il riquadro: il limite del trascinamento deve misurare l'ingombro visibile, in tutti e
// due i versi, e prendere in mano un riquadro agganciato col fondo non lo deve far saltare.
test('pagina rimpicciolita o ingrandita e riquadro trascinato in fondo: segue il mouse, arriva al bordo e non lo passa', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await casa(openTab);
  await preparaProvider(app);
  for (const [zoom, frazione] of [[0.5, 0.85], [1.5, 0.3]]) {
    const nome = `zoom al ${zoom * 100}%`;
    const prima = await apri(app, page, frazione);
    if (zoom < 1) expect(prima.ancoratoSopra, 'il riquadro non si è posato sopra la parola').toBe(true);
    await zoomScheda(app, zoom);
    await expect.poll(() => page.evaluate(() => window.innerHeight), { timeout: 5000 })[zoom < 1 ? 'toBeGreaterThan' : 'toBeLessThan'](prima.vh);
    // La posa si rifà dopo il cambio, non nello stesso fotogramma: due letture uguali di fila.
    let letta = null;
    await expect.poll(async () => {
      const m = await valuta(app, page, misura);
      const ora = `${Math.round(m.top)}/${Math.round(m.height)}`;
      const ferma = ora === letta;
      letta = ora;
      return ferma && fuoriDaiBordi(m).length === 0;
    }, { timeout: 8000, message: nome }).toBe(true);
    if (zoom < 1) {
      const preso = await valuta(app, page, misura);
      await trascina(page, 0, 60);
      expect(Math.abs((await valuta(app, page, misura)).top - (preso.top + 60)), 'è saltato invece di seguire il mouse').toBeLessThan(24);
    }
    const m = await valuta(app, page, misura);
    await trascina(page, 0, m.vh - m.top - 10);
    await tuttoUsabile(app, page, `${nome}, trascinato in fondo`);
    const fine = await valuta(app, page, misura);
    expect(Math.round(fine.vh - fine.bottom), `${nome}: si ferma prima del bordo`).toBeLessThanOrEqual(zoom > 1 ? 8 : 20);
    await zoomScheda(app, 1);
    await expect.poll(() => page.evaluate(() => window.innerHeight), { timeout: 5000 }).toBe(prima.vh);
  }
});
