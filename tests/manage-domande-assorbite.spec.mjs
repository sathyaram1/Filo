// #2542 (SPEC-DOMANDE §3.6): l'assorbimento lascia le domande superate legate a quella che le assorbe, nei due sensi:
// la superata dice in quale è finita e la apre, quella che assorbe elenca le assorbite e le apre. Il main è finto.
import { test, expect } from './fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, mainFinto, aspettaAvvio } from './helpers/gestioneMainFinto.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriScheda, schedaAperta, contoScheda } from './helpers/gestione.mjs';

const ora = Date.now();

function domanda(numero, over) {
  return Object.assign({
    id: `D-${numero}`, numero, stato: 'aperta', priorita: 'importante', fiducia: 'fidato',
    titolo: `Domanda ${numero}`, creataIl: ora - numero * 1000, modificataIl: ora - numero * 1000,
    opzioni: [], consiglio: null, conversazione: [],
  }, over);
}

async function apriDomande(page, lista) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => window.__mgTest.setDomande(l, { riferimenti: {} }), lista);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await expect(page.locator('#panel-domande')).toHaveClass(/mg-panel--active/);
}

const DENTRO = domanda(40, { titolo: 'Ripensare la coda dei lavori fermi', assorbite: ['D-41', 'D-42'] });
const ASSORBITA = domanda(41, { stato: 'superata', titolo: 'Il lavoro fermo da due giorni si archivia?', esito: { ok: true, superata: 'assorbita in D-40', superataDa: 'D-40' } });
// Assorbita prima che il server scrivesse il legame: lo porta solo il motivo.
const VECCHIA = domanda(42, { stato: 'superata', titolo: 'E quello fermo da una settimana?', esito: { ok: true, superata: 'assorbita in D-40' } });
const SOSTITUITA = domanda(43, { stato: 'superata', titolo: 'Domanda rifatta', esito: { ok: true, superataDa: 'D-44' } });
const SENZA = domanda(45, { stato: 'superata', titolo: 'Superata e basta', esito: { ok: true, superata: 'il lavoro è andato avanti' } });

test('la superata dice in quale domanda è stata assorbita e la apre; quella che assorbe elenca le assorbite e le apre', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriDomande(page, [DENTRO, ASSORBITA, VECCHIA, SOSTITUITA, SENZA]);

  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click();
  const dentro = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  const sez = dentro.locator('.mg-dq-assorbite-sez');
  await expect(sez.locator('.mg-dq-h')).toHaveText('Assorbe 2 domande');
  await expect(sez.locator('.mg-dq-legame')).toHaveText(['D-41', 'D-42']);
  await dentro.screenshot({ path: 'tests/.shots/manage-domande-assorbe.png' });
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await dentro.screenshot({ path: 'tests/.shots/manage-domande-assorbe-scuro.png' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-sn-theme'));

  await sez.locator('.mg-dq-legame[data-domanda="D-41"]').click();
  const assorbita = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-41"]');
  await expect(assorbita.locator('.mg-dq-esito')).toHaveText('Assorbita in D-40.');
  await expect(page.locator('.mg-tab[data-tab="domande-archivio"]')).toHaveClass(/active/);
  await assorbita.screenshot({ path: 'tests/.shots/manage-domande-assorbita.png' });
  await assorbita.locator('.mg-dq-esito .mg-dq-legame[data-domanda="D-40"]').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]')).toBeVisible();

  await page.locator('.mg-tab[data-tab="domande-archivio"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-42"]').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-42"] .mg-dq-esito')).toHaveText('Assorbita in D-40.');
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-43"]').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-43"] .mg-dq-esito')).toHaveText('Superata da D-44.');
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-45"]').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-45"] .mg-dq-esito')).toHaveText('Superata da un’altra domanda.');
});

// #2542.1: la domanda che assorbe racconta il suo caso solo; la proposta che li chiude tutti sta in cima, e ogni
// assorbita dice di cosa parla senza aprirla.
const RIPENSATA = Object.assign({}, DENTRO, {
  proposta: 'Un lavoro fermo si archivia da solo dopo **una settimana**, qualunque sia la causa.\n\nCopre i tre casi: due giorni, una settimana, un mese.',
  contesto: 'Un lavoro è fermo da ieri e occupa la coda.', problema: 'Lo archiviamo o aspetta?',
  opzioni: [
    { testo: 'Archivialo', pro: 'La coda si libera.', contro: 'Va riaperto a mano.', azione: { tipo: 'compito' } },
    { testo: 'Aspetta', pro: 'Non si perde niente.', contro: 'La coda resta piena.', azione: { tipo: 'nessuna' } },
  ],
  consiglio: { opzione: 0, perche: 'la coda serve libera' },
});

test('la proposta della revisione sta in cima alla domanda che assorbe, e accanto a ogni assorbita c’è il titolo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriDomande(page, [RIPENSATA, ASSORBITA, VECCHIA]);
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click();
  const dentro = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  const titoli = await dentro.locator('.mg-dq-h').allTextContents();
  expect(titoli.indexOf('Proposta per tutti i casi')).toBeGreaterThanOrEqual(0);
  expect(titoli.indexOf('Proposta per tutti i casi')).toBeLessThan(titoli.indexOf('Contesto'));
  await expect(dentro.locator('.mg-dq-proposta')).toContainText('qualunque sia la causa');
  await expect(dentro.locator('.mg-dq-proposta strong')).toHaveText('una settimana');
  await expect(dentro.locator('.mg-dq-assorbite li')).toHaveText([`D-41${ASSORBITA.titolo}`, `D-42${VECCHIA.titolo}`]);
  await dentro.screenshot({ path: 'tests/.shots/manage-domande-proposta.png' });
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await dentro.screenshot({ path: 'tests/.shots/manage-domande-proposta-scuro.png' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-sn-theme'));

  // Trascinata in chat, Filo riceve la stessa cosa che legge l'owner.
  const testo = await page.evaluate(() => {
    const dt = new DataTransfer();
    document.querySelector('#mgDomandeLista .mg-domanda[data-id="D-40"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    return dt.getData('text/plain');
  });
  expect(testo).toContain('Proposta per tutti i casi:\nUn lavoro fermo si archivia da solo');
  expect(testo).toContain(`D-41 ${ASSORBITA.titolo}`);

  // Senza proposta (assorbita prima di questo campo) nessun titolo vuoto.
  await page.evaluate((l) => window.__mgTest.setDomande(l, { riferimenti: {} }), [DENTRO, ASSORBITA, VECCHIA]);
  await expect(dentro.locator('.mg-dq-assorbite li')).toHaveCount(2);
  await expect(dentro.locator('.mg-dq-proposta')).toHaveCount(0);
});

// Accettare la proposta è un gesto della domanda: senza, la strada che la pagina indica (l'opzione) decide un caso solo.
test('la proposta si accetta con un pulsante, che la affida a un agente con le parole scritte; anche dal tasto destro', async ({ app, openTab }) => {
  const altra = Object.assign({}, RIPENSATA, { id: 'D-50', numero: 50, titolo: 'Un altro ripensamento', assorbite: [] });
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [RIPENSATA, ASSORBITA, VECCHIA, altra].map((d) => Object.assign({}, d)) });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (msg && msg.type === 'domanda_rispondi') globalThis.__mandati.push(msg);
      return sotto(event, msg);
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  const riga = (id) => page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`);
  await riga('D-40').click();
  const k = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  await expect(k.locator('.mg-dq-opz .mg-dq-h')).toHaveText('Opzioni, solo per questo caso');
  await expect(k.locator('.mg-dq-consiglio .mg-dq-h')).toHaveText('Consiglio, solo per questo caso');
  await expect(k.locator('.mg-dq-parole')).toHaveText('Le parole le legge un agente, per tutti i casi: un’opzione decide solo questo');
  const accetta = k.locator('.mg-dq-proposta button');
  await expect(accetta).toHaveText('Accetta la proposta');
  await k.locator('.mg-dq-testo').fill('Ma i mesi diventano due.');
  await accetta.click();
  await expect(k.locator('.mg-dq-msg')).toHaveText('Mandata: la prende un agente.');
  expect(await app.evaluate(() => globalThis.__mandati)).toEqual([
    { type: 'domanda_rispondi', id: 'D-40', testo: 'Accetto la proposta per tutti i casi.\nMa i mesi diventano due.' },
  ]);
  await expect(accetta, 'già accettata: resta il testo, il pulsante no').toHaveCount(0);
  await expect(k.locator('.mg-dq-testo'), 'le parole sono partite').toHaveValue('');

  const menu = menuDi(page);
  await riga('D-50').click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  expect(await menu.haVoce('Accetta la proposta')).toBe(true);
});

test('«Applica il consiglio» su più domande lascia fuori quella con una proposta, e dice perché', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const altra = domanda(46, { opzioni: RIPENSATA.opzioni, consiglio: RIPENSATA.consiglio });
  await apriDomande(page, [RIPENSATA, ASSORBITA, VECCHIA, altra]);
  await page.locator('#mgDomandeTutte').check();
  await page.locator('#mgDomandeConsiglioSel').click();
  const box = page.locator('#mgDomandeConferma');
  await expect(box.locator('li', { hasText: 'D-40' })).toHaveText('D-40porta una proposta per più casi: leggila e rispondi da sola');
  await expect(box.locator('li', { hasText: 'D-46' })).not.toContainText('proposta');
  await box.screenshot({ path: 'tests/.shots/manage-domande-proposta-blocco.png' });
});

test('proposta e titoli ostili o lunghissimi restano testo, e la scheda non esce dai suoi bordi', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const html = '<img src=x onerror="window.__preso=1"><b>x</b>';
  await apriDomande(page, [
    Object.assign({}, RIPENSATA, { fiducia: 'non_fidato', proposta: `${html} ${'parola'.repeat(300)} \u202Erovescia` }),
    Object.assign({}, ASSORBITA, { titolo: html }), Object.assign({}, VECCHIA, { titolo: 'lunghissimo'.repeat(60) }),
  ]);
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click();
  const dentro = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  await expect(dentro.locator('.mg-dq-proposta')).toContainText('<img src=x');
  await expect(dentro.locator('.mg-dq-proposta')).toContainText('⟨U+202E⟩');
  await expect(dentro.locator('.mg-dq-assorbita-titolo').first()).toHaveText(html);
  expect(await dentro.locator('.mg-dq-proposta img, .mg-dq-assorbite img').count()).toBe(0);
  expect(await page.evaluate(() => window.__preso)).toBeUndefined();
  expect(await dentro.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(1);
  await dentro.screenshot({ path: 'tests/.shots/manage-domande-proposta-ostile.png' });
});

test('un’assorbita che l’elenco non porta si chiede una volta, e il titolo arriva; se non arriva resta il numero', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [RIPENSATA, VECCHIA].map((d) => Object.assign({}, d, { assorbite: d.id === 'D-40' ? ['D-41', 'D-42', 'D-39'] : undefined })) });
  await app.evaluate(({ ipcMain }, assorbita) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__chieste = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (!msg || msg.type !== 'domanda_mostra') return sotto(event, msg);
      globalThis.__chieste.push(msg.id);
      return msg.id === assorbita.id ? { ok: true, domanda: assorbita, riferimenti: {} } : { ok: false, error: 'domanda sconosciuta' };
    });
  }, ASSORBITA);
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  const riga = page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]');
  await riga.click();
  const righe = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"] .mg-dq-assorbite li');
  await expect(righe).toHaveText([`D-41${ASSORBITA.titolo}`, `D-42${VECCHIA.titolo}`, 'D-39']);
  expect((await app.evaluate(() => globalThis.__chieste)).sort()).toEqual(['D-39', 'D-41']);
});

// L'assorbimento è una decisione automatica della revisione: l'owner lo disfa con «Riapri», dalla scheda e dal tasto
// destro; una superata da una domanda nata al suo posto no.
test('una domanda assorbita per sbaglio si riapre, e quella che la assorbiva non la elenca più', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [DENTRO, ASSORBITA, VECCHIA, SOSTITUITA].map((d) => Object.assign({}, d)) });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      const s = globalThis.__mgFinto;
      if (msg && msg.type === 'domanda_riapri') {
        globalThis.__mandati.push(msg);
        const d = s.domande.find((x) => x.id === msg.id);
        Object.assign(d, { stato: 'aperta', esito: null, modificataIl: Date.now() });
        const dentro = s.domande.find((x) => x.id === 'D-40');
        Object.assign(dentro, { assorbite: dentro.assorbite.filter((x) => x !== msg.id), modificataIl: Date.now() });
        return { ok: true, domanda: JSON.parse(JSON.stringify(d)) };
      }
      return sotto(event, msg);
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('.mg-tab[data-tab="domande-archivio"]').click();

  const riga = (id) => page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`);
  const scheda = (id) => page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"]`);
  await riga('D-43').click();
  await expect(scheda('D-43').locator('button[data-fai="riapri"]')).toHaveCount(0);
  await riga('D-42').click();
  await expect(scheda('D-42').locator('button[data-fai="riapri"]'), 'anche un’assorbita di prima del legame').toHaveCount(1);
  // A icone (#2555): «Riapri» è un'icona del menu, o una variante nel menu di un'icona.
  const menu = menuDi(page);
  await riga('D-41').click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  expect(await menu.haVoce('Riapri')).toBe(true);
  await expect.poll(async () => { await page.keyboard.press('Escape'); return menu.pannelli.count(); }).toBe(0);

  await riga('D-41').click();
  const k = scheda('D-41');
  await expect(k.locator('button[data-fai="riapri"]')).toHaveAttribute('title', /assorbita in D-40/);
  await k.locator('button[data-fai="riapri"]').click();
  await expect(k.locator('.mg-dq-msg')).toHaveText('Riaperta: ora è fra quelle da rispondere.');
  expect(await app.evaluate(() => globalThis.__mandati.at(-1))).toEqual({ type: 'domanda_riapri', id: 'D-41' });
  await expect(page.locator('.mg-tab[data-tab="domande"]')).toHaveText('Da rispondere (2)');
  await page.locator('.mg-tab[data-tab="domande"]').click();
  await riga('D-40').click();
  await expect(scheda('D-40').locator('.mg-dq-assorbite-sez .mg-dq-legame')).toHaveText(['D-42']);
});
