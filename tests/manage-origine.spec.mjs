// #4389: in Gestione un feedback ha una sola origine fra Utenti, Tu e Routine, la stessa in lista, dettaglio, filtro e
// statistiche, con l'autore preciso all'hover. Quali classi cadono dove: tests/unit/mittenti.test.mjs.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ieri = (h) => new Date(Date.now() - 864e5 - h * 36e5).toISOString();
const fb = (_id, seq, name, chi) => ({
  _id, seq, subSeq: 0, name, text: `Testo di ${name}`, status: 'unlabeled', createdAt: ieri(seq - 4000), images: [], ...chi,
});
const FBS = [
  fb('ute', 4001, 'Il menu si chiude da solo', { clientId: 'anon-1', mittenteClasse: 'utente' }),
  fb('own', 4002, 'Voglio le tre origini', { clientId: 'owner:me', senderProof: 'admin', mittenteClasse: 'owner' }),
  fb('ses', 4003, 'Trovato lavorando insieme', { clientId: 'local:claude', senderProof: 'admin', mittenteClasse: 'sessione_locale' }),
  fb('man', 4004, 'La coda si ferma di notte', { clientId: 'routine:manutentore', senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
  fb('ser', 4005, 'Controlli automatici rossi', { clientId: 'agent:costruzione', senderProof: 'server', mittenteClasse: 'server' }),
  fb('vec', 4006, 'Vecchio, senza classe né mittente', {}),
];
const ATTESI = {
  ute: ['Utenti', 'Scritto da: utente'],
  own: ['Tu', 'Scritto da: owner'],
  ses: ['Tu', 'Scritto da: sessione sul PC'],
  man: ['Routine', 'Scritto da: manutentore'],
  ser: ['Routine', 'Scritto da: allarme del server'],
  vec: ['Routine', 'Scritto da: autore sconosciuto'],
};

async function apri(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.SN_MITTENTI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); }, FBS);
  await expect(page.locator('.mg-item')).toHaveCount(FBS.length);
  return page;
}
const inLista = (page) => page.locator('.mg-item').evaluateAll((els) => els.map((e) => e.dataset.id).sort());

test('lista, dettaglio, filtro e statistiche danno la stessa origine, e l’hover l’autore', async ({ openTab }) => {
  const page = await apri(openTab);
  for (const [id, [origine, autore]] of Object.entries(ATTESI)) {
    const parola = page.locator(`.mg-item[data-id="${id}"] .mg-item-author`);
    await expect(parola, id).toHaveText(origine);
    await expect(parola, id).toHaveAttribute('title', autore);
    await page.evaluate((x) => window.__mgTest.openDetail(x), id);
    await expect(page.locator('#senderLink'), id).toHaveText(origine);
    await expect(page.locator('#senderLink'), id).toHaveAttribute('title', autore);
  }
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/4389-lista-${tema}.png` });
  }

  const idsDi = (origine) => Object.keys(ATTESI).filter((id) => ATTESI[id][0] === origine).sort();
  const filtro = page.locator('#mgOriginiFiltro');
  await expect(filtro.locator('button')).toHaveText(['Utenti (1)', 'Tu (2)', 'Routine (3)']);
  for (const [chiave, origine] of [['utenti', 'Utenti'], ['tu', 'Tu'], ['routine', 'Routine']]) {
    const voce = filtro.locator(`[data-origine="${chiave}"]`);
    await voce.click();
    await expect(voce).toHaveAttribute('aria-pressed', 'true');
    expect(await inLista(page), origine).toEqual(idsDi(origine));
    if (chiave === 'routine') await page.screenshot({ path: 'tests/.shots/4389-filtro.png' });
    await voce.click();
  }
  expect((await inLista(page)).length).toBe(FBS.length);
  await expect(filtro.locator('[data-origine="tu"]')).toHaveAttribute('title', /owner, sessione sul PC/);

  await apriScheda(page, 'fbstats');
  await page.evaluate((d) => window.__mgTest.setFsData(d), { feedbacks: FBS, workerLog: [] });
  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-fs-creator] .mg-chip-n')).toHaveText(['6', '1', '2', '3']);
  await page.locator('[data-fs-creator="tu"]').click();
  await expect(page.locator('[data-fs-id="ricevuti"] .mg-tile-n')).toHaveText('2');
  await page.locator('[data-fs-creator="__tutti"]').click();
  await page.locator('[data-fs-id="ricevuti"]').click();
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/4389-statistiche-${tema}.png` });
  }
});

test('chi ha aperto un feedback lavorando dice su cosa stava, e il numero apre quel lavoro (#4395)', async ({ app, openTab }) => {
  const routine = (ruolo, altro) => ({ clientId: `routine:${ruolo}`, senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: ruolo, ...altro });
  const durante = (id, num) => ({ apertoDurante: { tipo: 'feedback', id, num } });
  const titolo = 'Il <b>menu</b> resta aperto';
  const lista = [
    { ...fb('A', 4101, titolo, { clientId: 'anon-1', mittenteClasse: 'utente' }), status: 'design' },
    { ...fb('ver', 4102, 'Trovato verificando', routine('verifier', durante('A', '4101'))), text: 'Mentre lavoravo a #4001' },
    fb('res', 4103, 'Residuo di una verifica', routine('residuo', { origineId: 'A' })),
    fb('orf', 4108, 'Residuo di un lavoro che non c’è più', routine('residuo', { origineId: 'sparito', ...durante('sparito', '4000') })),
    fb('dom', 4104, 'Nato da una domanda', routine('resolver', { apertoDurante: { tipo: 'domanda', id: 'D-12' } })),
    fb('via', 4105, 'Il suo lavoro non c’è più', routine('verifier', durante('sparito', '4000'))),
    fb('vec', 4106, 'Vecchio, senza il dato', routine('verifier')),
    fb('ute', 4107, 'Di un utente', { clientId: 'anon-2', mittenteClasse: 'utente', ...durante('A', '4101') }),
  ];
  const page = await apri(openTab);
  await page.evaluate((l) => {
    window.__mgTest.setData(l);
    window.__mgTest.setTab('inbox');
    // Le domande arrivano a lista già disegnata, come quando si apre Gestione.
    window.__mgTest.setDomande([{ id: 'D-12', numero: 12, stato: 'in_smistamento', priorita: 'importante', titolo: 'Bordo caldo o freddo?', creataIl: l[0].createdAt, fiducia: 'fidato', opzioni: [], conversazione: [] }]);
  }, lista);
  const hover = (id) => page.locator(`.mg-item[data-id="${id}"] .mg-item-author`).getAttribute('title');
  const ruolo = (await hover('vec')).replace('Scritto da: ', '');
  expect(await hover('ver')).toMatch(new RegExp(`^Scritto da: ${ruolo}, mentre lavorava a #4101\\n«${titolo}» \\(.+\\)$`));
  expect(await hover('res')).toContain('residuo della verifica di #4101\n');
  expect(await hover('orf')).toContain('residuo della verifica di #4000, che non c’è più');
  expect(await hover('dom')).toMatch(/, mentre gestiva la domanda D-12\n«Bordo caldo o freddo\?»$/);
  expect(await hover('via')).toBe(`Scritto da: ${ruolo}, mentre lavorava a #4000, che non c’è più`);
  expect(await hover('ute')).toBe('Scritto da: utente');

  const apriDettaglio = (id) => page.evaluate((x) => window.__mgTest.openDetail(x), id);
  const frase = page.locator('#mgLavoro');
  const numero = page.locator('#mgLavoroLink');
  for (const id of ['vec', 'ute']) { await apriDettaglio(id); await expect(frase, id).toHaveCount(0); }
  await apriDettaglio('via');
  await expect(frase).toContainText('#4000, che non c’è più');
  await expect(numero).toHaveCount(0);

  await apriDettaglio('ver');
  await expect(frase).toHaveText(`${ruolo}, mentre lavorava a #4101`);
  expect(await numero.getAttribute('title')).toContain(`«${titolo}»`);
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/4395-dettaglio-${tema}.png` });
  }
  await numero.click({ button: 'right' });
  await expect(menuDi(page).voce('Apri #4101')).toHaveCount(1);
  await menuDi(page).scegli('Copia #4101');
  await expect(page.locator('#mgManageMsg')).toHaveText('#4101 copiato.');
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('#4101');
  await numero.click();
  await expect(page.locator('#mgDetail')).toContainText('Testo di Il <b>menu</b> resta aperto');

  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await page.locator('.mg-item[data-id="ver"]').click({ button: 'right' });
  await menuDi(page).scegli('Apri #4101');
  await expect(page.locator('#mgDetail')).toContainText('Testo di Il <b>menu</b> resta aperto');

  await apriDettaglio('dom');
  await numero.click();
  await expect(page.locator('.mg-dq-titolo').filter({ hasText: 'Bordo caldo o freddo?' })).toBeVisible();
});

test('aprire il lavoro di partenza non perde il commento né il motivo di riapertura scritti a metà (#4395)', async ({ openTab }) => {
  const chi = { clientId: 'routine:verifier', senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: 'verifier', apertoDurante: { tipo: 'feedback', id: 'A', num: '4101' } };
  const page = await apri(openTab);
  await page.evaluate((l) => { window.__mgTest.setReleasedVersion('9.9.9'); window.__mgTest.setData(l); }, [
    { ...fb('A', 4101, 'Il lavoro di partenza', { clientId: 'anon-1', mittenteClasse: 'utente' }), status: 'design' },
    fb('ver', 4102, 'Trovato verificando', chi),
    { ...fb('fat', 4103, 'Già uscito', chi), status: 'done', resolvedInVersion: '0.0.1' },
  ]);
  const apriDettaglio = (id) => page.evaluate((x) => window.__mgTest.openDetail(x), id);
  const commento = page.locator('#mgAcceptComment');
  const motivo = page.locator('#mgReopenText');
  const partenza = async () => {
    await page.locator('#mgLavoroLink').click();
    await expect(page.locator('#mgDetail')).toContainText('Testo di Il lavoro di partenza');
    await expect(motivo).toBeHidden();
    await expect(commento).toHaveValue('');
  };

  await apriDettaglio('ver');
  await commento.fill('Sì, ma dopo quello di prima');
  await partenza();
  await apriDettaglio('fat');
  await page.locator('#mgActionsRow button', { hasText: 'Riapri' }).click();
  await motivo.fill('Manca lo schermo piccolo');
  await partenza();

  await apriDettaglio('ver');
  await expect(commento).toHaveValue('Sì, ma dopo quello di prima');
  await apriDettaglio('fat');
  await expect(motivo).toBeVisible();
  await expect(motivo).toHaveValue('Manca lo schermo piccolo');
  await page.locator('#mgReopenCancelBtn').click();
  await apriDettaglio('ver');
  await apriDettaglio('fat');
  await expect(motivo).toBeHidden();
});

test('un filtro che svuota la lista lo dice, e aprire un feedback nascosto lo fa vedere', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate((l) => window.__mgTest.setData(l), FBS.filter((f) => f._id !== 'ute'));
  await page.locator('#mgOriginiFiltro [data-origine="utenti"]').click();
  await expect(page.locator('#mgListEmpty')).toBeVisible();
  await expect(page.locator('#mgListEmpty')).toHaveText('Qui non c’è niente con origine Utenti.');
  await page.locator('#mgOriginiFiltro [data-origine="utenti"]').click();
  await expect(page.locator('.mg-item')).toHaveCount(5);
});

test('un filtro delle statistiche salvato con le voci di prima torna a mostrare tutto', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate(() => localStorage.setItem('filo_manage_fs_scelta', JSON.stringify({ range: '7g', creatori: ['owner', 'sessione_locale'] })));
  await page.reload();
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.getFsState);
  expect(await page.evaluate(() => window.__mgTest.getFsState())).toMatchObject({ rangeKey: '7g', creatori: [] });
  await page.evaluate(() => localStorage.removeItem('filo_manage_fs_scelta'));
});
