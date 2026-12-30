// #1296.1 — Un seguito in attesa sembra già mandato: non si perde con la pagina. Ricaricata la scheda torna nella
// casella com'era (testo e immagine); chiusa la scheda resta nella conversazione, dopo la risposta alla domanda di prima.
// Il modello è finto (helpers/copione.mjs): il seguito si scrive mentre Filo lavora.

import { test, expect } from './fixtures/electron.mjs';
import { newtabPage, configureModel, copione, lascia, quadratoPronto, ripristina } from './helpers/copione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

// Il primo turno lavora finché la prova non lo lascia andare: a tempo, su una macchina carica finiva prima che la foto
// fosse incollata, e il seguito partiva da sé invece di aspettare (#3118).
const TRATTENUTO = { pensa: ['Ci penso. '], trattieni: ['pensa'], testo: 'Prima risposta.' };
const LENTO = { pensa: ['Ci penso. ', 'Ancora. ', 'Quasi. ', 'Ecco. '], ogni: 700, testo: 'Prima risposta.' };

async function incollaFoto(page) {
  await page.evaluate(async () => {
    const cv = new OffscreenCanvas(16, 16);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#5a8';
    ctx.fillRect(0, 0, 16, 16);
    const blob = await cv.convertToBlob({ type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'foto.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5_000 });
}

async function seguitoMentreLavora(page, testo, { foto = false } = {}) {
  await page.locator('#input').fill('prima domanda');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 15_000 });
  if (foto) await incollaFoto(page);
  await page.locator('#input').fill(testo);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-user.dash-bubble-attesa', { hasText: testo })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#input')).toHaveValue('');
}

const messaggiDellaChat = (app, testo) => app.evaluate(async (_e, t) => {
  const elenco = await globalThis.SN_FILO_CHATS.list();
  for (const c of elenco) {
    const chat = await globalThis.SN_FILO_CHATS.get(c.id);
    if (chat && chat.messages.some((m) => m.text === t)) return chat.messages.map((m) => `${m.role}: ${m.text}${m.images ? ` [${m.images}]` : ''}`);
  }
  return [];
}, testo);

const idDellaChat = (app, testo) => app.evaluate(async (_e, t) => {
  for (const c of await globalThis.SN_FILO_CHATS.list()) {
    const chat = await globalThis.SN_FILO_CHATS.get(c.id);
    if (chat && chat.messages.some((m) => m.text === t)) return c.id;
  }
  return null;
}, testo);

test('ricaricata la pagina, il seguito con un\'immagine torna nella casella com\'era', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const page = await newtabPage(app);
    await configureModel(app);
    await copione(app, [TRATTENUTO,{ testo: 'Risposta al seguito.' }]);
    await seguitoMentreLavora(page, 'seguito importante', { foto: true });
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#input')).toHaveValue('seguito importante', { timeout: 10_000 });
    await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1);
    await page.screenshot({ path: 'tests/.shots/chat-seguito-ricarica.png' });
    // Ripreso una volta: un altro ricaricamento non lo raddoppia, e la casella lo tiene finché c'è la pagina.
    await lascia(app, 'pensa');
    await expect.poll(() => messaggiDellaChat(app, 'prima domanda'), { timeout: 15_000 }).toContain('filo: Prima risposta.');
    await page.waitForTimeout(1_500);
    expect(await app.evaluate(() => globalThis.__messaggi.length)).toBe(1);
    await page.locator('#input').fill('');
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1_500);
    await expect(page.locator('#input')).toHaveValue('');
  } finally {
    await ripristina(app);
  }
});

test('ricaricata la pagina, un seguito di sole parole torna nella casella e non parte due volte', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const page = await newtabPage(app);
    await configureModel(app);
    await copione(app, [TRATTENUTO,{ testo: 'Risposta al seguito.' }]);
    await seguitoMentreLavora(page, 'e anche il meteo');
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#input')).toHaveValue('e anche il meteo', { timeout: 10_000 });
    // La prima risposta arriva nell'archivio; il seguito, ripreso dalla pagina, non entra in quel turno.
    await lascia(app, 'pensa');
    await expect.poll(() => messaggiDellaChat(app, 'prima domanda'), { timeout: 15_000 }).toContain('filo: Prima risposta.');
    expect(await messaggiDellaChat(app, 'prima domanda')).not.toContain('user: e anche il meteo');
    expect(await app.evaluate(() => globalThis.__messaggi.length)).toBe(1);
  } finally {
    await ripristina(app);
  }
});

// #1700.1 — Un seguito tornato nella casella è di nuovo dell'utente: chiusa la scheda la conversazione non lo ha.
const chiudiLaScheda = async (app, shell) => {
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.closeTab(tm.activeId);
  });
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await new Promise((ok) => setTimeout(ok, 1_500));
};
const FERMATO = { passo: LENTO, fai: async (page) => {
  await quadratoPronto(page);
  await page.locator('#stopBtn').click();
} };
const FALLITO = {
  passo: { ...LENTO, errore: 'guasto di prova' },
  fai: (page) => expect(page.locator('button', { hasText: 'Riprova' })).toBeVisible({ timeout: 15_000 }),
};
// Il turno continua anche a scheda chiusa, e i seguiti si scrivono quando finisce: prima si aspetta la sua risposta.
const RIMESSO = { passo: LENTO, dopo: 'filo: Prima risposta.', fai: async (page) => {
  await page.locator('.dash-bubble-attesa').click({ button: 'right' });
  await menuDi(page).locator('.sn-menu').getByText('Rimetti nella casella').click();
} };
const tornaENonResta = async ({ app, shell, openTab }, { passo, fai, dopo = 'user: prima domanda' }, foto = false) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [passo, { testo: 'Risposta al seguito.' }]);
    const page = await openTab('filo://newtab/');
    await seguitoMentreLavora(page, 'seguito ripensato', { foto });
    await fai(page);
    await expect(page.locator('#input')).toHaveValue('seguito ripensato', { timeout: 10_000 });
    await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(foto ? 1 : 0);
    await chiudiLaScheda(app, shell);
    await expect.poll(() => messaggiDellaChat(app, 'prima domanda'), { timeout: 15_000 }).toContain(dopo);
    await new Promise((ok) => setTimeout(ok, 1_000));
    expect((await messaggiDellaChat(app, 'prima domanda')).filter((m) => m.includes('seguito ripensato'))).toEqual([]);
  } finally {
    await ripristina(app);
  }
};
// Titoli e funzioni scritti per intero: scripts/lib/conta-prove.mjs riconosce solo così un caso.
test('fermato il turno, il seguito torna nella casella e a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, FERMATO));
test('fermato il turno, il seguito con la foto torna nella casella e a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, FERMATO, true));
test('fallito il turno, il seguito torna nella casella e a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, FALLITO));
test('fallito il turno, il seguito con la foto torna nella casella e a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, FALLITO, true));
test('con «Rimetti nella casella» il seguito a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, RIMESSO));
test('con «Rimetti nella casella» il seguito con la foto a scheda chiusa non resta nella conversazione',
  async ({ app, shell, openTab }) => tornaENonResta({ app, shell, openTab }, RIMESSO, true));

test('un seguito tornato nella casella e rimandato sta nella conversazione una volta sola, anche a scheda chiusa', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [LENTO, { testo: 'Risposta al seguito.' }]);
    const page = await openTab('filo://newtab/');
    await seguitoMentreLavora(page, 'seguito ripensato', { foto: true });
    await FERMATO.fai(page);
    await expect(page.locator('#input')).toHaveValue('seguito ripensato', { timeout: 10_000 });
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toBeVisible({ timeout: 15_000 });
    await chiudiLaScheda(app, shell);
    expect((await messaggiDellaChat(app, 'prima domanda')).filter((m) => m.includes('seguito ripensato'))).toEqual(['user: seguito ripensato [1]']);
  } finally {
    await ripristina(app);
  }
});

test('chiusa la scheda, il seguito resta nella conversazione dopo la risposta di prima', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [TRATTENUTO,{ testo: 'Risposta al seguito.' }]);
    const page = await openTab('filo://newtab/');
    await seguitoMentreLavora(page, 'seguito con la foto', { foto: true });
    const foto = await page.locator('.dash-bubble-attesa img.dash-bubble-img').getAttribute('src');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
      tm.closeTab(tm.activeId);
    });
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await lascia(app, 'pensa');
    await expect.poll(() => messaggiDellaChat(app, 'prima domanda'), { timeout: 20_000 })
      .toEqual(['user: prima domanda', 'filo: Prima risposta.', 'user: seguito con la foto [1]']);
    // Come un messaggio mandato: riaperta la conversazione, la foto è nella sua bolla, non «non conservata».
    const id = await idDellaChat(app, 'prima domanda');
    const riaperta = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
    const bolla = riaperta.locator('.dash-bubble-user', { hasText: 'seguito con la foto' });
    await expect(bolla.locator('img.dash-bubble-img')).toHaveAttribute('src', foto, { timeout: 10_000 });
    await expect(riaperta.locator('.dash-thread')).not.toContainText('non conservata');
  } finally {
    await ripristina(app);
  }
});

// Un seguito già partito non è più in attesa: né un ricaricamento né la scheda chiusa lo rimettono in giro.
test('un seguito partito a turno finito non torna nella casella al ricaricamento, e a scheda chiusa non si ripete', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [TRATTENUTO,{ testo: 'Risposta al seguito.' }]);
    const page = await openTab('filo://newtab/');
    // Con la foto il turno non lo legge: parte dalla pagina quando il turno finisce.
    await seguitoMentreLavora(page, 'seguito che parte dopo', { foto: true });
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2_000);
    await expect(page.locator('#input')).toHaveValue('');
    await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(0);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
      tm.closeTab(tm.activeId);
    });
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await new Promise((ok) => setTimeout(ok, 1_500));
    expect((await messaggiDellaChat(app, 'prima domanda')).filter((m) => m.includes('seguito che parte dopo'))).toHaveLength(1);
  } finally {
    await ripristina(app);
  }
});

test('un seguito letto dal turno in corso non torna nella casella al ricaricamento, e a scheda chiusa non si ripete', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [
      { pensa: ['Metto il timer. '], ogni: 200, dopoStrumenti: 2_000, strumenti: [{ id: 'b1', name: 'TIMER', arguments: '{"secondi":120,"etichetta":"Pasta"}' }] },
      { testo: 'Timer messo, e ho letto anche il seguito.' },
    ]);
    const page = await openTab('filo://newtab/');
    await page.locator('#input').fill('metti un timer di due minuti');
    await page.locator('#input').press('Enter');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await page.locator('#input').fill('e poi dimmi che ore sono');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'ho letto anche il seguito' })).toBeVisible({ timeout: 15_000 });
    expect(await app.evaluate(() => globalThis.__messaggi.length)).toBe(2);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2_000);
    await expect(page.locator('#input')).toHaveValue('');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
      tm.closeTab(tm.activeId);
    });
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await new Promise((ok) => setTimeout(ok, 1_500));
    expect((await messaggiDellaChat(app, 'metti un timer di due minuti')).filter((m) => m.includes('e poi dimmi che ore sono'))).toHaveLength(1);
  } finally {
    await ripristina(app);
  }
});

// #2173 — Un turno lento a partire (i cambi chiesti alla rete prima del modello) legge il seguito già alla prima
// chiamata: il comando secco di quella chiamata non chiude il turno, o il seguito resta senza risposta.
test('un seguito letto prima della prima chiamata riceve la sua risposta anche dopo un comando secco', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await app.evaluate(() => {
      globalThis.__fetchPrimaDeiCambi = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        if (/frankfurter/.test(String(url))) {
          await new Promise((ok) => setTimeout(ok, 1_500));
          return new Response(JSON.stringify({ base: 'EUR', date: '2026-11-04', rates: { USD: 1.08 } }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return globalThis.__fetchPrimaDeiCambi(url, init);
      };
    });
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [
      { strumenti: [{ id: 'b1', name: 'TIMER', arguments: '{"secondi":120,"etichetta":"Pasta"}' }] },
      { testo: 'Timer messo, e sono le cinque.' },
    ]);
    const page = await openTab('filo://newtab/');
    await page.locator('#input').fill('metti un timer di due minuti');
    await page.locator('#input').press('Enter');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await page.locator('#input').fill('e poi dimmi che ore sono');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
    const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
    expect(chiamate).toHaveLength(2);
    expect(chiamate[0]).toContain('e poi dimmi che ore sono');
    await expect(page.locator('#input')).toHaveValue('');
  } finally {
    await app.evaluate(() => { if (globalThis.__fetchPrimaDeiCambi) globalThis.fetch = globalThis.__fetchPrimaDeiCambi; });
    await ripristina(app);
  }
});

// #2173.1 — La stessa regola per il modello che scrive le azioni nel testo (formato vecchio): il timer senza esito da
// leggere non chiude il turno finché il seguito non ha avuto la sua chiamata.
const TIMER_NEL_TESTO = JSON.stringify({ text: '', actions: [{ type: 'TIMER', secondi: 120, etichetta: 'Pasta' }] });

async function timerConSeguito(app, page, { lettoPrima }) {
  await page.locator('#input').fill('metti un timer di due minuti');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await page.locator('#input').fill('e poi dimmi che ore sono');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#input')).toHaveValue('');
  const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
  expect(chiamate).toHaveLength(2);
  if (lettoPrima) expect(chiamate[0]).toContain('e poi dimmi che ore sono');
  else expect(chiamate[0]).not.toContain('e poi dimmi che ore sono');
  // La seconda chiamata è lo stesso turno: porta il comando, il suo esito e il seguito.
  expect(chiamate[1]).toContain('e poi dimmi che ore sono');
  expect(chiamate[1]).toContain(JSON.stringify(TIMER_NEL_TESTO).slice(1, -1));
  expect(chiamate[1]).toContain('qui sopra ci sono gli esiti');
  if (!lettoPrima) expect(chiamate[1]).toContain('mentre lavoravi');
}

// I cambi chiesti alla rete prima del modello, rallentati: il seguito entra già nella prima chiamata.
async function cambiLenti(app) {
  await app.evaluate(() => {
    globalThis.__fetchPrimaDeiCambi = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (/frankfurter/.test(String(url))) {
        await new Promise((ok) => setTimeout(ok, 1_500));
        return new Response(JSON.stringify({ base: 'EUR', date: '2026-11-04', rates: { USD: 1.08 } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return globalThis.__fetchPrimaDeiCambi(url, init);
    };
  });
}
const reteDiPrima = (app) => app.evaluate(() => { if (globalThis.__fetchPrimaDeiCambi) globalThis.fetch = globalThis.__fetchPrimaDeiCambi; });

async function domandaESeguito(page, domanda) {
  await page.locator('#input').fill(domanda);
  await page.locator('#input').press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await page.locator('#input').fill('e poi dimmi che ore sono');
  await page.locator('#input').press('Enter');
}

test('formato vecchio: un seguito letto prima della prima chiamata riceve la risposta dopo un comando secco', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [{ testo: TIMER_NEL_TESTO }, { testo: 'Timer messo, e sono le cinque.' }]);
    const page = await openTab('filo://newtab/');
    await timerConSeguito(app, page, { lettoPrima: true });
  } finally {
    await reteDiPrima(app);
    await ripristina(app);
  }
});

// #2173.2 — Il seguito ha un giro solo: un modello che riscrive le azioni nel testo anche dopo averlo letto non fa
// ripartire il turno (e il timer) fino al tetto dei giri.
test('formato vecchio: il modello che riscrive il comando anche al secondo passo chiude il turno lì', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    const timerDiNuovo = JSON.stringify({ text: 'Timer messo, e sono le cinque.', actions: [{ type: 'TIMER', secondi: 120, etichetta: 'Pasta' }] });
    // L'ultimo passo del copione si ripete: senza il freno ogni chiamata rifarebbe il timer.
    await copione(app, [{ testo: TIMER_NEL_TESTO }, { testo: timerDiNuovo }]);
    const page = await openTab('filo://newtab/');
    await domandaESeguito(page, 'metti un timer di due minuti');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
    expect(chiamate).toHaveLength(2);
    expect(chiamate[0]).toContain('e poi dimmi che ore sono');
    await page.waitForTimeout(1_500);
    expect(await app.evaluate(() => globalThis.__messaggi.length)).toBe(2);
  } finally {
    await reteDiPrima(app);
    await ripristina(app);
  }
});

// #2173.2 — Un'azione che aspetta la conferma non chiude il turno se il seguito non ha ancora avuto risposta: la
// seconda chiamata sa che la conferma è in corso, e l'azione resta da confermare.
test('formato vecchio: un comando da confermare seguito da «e poi dimmi che ore sono» riceve la risposta al seguito', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    // A Conservativo un cambio di impostazione chiede l'OK.
    await livelloAutonomia(app, 'conservativo');
    const stileNelTesto = JSON.stringify({ text: '', actions: [{ type: 'IMPOSTA_PREFERENZA', chiave: 'stile_agente', valore: 'Rispondi in breve.' }] });
    await copione(app, [{ testo: stileNelTesto }, { testo: 'Te lo chiedo, e sono le cinque.' }]);
    const page = await openTab('filo://newtab/');
    await domandaESeguito(page, 'rispondimi in breve da ora in poi');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
    expect(chiamate).toHaveLength(2);
    expect(chiamate[0]).toContain('e poi dimmi che ore sono');
    expect(chiamate[1]).toContain('e poi dimmi che ore sono');
    expect(chiamate[1]).toContain('In attesa della conferma');
    await expect(page.locator('.dash-bubble-filo .dash-action-btn-primary').first()).toBeVisible();
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => s.agentStyle || ''))).toBe('');
    await page.screenshot({ path: 'tests/.shots/chat-seguito-conferma.png' });
  } finally {
    await reteDiPrima(app);
    await ripristina(app);
  }
});

test('formato vecchio: un seguito scritto mentre il modello scrive il comando secco riceve la risposta nello stesso turno', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [
      { pensa: ['Metto il timer. ', 'Ecco. '], ogni: 1_500, testo: TIMER_NEL_TESTO },
      { testo: 'Timer messo, e sono le cinque.' },
    ]);
    const page = await openTab('filo://newtab/');
    await timerConSeguito(app, page, { lettoPrima: false });
  } finally {
    await ripristina(app);
  }
});
