// #845 — «Aperti per dopo» a parole. Dall'Aiuto sopra una pagina «salvala per dopo» fa quello del menu (voce con
// titolo, indirizzo e miniatura, poi la scheda si chiude); dalla chat della home una domanda su una pagina salvata
// la ritrova con un bottone che la apre e la toglie dalla lista, «aprila» fa lo stesso, e se non c'è lo si dice.
// Senza il lavoro di #845 ogni prova è rossa: gli strumenti e l'azione dell'Aiuto non esistevano.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from './helpers/reteFinta.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm } from './helpers/confirm.mjs';
import { condividiComeSuMac } from './helpers/condividiComeSuMac.mjs';

// Le tre pagine salvate stanno sulla rete finta: aprirle carica una pagina vera, non una d'errore.
function pagineDi(rete) {
  const RICETTA = rete.pagina('articolo.test', '/ricette/pasta-alla-carbonara-classica-romana', '<title>Carbonara</title><p>ok</p>');
  const LAGO = rete.pagina('sito.test', '/lazio/bolsena-piazzole-sul-lago', '<title>Bolsena</title><p>ok</p>');
  const SAPONE = rete.pagina('example.org', '/fai-da-te/ricetta-sapone-di-marsiglia', '<title>Sapone</title><p>ok</p>');
  return {
    RICETTA, LAGO, SAPONE,
    SALVATE: [
      { id: 'p1', url: RICETTA, title: 'Pasta alla carbonara classica romana - Cucina', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z', category: 'Cucina', categoryConfidence: null },
      { id: 'p2', url: LAGO, title: 'Campeggio sul lago di Bolsena: le piazzole', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z', category: null, categoryConfidence: null },
      { id: 'p3', url: SAPONE, title: 'Ricetta del sapone di Marsiglia fatto in casa', favicon: '', thumbnail: '', savedAt: '2026-10-01T10:00:00.000Z', category: null, categoryConfidence: null },
    ],
  };
}

const semina = (app, pagine) => app.evaluate(async (_e, p) => {
  await globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES]: p });
}, pagine);
const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.id));
const schedaAperta = (shell, url) => shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url === u), url);
const esitoDelloStrumento = (messaggi) => (messaggi || []).filter((m) => m.role === 'tool').map((m) => String(m.content || '')).join('\n');
// #533 — aprire e togliere vengono dopo una lettura di titoli scritti dai siti: la richiesta li dichiara prima di
// leggere, come li deduce Filo dalle parole dell'utente (#3269), e il messaggio dopo ne eredita il perimetro.
const DICHIARA = { id: 'dich', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['scheda'] }) };

test('dalla chat: la ricetta salvata torna col suo bottone, che la apre e la toglie dalla lista', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const { RICETTA, SAPONE, SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'ricetta' }) }] },
      { text: 'L\'avevi salvata il 3 ottobre: è «Pasta alla carbonara classica romana».' },
    ]);
    const page = await home(app);
    await chiedi(page, 'dov\'era quella ricetta che avevo salvato?');

    // Un bottone solo: la pagina che la risposta nomina, non l'altra «ricetta» trovata (il sapone).
    const bottone = page.locator('.dash-bubble-actions .dash-salvata-btn');
    await expect(bottone).toHaveCount(1, { timeout: 20_000 });
    await expect(bottone).toContainText('Pasta alla carbonara classica romana');
    await expect(bottone).toHaveAttribute('data-url', RICETTA);
    await expect(page.locator('.dash-bubble-actions .dash-salvata-btn', { hasText: 'sapone' })).toHaveCount(0);

    // Al modello sono arrivate le due pagine che hanno «ricetta» nel titolo o nell'indirizzo, con id e data; la
    // categoria scritta prima di #979 non conta più.
    const esito = esitoDelloStrumento((await chiamateAlModello(app))[1]);
    expect(esito).toContain('[p1] Pasta alla carbonara classica romana');
    expect(esito).not.toContain('categoria');
    expect(esito).toContain(SAPONE);
    expect(esito).not.toContain('Bolsena');
    expect(esito).toContain('(2 su 3)');
    await page.screenshot({ path: 'tests/.shots/salvate-chat-bottone.png' });

    // «Copia link» copia e lo dice anche su Mac, senza il riquadro di condivisione (#3069.2).
    const riquadri = await condividiComeSuMac(app);
    await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
    await bottone.click({ button: 'right' });
    await menuDi(page).scegli('Copia link');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(RICETTA);
    await expect(page.locator('.sn-toast').filter({ hasText: 'Copiato negli appunti' }).last()).toBeVisible();
    expect(await riquadri()).toEqual([]);

    // Tasto destro: si apre tenendola in lista, come dal menu di «Aperti per dopo».
    await bottone.click({ button: 'right' });
    await menuDi(page).scegli('Apri e tienila in lista');
    await expect.poll(() => schedaAperta(shell, RICETTA), { timeout: 10_000 }).toBe(true);
    expect(await salvate(app)).toEqual(['p1', 'p2', 'p3']);

    // Il clic fa quello della lista: la apre e la toglie.
    await page.bringToFront();
    await bottone.click();
    await expect.poll(() => salvate(app), { timeout: 10_000 }).toEqual(['p2', 'p3']);
    await expect(bottone).toHaveClass(/dash-salvata-aperta/);
    await page.bringToFront();
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
    await page.mouse.move(5, 5);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/.shots/salvate-chat-bottone-scuro.png' });
  } finally {
    await ripristina(app);
  }
});

test('«aprila» al turno dopo: la pagina trovata si apre e lascia la lista; con «tienila» resta', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const { RICETTA, LAGO, SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [
      { toolCalls: [DICHIARA, { id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'campeggio' }) }] },
      { text: 'Hai salvato «Campeggio sul lago di Bolsena: le piazzole».' },
      { toolCalls: [{ id: 'a1', name: 'APRI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) }] },
      { text: 'Fatto.' },
      { toolCalls: [{ id: 'a2', name: 'APRI_SALVATA', arguments: JSON.stringify({ id: 'p1', tieni: 'true' }) }] },
      { text: 'Aperta, ed è rimasta in lista.' },
    ], { famiglie: { aprila: ['scheda'], 'apri anche la carbonara, ma tienila': ['scheda'] } });
    const page = await home(app);
    // «Aperti per dopo» resta aperta in un'altra scheda: tornandoci non deve mostrare la pagina che la chat ha aperto.
    await shell.evaluate(() => window.filoShell.tabs.open('filo://home/home.html'));
    let lista = null;
    await expect.poll(() => { lista = app.windows().find((w) => w.url().startsWith('filo://home/home.html')) || null; return !!lista; }, { timeout: 10_000 }).toBe(true);
    await expect(lista.locator('.sn-card')).toHaveCount(3, { timeout: 10_000 });
    const idDi = (prefisso) => shell.evaluate(async (p) => (await window.filoShell.tabs.snapshot()).tabs.find((t) => t.url.startsWith(p))?.id, prefisso);
    await shell.evaluate((id) => window.filoShell.tabs.activate(id), await idDi('filo://newtab'));
    await chiedi(page, 'aprimi le pagine salvate sul campeggio');
    await expect(page.locator('.dash-salvata-btn')).toHaveCount(1, { timeout: 20_000 });

    await chiedi(page, 'aprila');
    await expect.poll(() => schedaAperta(shell, LAGO), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => salvate(app)).toEqual(['p1', 'p3']);
    // La lista cambia prima che l'esito torni al modello (#2951): le chiamate si leggono a risposta arrivata.
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Fatto.' })).toBeVisible({ timeout: 20_000 });
    // Il turno dopo ha ancora davanti quello che la ricerca aveva trovato: l'id viene da lì.
    const chiamate = await chiamateAlModello(app);
    expect(JSON.stringify(chiamate[2])).toContain('[p2] Campeggio sul lago di Bolsena');
    expect(esitoDelloStrumento(chiamate[3])).toContain('tolta da «Aperti per dopo»');
    // Il titolo l'ha scritto il sito: sta nel suo riquadro, non fra le parole di Filo (#2648).
    const aperta = page.locator('.dash-activity-row', { hasText: 'tolta da «Aperti per dopo»' });
    await expect(aperta).toHaveCount(1, { timeout: 10_000 });
    await expect(aperta).toContainText('Aperta Campeggio sul lago di Bolsena: le piazzole · tolta da «Aperti per dopo»');
    await expect(aperta.locator('.dash-altrui')).toHaveText('Campeggio sul lago di Bolsena: le piazzole');
    await shell.evaluate((id) => window.filoShell.tabs.activate(id), await idDi('filo://home/home.html'));
    await expect(lista.locator('.sn-card')).toHaveCount(2, { timeout: 10_000 });
    await expect(lista.locator('.sn-card', { hasText: 'Bolsena' })).toHaveCount(0);
    await shell.evaluate((id) => window.filoShell.tabs.activate(id), await idDi('filo://newtab'));

    await page.bringToFront();
    await chiedi(page, 'apri anche la carbonara, ma tienila');
    await expect.poll(() => schedaAperta(shell, RICETTA), { timeout: 15_000 }).toBe(true);
    expect(await salvate(app)).toEqual(['p1', 'p3']);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Aperta, ed è rimasta in lista.' })).toBeVisible({ timeout: 20_000 });
    expect(esitoDelloStrumento((await chiamateAlModello(app))[5])).toContain('rimasta in «Aperti per dopo»');
  } finally {
    await ripristina(app);
  }
});

test('se la pagina salvata non c\'è, il modello lo sa e la chat non mostra bottoni', async ({ app, rete }) => {
  test.setTimeout(60_000);
  const { SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'astronomia' }) }] },
      { text: 'Fra le pagine salvate non ce n\'è nessuna sull\'astronomia.' },
      { toolCalls: [{ id: 's2', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: '' }) }] },
      { text: 'Hai salvato tre pagine.' },
      { toolCalls: [{ id: 'a1', name: 'APRI_SALVATA', arguments: JSON.stringify({ id: 'inventato' }) }] },
      { text: 'Non la trovo più.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'aprimi quella pagina salvata sull\'astronomia');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'non ce n\'è nessuna' })).toBeVisible({ timeout: 20_000 });
    expect(esitoDelloStrumento((await chiamateAlModello(app))[1])).toContain('Nessuna delle 3 pagine di «Aperti per dopo» ha "astronomia"');
    await expect(page.locator('.dash-salvata-btn')).toHaveCount(0);

    // Con la ricerca vuota tornano tutte, le più recenti prima.
    await chiedi(page, 'cosa ho salvato per dopo?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Hai salvato tre pagine' })).toBeVisible({ timeout: 20_000 });
    const tutte = esitoDelloStrumento((await chiamateAlModello(app))[3]);
    expect(tutte.indexOf('[p1]')).toBeGreaterThan(-1);
    expect(tutte.indexOf('[p1]')).toBeLessThan(tutte.indexOf('[p2]'));
    expect(tutte.indexOf('[p2]')).toBeLessThan(tutte.indexOf('[p3]'));

    // Un id che non c'è: non si apre niente e il modello sa di dover ricercare.
    await chiedi(page, 'aprila');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Non la trovo più' })).toBeVisible({ timeout: 20_000 });
    expect(esitoDelloStrumento((await chiamateAlModello(app))[5])).toContain('Nessuna pagina con quell\'id');
    expect(await salvate(app)).toEqual(['p1', 'p2', 'p3']);

    // Con la lista vuota il modello lo sa, e sa come si salva.
    await semina(app, []);
    await modelloFinto(app, [
      { toolCalls: [{ id: 's3', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'ricetta' }) }] },
      { text: 'Non hai ancora salvato niente.' },
    ]);
    await chiedi(page, 'dov\'era la ricetta salvata?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Non hai ancora salvato niente' })).toBeVisible({ timeout: 20_000 });
    expect(esitoDelloStrumento((await chiamateAlModello(app))[1])).toContain('«Aperti per dopo» è vuota');
  } finally {
    await ripristina(app);
  }
});

// #845.1 — la chat cambia la lista: toglie con lo stesso «Annulla» e la stessa rete di «Rimuovi», rimette dalle tolte,
// salva un link scritto in chat. Senza il lavoro gli strumenti TOGLI_SALVATA e SALVA_PER_DOPO con l'indirizzo non c'erano.
const tolteDi = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.listaTolte()).map((p) => p.id));

test('dalla chat: «togli quella del campeggio» la toglie, «Annulla» la rimette, e a parole si rimette dalle tolte', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const TOGLI = 'togli dalle pagine salvate quella del campeggio';
  const TOGLI_ANCHE = 'togli dalle salvate anche la carbonara';
  const RIMETTI = 'rimetti fra le pagine salvate quella che hai tolto';
  const { SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES_TOLTE]: [] }));
  try {
    await modelloFinto(app, [
      { toolCalls: [DICHIARA, { id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'campeggio' }) }] },
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) }] },
      { text: 'Tolta.' },
      // Al primo giro togliere parla da sé (la riga col suo «Annulla»): il turno si chiude senza richiamare il modello.
      { toolCalls: [{ id: 't2', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
      { toolCalls: [{ id: 's2', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'carbonara', tolte: 'true' }) }] },
      { toolCalls: [{ id: 't3', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1', rimetti: true }) }] },
      { text: 'Rimessa.' },
    ], { famiglie: Object.fromEntries([TOGLI, TOGLI_ANCHE, RIMETTI].map((m) => [m, ['scheda']])) });
    const page = await home(app);
    await chiedi(page, TOGLI);
    // La riga sta nel diario e accanto al suo «Annulla».
    const riga = page.locator('.dash-activity-row', { hasText: 'Tolta da «Aperti per dopo»' }).first();
    await expect(riga).toHaveCount(1, { timeout: 20_000 });
    await expect(riga).toContainText('Campeggio sul lago di Bolsena');
    expect(await salvate(app)).toEqual(['p1', 'p3']);
    // La stessa rete di «Rimuovi»: la pagina sta fra le tolte di recente.
    expect(await tolteDi(app)).toEqual(['p2']);
    // Il popup non l'ha chiesta: togliere si annulla, come nella lista.
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1);
    await page.screenshot({ path: 'tests/.shots/salvate-chat-tolta.png' });
    await annulla.click();
    await expect.poll(() => salvate(app), { timeout: 10_000 }).toEqual(['p1', 'p2', 'p3']);
    await expect(page.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toBeDisabled();
    expect(await tolteDi(app)).toEqual([]);

    // Tolta a parole, rimessa a parole: il modello la trova fra le tolte e la rimette.
    await chiedi(page, TOGLI_ANCHE);
    await expect.poll(() => salvate(app), { timeout: 20_000 }).toEqual(['p2', 'p3']);
    await chiedi(page, RIMETTI);
    await expect.poll(() => salvate(app), { timeout: 20_000 }).toEqual(['p1', 'p2', 'p3']);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Rimessa.' })).toBeVisible({ timeout: 20_000 });
    const chiamate = await chiamateAlModello(app);
    // L'ultima chiamata ha davanti la ricerca fra le tolte e l'esito della rimessa, con le parole giuste.
    const esiti = esitoDelloStrumento(chiamate[chiamate.length - 1]);
    expect(esiti).toContain('tolte di recente');
    expect(esiti).toContain('[p1] Pasta alla carbonara classica romana');
    expect(esiti).toContain('Rimessa in «Aperti per dopo»');
    expect(esiti).not.toMatch(/Pagina (non|NON) (tolta|rimessa)/);
    await expect(page.locator('.dash-activity-row', { hasText: 'Rimessa in «Aperti per dopo»' }).first()).toContainText('Pasta alla carbonara');
  } finally {
    await ripristina(app);
  }
});

// L'«Annulla» rimasto sotto una risposta trova la pagina già rimessa a parole: è riuscito, non «non riuscito: riprova».
test('dalla chat: tolta e rimessa a parole, l\'«Annulla» della prima risposta dice che è già in lista', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const RIMETTI = 'rimetti fra le pagine salvate quella del campeggio';
  const { SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES_TOLTE]: [] }));
  try {
    await modelloFinto(app, [
      { toolCalls: [DICHIARA, { id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) }] },
      { text: 'Tolta.' },
      { toolCalls: [{ id: 't2', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2', rimetti: true }) }] },
      { text: 'Rimessa.' },
      // Rimetterla di nuovo a parole: è già in lista, e lo strumento lo dice riuscito.
      { toolCalls: [{ id: 't3', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2', rimetti: true }) }] },
    ], { famiglie: { [RIMETTI]: ['scheda'] } });
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella del campeggio');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    expect(await salvate(app)).toEqual(['p1', 'p3']);

    // Da sole queste parole non dicono quale uscita chiedono, e la chat ha letto un titolo scritto da un sito: basta un OK.
    await chiedi(page, 'no, rimettila');
    await page.locator('.dash-action-btn-primary', { hasText: 'Rimettere' }).click({ timeout: 20_000 });
    expect(await salvate(app)).toEqual(['p1', 'p3']);
    await clickConfirm(page, 'ok');
    await expect.poll(() => salvate(app), { timeout: 20_000 }).toEqual(['p1', 'p2', 'p3']);

    await annulla.first().click();
    await expect(page.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('.dash-action-btn', { hasText: 'non riuscito' })).toHaveCount(0);
    expect(await salvate(app)).toEqual(['p1', 'p2', 'p3']);

    await chiedi(page, RIMETTI);
    await expect(page.locator('.dash-activity-row', { hasText: 'Era già in «Aperti per dopo»' }).first()).toContainText('Campeggio sul lago', { timeout: 20_000 });
    await expect(page.locator('.dash-activity-row', { hasText: /non rimessa/i })).toHaveCount(0);
    expect(await salvate(app)).toEqual(['p1', 'p2', 'p3']);
  } finally {
    await ripristina(app);
  }
});

// #1282.1 — tolta per sempre dalle «Tolte di recente» (la stessa funzione del tasto destro lì), la pagina non si
// rimette: l'«Annulla» in chat lo dice e si spegne, invece di chiedere di riprovare.
test('dalla chat: tolta e poi tolta per sempre, l\'«Annulla» dice che la pagina non c\'è più', async ({ app, rete }) => {
  test.setTimeout(60_000);
  const { SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES_TOLTE]: [] }));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
    ]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella della carbonara');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    expect(await tolteDi(app)).toEqual(['p1']);
    expect((await app.evaluate(async () => globalThis.SN_SAVED_PAGES.dimentica('p1'))).ok).toBe(true);

    await annulla.click();
    const sparita = page.locator('.dash-action-btn', { hasText: 'Questa pagina non c’è più' });
    await expect(sparita).toHaveCount(1, { timeout: 5000 });
    await expect(sparita).toBeEnabled();
    await expect(sparita).toHaveAttribute('title', /tolta per sempre/);
    await expect(page.locator('.dash-action-btn', { hasText: 'non riuscito' })).toHaveCount(0);
    await page.screenshot({ path: 'tests/.shots/salvate-chat-annulla-sparita.png' });
    expect(await salvate(app)).toEqual(['p2', 'p3']);
  } finally {
    await ripristina(app);
  }
});

// #1282.2 — i passi della segnalazione: tolta per sempre, risalvata e ritolta dalla lista, la pagina è fra le tolte con
// un altro id. L'«Annulla» in chat la riconosce dall'indirizzo e la rimette.
test('dalla chat: tolta per sempre, risalvata e ritolta, l\'«Annulla» la rimette in lista', async ({ app, rete }) => {
  test.setTimeout(60_000);
  const { SALVATE, RICETTA } = pagineDi(rete);
  await semina(app, SALVATE);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES_TOLTE]: [] }));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
    ]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella della carbonara');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    const nuovoId = await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      await SP.dimentica('p1');
      const voce = await SP.save({ url: u, title: 'Pasta alla carbonara classica romana - Cucina' });
      await SP.remove(voce.id);
      return voce.id;
    }, RICETTA);
    expect(nuovoId).not.toBe('p1');
    expect(await tolteDi(app)).toEqual([nuovoId]);

    await annulla.click();
    await expect(page.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('.dash-action-btn', { hasText: 'non c’è più' })).toHaveCount(0);
    expect(await salvate(app)).toEqual([nuovoId, 'p2', 'p3']);
    expect(await tolteDi(app)).toEqual([]);
  } finally {
    await ripristina(app);
  }
});

// #1282.3 — «non c'è più» vale per quel clic: la stessa pagina risalvata e ritolta torna fra le tolte, e l'«Annulla»
// la rimette, anche dalla chat riaperta. Senza il lavoro il bottone restava grigio, anche dopo la riapertura.
const chatCon = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_FILO_CHATS.list())
  .find((c) => !c.app && c.messages.some((m) => m.text === t)) || null, testo);
async function riapri(app, page, id, testo) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user', { hasText: testo })).toBeVisible({ timeout: 8_000 });
}
test('dalla chat: dopo «non c\'è più» la pagina risalvata e ritolta si rimette, anche dalla chat riaperta', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const { SALVATE, RICETTA } = pagineDi(rete);
  await semina(app, SALVATE);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES_TOLTE]: [] }));
  const domanda = 'togli dalle salvate quella della carbonara';
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
      { text: 'Tolta.' },
    ]);
    const page = await home(app);
    await chiedi(page, domanda);
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn');
    await expect(bottone).toHaveText('↺ Annulla', { timeout: 20_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    expect((await app.evaluate(async () => globalThis.SN_SAVED_PAGES.dimentica('p1'))).ok).toBe(true);

    await bottone.click();
    await expect(bottone).toHaveText('↺ Questa pagina non c’è più', { timeout: 5000 });
    await expect(bottone).toBeEnabled();

    // Riaperta, la chat non ricorda la scritta: il bottone torna «Annulla», e un clic che non trova niente lo ridice.
    const chat = await chatCon(app, domanda);
    expect(chat).not.toBeNull();
    await riapri(app, page, chat.id, domanda);
    await expect(bottone).toHaveText('↺ Annulla', { timeout: 8_000 });
    await expect(bottone).toBeEnabled();
    await bottone.click();
    await expect(bottone).toHaveText('↺ Questa pagina non c’è più', { timeout: 5000 });
    expect(await salvate(app)).toEqual(['p2', 'p3']);

    // Salvata di nuovo e tolta dalla lista: è fra le tolte, con un altro id, e il clic successivo la rimette.
    const nuovoId = await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      const voce = await SP.save({ url: u, title: 'Pasta alla carbonara classica romana - Cucina' });
      await SP.remove(voce.id);
      return voce.id;
    }, RICETTA);
    expect(await tolteDi(app)).toEqual([nuovoId]);
    await riapri(app, page, chat.id, domanda);
    await expect(bottone).toHaveText('↺ Annulla', { timeout: 8_000 });
    await bottone.click();
    await expect(bottone).toHaveText('↺ Rimessa in lista', { timeout: 5000 });
    await expect(bottone).toBeDisabled();
    expect(await salvate(app)).toEqual([nuovoId, 'p2', 'p3']);
    expect(await tolteDi(app)).toEqual([]);
    await page.screenshot({ path: 'tests/.shots/salvate-chat-annulla-ritrovata.png' });

    // L'esito vero si ricorda: riaperta di nuovo, resta «Rimessa in lista».
    await expect.poll(async () => {
      await riapri(app, page, chat.id, domanda);
      return bottone.textContent();
    }, { timeout: 15_000 }).toBe('↺ Rimessa in lista');
    await expect(bottone).toBeDisabled();
  } finally {
    await ripristina(app);
  }
});

// Un link si scrive quasi sempre senza «https://»: si completa come per aprirlo, e va in lista com'è.
test('dalla chat: «salvami per dopo» un link scritto senza https lo mette in lista completo', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await semina(app, []);
  const LINK = rete.pagina('guide.test', '/sentieri/anello-del-cucco', '<title>Anello</title><p>ok</p>');
  const senza = LINK.replace(/^https?:\/\//, '');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: senza }) }] },
      { text: 'Salvato.' },
    ]);
    const page = await home(app);
    await chiedi(page, `salvami per dopo ${senza}`);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url)), { timeout: 20_000 })
      .toEqual([expect.stringMatching(new RegExp(`^https?://${senza.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`))]);
    expect(await schedaAperta(shell, LINK)).toBe(false);
    await expect(page.locator('.dash-activity-row', { hasText: 'Salvata per dopo' })).toHaveCount(1, { timeout: 10_000 });
  } finally {
    await ripristina(app);
  }
});

test('dalla chat: «salvami per dopo https://…» mette il link in lista senza aprirlo; la ricetta salvata si ritrova', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const { SALVATE } = pagineDi(rete);
  await semina(app, SALVATE);
  const LINK = rete.pagina('guide.test', '/sentieri/anello-del-monte-cucco', '<title>Anello</title><p>ok</p>');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: LINK, titolo: 'Anello del monte Cucco' }) }] },
      { toolCalls: [{ id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'ricetta' }) }] },
      { text: 'È «Pasta alla carbonara classica romana», salvata il 3 ottobre.' },
    ]);
    const page = await home(app);
    await chiedi(page, `salvami per dopo ${LINK}`);
    await expect.poll(() => app.evaluate(async (_e, u) => (await globalThis.SN_SAVED_PAGES.list()).find((p) => p.url === u)?.title || null, LINK), { timeout: 20_000 })
      .toBe('Anello del monte Cucco');
    expect(await schedaAperta(shell, LINK)).toBe(false);
    await expect(page.locator('.dash-activity-row', { hasText: 'Salvata per dopo' })).toContainText('Anello del monte Cucco', { timeout: 10_000 });

    await chiedi(page, 'trovami la ricetta salvata la settimana scorsa');
    await expect(page.locator('.dash-bubble-actions .dash-salvata-btn')).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('.dash-bubble-actions .dash-salvata-btn')).toContainText('Pasta alla carbonara classica romana');
    expect(esitoDelloStrumento((await chiamateAlModello(app))[2])).toContain('salvata il 03/10/2026');
  } finally {
    await ripristina(app);
  }
});

// I modelli accorciano i titoli e raccontano le pagine: il bottone non deve dipendere dalla citazione alla lettera.
test('la pagina nominata accorciata o raccontata ha comunque il suo bottone; una risposta che dice di no non ne ha', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const CARBONARA = rete.pagina('cucina.test', '/ricette/carbonara', '<title>c</title>');
  const SAPONE = rete.pagina('example.org', '/fai-da-te/ricetta-sapone', '<title>s</title>');
  await semina(app, [
    { id: 'g1', url: CARBONARA, title: 'Spaghetti alla carbonara: la ricetta originale | Cucina Facile', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z', category: null },
    { id: 'g2', url: SAPONE, title: 'Ricetta del sapone di Marsiglia fatto in casa', favicon: '', thumbnail: '', savedAt: '2026-10-01T10:00:00.000Z', category: null },
  ]);
  const bottoniDi = (page, frase) => page.locator('.dash-bubble').filter({ hasText: frase }).locator('.dash-salvata-btn');
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'ricetta' }) }] },
      { text: 'È «Spaghetti alla carbonara», salvata il 3 ottobre.' },
      { toolCalls: [{ id: 's2', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'carbonara' }) }] },
      { text: 'È la tua ricetta della carbonara, del 3 ottobre.' },
      { toolCalls: [{ id: 's3', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'ricetta' }) }] },
      { text: 'Sono due: la carbonara e il sapone di Marsiglia.' },
      { toolCalls: [{ id: 's4', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'carbonara' }) }] },
      { text: 'Di carbonara con le zucchine non ne hai salvate.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'dov\'era quella ricetta che avevo salvato?');
    await expect(bottoniDi(page, 'salvata il 3 ottobre')).toHaveCount(1, { timeout: 20_000 });
    await expect(bottoniDi(page, 'salvata il 3 ottobre')).toHaveAttribute('data-url', CARBONARA);

    await chiedi(page, 'e la carbonara?');
    await expect(bottoniDi(page, 'del 3 ottobre')).toHaveCount(1, { timeout: 20_000 });
    await expect(bottoniDi(page, 'del 3 ottobre')).toHaveAttribute('data-url', CARBONARA);

    await chiedi(page, 'quali ricette ho salvato?');
    const due = bottoniDi(page, 'Sono due');
    await expect(due).toHaveCount(2, { timeout: 20_000 });
    await expect(due.nth(0)).toHaveAttribute('data-url', CARBONARA);
    await expect(due.nth(1)).toHaveAttribute('data-url', SAPONE);

    await chiedi(page, 'quella della carbonara con le zucchine?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'non ne hai salvate' })).toBeVisible({ timeout: 20_000 });
    await expect(bottoniDi(page, 'non ne hai salvate')).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

// L'Aiuto ha la risposta già pronta: l'azione di pagina che salva.
async function aiutoCheSalva(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__aiutoSistema = '';
    const risposta = ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__aiutoSistema = sistema;
      return { ...base, text: JSON.stringify({ action: 'page', page: { op: 'save_page' }, text: 'La metto in «Aperti per dopo» e chiudo la scheda.', status: 'continue' }) };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  });
}

test('dall\'Aiuto «salvala per dopo» fa la voce del menu, senza l\'Aiuto nella miniatura, e chiude la scheda', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await semina(app, []);
  // Pagina tutta bianca: un pixel scuro nella miniatura è l'Aiuto finito nella foto.
  const url = rete.pagina('articolo.test', '/ricetta', '<!doctype html><title>Ricetta della carbonara</title><meta name="description" content="La vera carbonara"><body style="margin:0;height:100vh;background:#fff"></body>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url() === url) || null; return !!page; }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await aiutoCheSalva(app);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
  // Su un sito l'Aiuto sta nello strato sopra la scheda (#1509.3), con gli stessi px della pagina.
  const aiuto = await paginaDellAiuto(app, page);
  await expect(aiuto.locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  const chiusa = page.waitForEvent('close', { timeout: 20_000 });
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'salvala per dopo');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');

  // L'Aiuto lo dice, la conferma è quella del menu, e la scheda si chiude (anche se il modello voleva proseguire).
  await expect(aiuto.locator('.sn-sidebar-log').last()).toContainText('pagina salvata in «Aperti per dopo»: chiudo la scheda', { timeout: 15_000 });
  await expect(page.locator('.sn-save-confirm')).toBeVisible();
  await expect(page.locator('.sn-save-confirm-cta')).toHaveCount(1);
  // Dice dove va davvero la pagina, non più la categoria di serie «Da vedere» (#979).
  await expect(page.locator('.sn-save-confirm-text')).toHaveText('Salvata in Aperti per dopo');
  // La conferma sta a sinistra dell'Aiuto, non sopra la sua casella.
  await expect(page.locator('.sn-save-confirm.sn-save-confirm-visible')).toBeVisible();
  const conferma = await page.locator('.sn-save-confirm').boundingBox();
  const casella = await aiuto.locator('.sn-sidebar-input').boundingBox();
  expect(conferma.x + conferma.width).toBeLessThanOrEqual(casella.x);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/salvate-aiuto-conferma.png' });
  await chiusa;

  const voce = await app.evaluate(async (_e, u) => (await globalThis.SN_SAVED_PAGES.list()).find((p) => p.url === u) || null, url);
  expect(voce, 'la pagina non è in «Aperti per dopo»').toBeTruthy();
  expect(voce.title).toBe('Ricetta della carbonara');
  expect(voce.thumbnail).toMatch(/^data:image\/jpeg;base64,/);
  const scuri = await app.evaluate(({ nativeImage }, t) => {
    const img = nativeImage.createFromDataURL(t);
    const b = img.toBitmap();
    let n = 0;
    for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 200) n++;
    return n;
  }, voce.thumbnail);
  expect(scuri, `pixel scuri nella miniatura: ${scuri}`).toBeLessThan(50);
  // Il modello sa che quest'azione esiste e che chiude la scheda.
  expect(await app.evaluate(() => globalThis.__aiutoSistema)).toContain('"save_page"');
});

// #2371.1: la stessa regola di Alt+S e della chat, la lista non riaprirebbe un file.
test('dall\'Aiuto su un file del computer «salvala» dice perché no, e la scheda resta aperta', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const file = join(cartellaTemporanea('salva-'), 'appunti.html');
  writeFileSync(file, '<!doctype html><title>Appunti</title><h1>Appunti</h1>');
  const url = pathToFileURL(file).href;
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { parole: `aprimi ${u}` }), file);
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url() === url) || null; return !!page; }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await aiutoCheSalva(app);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'salvala per dopo');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect(aiuto.locator('.sn-sidebar-log').last()).toContainText('per dopo si salvano solo le pagine web', { timeout: 15_000 });
  expect(await salvate(app)).toEqual([]);
  expect(await schedaAperta(shell, url)).toBe(true);
});

test('dall\'Aiuto su una pagina di Filo «salvala» non salva e non chiude niente', async ({ app, openTab }) => {
  test.setTimeout(30_000);
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => typeof window.__filoSidebarTest?.runPageAction === 'function', null, { timeout: 8000 });
  await semina(app, []);
  await page.evaluate(() => window.SN_SIDEBAR.open());
  const ok = await page.evaluate(() => window.__filoSidebarTest.runPageAction({ op: 'save_page' }));
  expect(ok).toBe(false);
  await expect(page.locator('.sn-sidebar-log').last()).toContainText('le pagine di Filo non si salvano per dopo');
  expect(await salvate(app)).toEqual([]);
  await expect(page.locator('.sn-save-confirm')).toHaveCount(0);
});
