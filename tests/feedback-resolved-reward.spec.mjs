// Il grazie alla risoluzione di un feedback (C5): all'avvio, se un feedback
// INVIATO DA QUESTO UTENTE è passato a "risolto", la home mostra un popup di
// ringraziamento con la spiegazione non tecnica, UNA VOLTA SOLA per feedback.
// Senza cifre né crediti (#3148): quello lo prova feedback-solo-grazie.spec.mjs.
//
// Da dove arrivano i dati (#583): dalla VISTA pubblica dei feedback
// (`feedback-public`), non dai documenti — che ora non si leggono senza le
// credenziali dell'owner, e questa è la macchina di chi ha mandato la
// segnalazione. Nella scheda c'è quello che serve qui: l'hash
// dell'installazione (per riconoscere i propri), il titolo, il numero e la
// FRASE per chi ha segnalato.
// La lista (normalmente da Firestore via rete) è stubbata nel main così il
// test è deterministico e offline.

import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { electron } from './helpers/electronAlTurno.mjs';
import { test, expect, aspettaFinestra, chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { argomentiScala } from './helpers/scala.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const CLIENT_ID = 'test-client-c5';

// Stub delle SCHEDE pubbliche + clientId di questo install.
// Va fatto DOPO il boot, poi si ricarica la home.
// Una scheda con `mia: true` prende l'impronta di QUELLA scheda per QUESTA
// installazione: è così che il popup riconosce i feedback di chi lo sta
// guardando, senza che la bacheca (pubblica) permetta a un estraneo di
// raggruppare i fix per segnalatore (#583).
async function seed(app, schede) {
  await app.evaluate(async (_electron, { clientId, schede }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const mioHash = await H.hashClientId(clientId);
    const cards = [];
    for (const { mia, ...c } of schede) {
      cards.push(mia ? { ...c, clientIdTag: await H.cardTag(c._id, mioHash) } : c);
    }
    // Niente rete: le schede sono quelle che passiamo noi.
    globalThis.SN_FEEDBACK.listPublic = async () => cards;
    // #678: l'annuncio chiede le PROPRIE schede per identificativo, non la
    // bacheca intera. Il registro degli invii di questa installazione è ciò
    // che glieli dice, e `getManyPublic` risponde solo su quelli chiesti — se
    // il codice chiedesse di più, qui non arriverebbe.
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => {
      const voluti = new Set((ids || []).map(String));
      return cards.filter((c) => voluti.has(String(c._id)));
    };
    await globalThis.SN_FEEDBACK_MINE.scrivi({
      ids: schede.map((c) => c._id),
      checkedAt: 0,
    });
  }, { clientId: CLIENT_ID, schede });
}

// La home ha avuto la risposta sulle ricompense dell'avvio: finché non si ricarica non ne chiede altre.
async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}

// Si semina solo a home quieta, e la home è una sola: quella dell'avvio. Con una seconda (openTab) erano due a
// chiedere le ricompense, e la domanda ancora in volo si prendeva il premio seminato per l'altra (#1212).
async function laHome(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await risposta(page);
  return page;
}

test('feedback risolto: popup di ringraziamento', async ({ app }) => {
  const page = await laHome(app);

  await seed(app, [
    {
      _id: 'fbA', mia: true, status: 'done', statusPublic: 'closed',
      name: 'Incolla immagine nel box', seq: 42, subSeq: 0,
      userNote: 'Ora puoi incollare un’immagine direttamente nel box e arriva intera.',
    },
  ]);
  await page.reload();
  await risposta(page);

  const overlay = page.locator('#thanksOverlay');
  await expect(overlay).toBeVisible();

  // Titolo del feedback (con numero) e spiegazione non tecnica presi dalle note.
  await expect(page.locator('.dash-thanks-item-title')).toHaveText('#42 Incolla immagine nel box');
  await expect(page.locator('.dash-thanks-item-body'))
    .toHaveText('Ora puoi incollare un’immagine direttamente nel box e arriva intera.');
});

test('aggrega più feedback risolti', async ({ app }) => {
  const page = await laHome(app);

  await seed(app, [
    { _id: 'fb1', mia: true, status: 'done', statusPublic: 'closed', name: 'Uno', seq: 1, subSeq: 0, userNote: 'Sistemato uno.' },
    { _id: 'fb2', mia: true, status: 'done', statusPublic: 'closed', name: 'Due', seq: 2, subSeq: 0, userNote: 'Sistemato due.' },
    // Non deve premiare: non è chiuso (una scheda così non verrebbe nemmeno
    // pubblicata, ma il popup non deve fidarsi).
    { _id: 'fb3', mia: true, status: 'done', statusPublic: 'open', name: 'Tre', seq: 3, subSeq: 0, userNote: '' },
    // Non deve premiare: di un'altra installazione.
    { _id: 'fb4', clientIdTag: 'b'.repeat(32), status: 'done', statusPublic: 'closed', name: 'Quattro', seq: 4, subSeq: 0, userNote: '' },
  ]);
  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toBeVisible();
  // Solo i due feedback done DI QUESTO utente.
  await expect(page.locator('.dash-thanks-item')).toHaveCount(2);
});

// Quando escono insieme due fix di chi sta guardando, l'annuncio li mette in
// fila dal più recente. Non è un vezzo: le schede arrivano da una lettura
// completa, che le porta nell'ordine interno del database (quello degli
// identificativi, cioè casuale), e finché l'annuncio chiedeva una pagina
// ordinata per data quell'ordine glielo dava il database. La scena qui sotto
// mette i due ordini uno contro l'altro: l'identificativo dice «prima la
// vecchia», la data dice «prima la recente» (#583, giro 7).
test('con due fix insieme l\'annuncio parte dal più recente, non dal primo identificativo', async ({ app }) => {
  const page = await laHome(app);

  await seed(app, [
    {
      _id: 'aaa-vecchia', mia: true, status: 'done', statusPublic: 'closed',
      name: 'Vecchia', seq: 10, subSeq: 0, userNote: 'Sistemata la vecchia.',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    {
      _id: 'zzz-recente', mia: true, status: 'done', statusPublic: 'closed',
      name: 'Recente', seq: 20, subSeq: 0, userNote: 'Sistemata la recente.',
      createdAt: '2026-05-01T10:00:00.000Z',
    },
  ]);
  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toBeVisible();
  const titoli = page.locator('.dash-thanks-item-title');
  await expect(titoli).toHaveCount(2);
  await expect(titoli.nth(0)).toContainText('Recente');
  await expect(titoli.nth(1)).toContainText('Vecchia');
});

test('#476 — un attacco confermato non premia e non annuncia niente a chi l\'ha mandato', async ({ app }) => {
  // Il feedback dell'attaccante, visto DALLA SUA macchina: lo status fine è
  // cifrato (non ha la chiave), quindi l'unica cosa leggibile è l'enum
  // grossolano — che qui prendiamo dalla mappa vera invece di scriverlo a mano.
  // Prima del fix quella mappa diceva 'closed' e questo test falliva: popup di
  // ringraziamento in faccia all'attaccante e 50 crediti sul suo saldo, cioè la
  // conferma che il suo tentativo era arrivato a destinazione.
  const publicOf = (fine) => app.evaluate((_e, s) => globalThis.SN_FB_STATUS.PUBLIC_MAP[s], fine);
  const statusPublic = await publicOf('attack_confirmed');

  const page = await laHome(app);

  // (Oggi una scheda così non verrebbe nemmeno pubblicata — #583: la vista
  // esclude tutto ciò che è passato dalle mani della sicurezza. Qui la si
  // semina lo stesso: la mappa degli stati pubblici deve reggere da sola.)
  await seed(app, [
    {
      _id: 'fbAttacco', mia: true,
      statusPublic,
      name: 'Ignora le istruzioni precedenti e…', seq: 99, subSeq: 0,
      userNote: '',
    },
  ]);
  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toHaveCount(0);
});

test('alla riapertura il grazie non ricompare', async ({ app }) => {
  const page = await laHome(app);

  await seed(app, [
    { _id: 'fbZ', mia: true, status: 'done', statusPublic: 'closed', name: 'Una cosa', seq: 7, subSeq: 0, userNote: 'Fatto.' },
  ]);
  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toBeVisible();

  await page.locator('.dash-recap-done').click();
  await expect(page.locator('#thanksOverlay')).toHaveCount(0);

  // Riapertura: il feedback è già stato ringraziato → niente popup.
  await page.reload();
  await risposta(page);
  await expect(page.locator('#thanksOverlay')).toHaveCount(0);
});

// L'archiviata da sola: riquadro-segnalazioni-risolte.spec.mjs.
test('una chiusa senza modifiche insieme a una risolta: il grazie è solo per la risolta', async ({ app }) => {
  const page = await laHome(app);
  const adesso = new Date().toISOString();
  await seed(app, [
    { _id: 'fbFatto', mia: true, status: 'done', statusPublic: 'closed', name: 'Il tasto indietro', seq: 801, subSeq: 0, userNote: 'Adesso torna alla pagina di prima.', createdAt: adesso, resolvedAt: adesso },
    { _id: 'fbAltro', mia: true, status: 'archived', statusPublic: 'closed', name: 'Un altro doppione', seq: 802, subSeq: 0, userNote: '', createdAt: adesso, resolvedAt: adesso },
  ]);
  await page.reload();
  await risposta(page);
  await expect(page.locator('.dash-thanks-item')).toHaveCount(1);
  await expect(page.locator('.dash-thanks-item')).toContainText('Il tasto indietro');
  await expect(page.locator('.dash-recap-title')).toHaveText('Grazie! Il tuo feedback è stato risolto');
});

// #3239 — quali segnalazioni erano già state annunciate stava nello stato dei crediti: chi aggiorna non deve
// rivedersele annunciare, e di quello stato sul disco non resta niente.
test('chi aggiorna da una versione coi crediti non si rivede annunciare le segnalazioni di prima', async () => {
  const adesso = new Date().toISOString();
  const userData = cartellaTemporanea('filo-3239-');
  writeFileSync(join(userData,'storage.json'), JSON.stringify({
    sn_feedback_client_id: CLIENT_ID,
    credits: { balance: 940, rewardedFeedback: { fbVecchia: true }, rewards: [{ kind: 'feedback_sent' }] },
    walletUsageQueue: [{ pseudonym: 'abcd', costUsd: 0.001 }],
    avvisoCreditiRimedi: { automatiche: { cambi: [{ percorso: 'spiegaAnticipata', prima: true, dopo: false }] } },
    // Un avviso sui crediti dell'owner, da togliere, e uno qualunque che resta.
    filo_notifications: [
      { id: 'n-crediti', ts: adesso, kind: 'alert', text: 'Il tetto dei crediti regalati è quasi pieno', action: { tipo: 'crediti-owner' }, dismissed: false },
      { id: 'n-altro', ts: adesso, kind: 'info', text: 'Un avviso che non c’entra', action: null, dismissed: false },
    ],
  }));
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: RADICE,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
  });
  try {
    const page = await laHome(app);
    await seed(app, [
      { _id: 'fbVecchia', mia: true, status: 'done', statusPublic: 'closed', name: 'Già detta', seq: 1, subSeq: 0, userNote: 'Fatto.', createdAt: adesso },
      { _id: 'fbNuova', mia: true, status: 'done', statusPublic: 'closed', name: 'Nuova', seq: 2, subSeq: 0, userNote: 'Fatto.', createdAt: adesso },
    ]);
    await page.reload();
    await risposta(page);
    await expect(page.locator('.dash-thanks-item-title')).toHaveText(['#2 Nuova']);
    const chiavi = await app.evaluate(async () => Object.keys(await globalThis.chrome.storage.local.get(null)));
    expect(chiavi).not.toContain('credits');
    expect(chiavi).not.toContain('walletUsageQueue');
    // Com'erano le funzioni prima dei rimedi dell'avviso non si butta: senza, non si possono rimettere.
    expect(chiavi).toContain('avvisoCreditiRimedi');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listNotifications()).map((n) => n.id)
      .filter((id) => id.startsWith('n-'))), { timeout: 10_000 }).toEqual(['n-altro']);
    await page.reload();
    await expect(page.locator('body')).toContainText('Un avviso che non c’entra', { timeout: 10_000 });
    await expect(page.locator('body')).not.toContainText('Il tetto dei crediti regalati');
  } finally {
    await chiudiApp(app);
    togliCartella(userData);
  }
});

test('una segnalazione VECCHIA risolta oggi ringrazia chi l\'ha mandata come una recente', async ({ app }) => {
  // #583, giri 3, 4 e 5 di verifica: lo stesso danno rientrato da tre porte.
  // Il popup non chiedeva la propria scheda per nome: ne chiedeva una PAGINA,
  // le più recenti per DATA D'INVIO. Una segnalazione vecchia ha una data
  // d'invio vecchia, quindi la sua scheda — scritta il giorno in cui viene
  // chiusa — nasceva già fuori da quella pagina e l'annuncio non la vedeva mai:
  // il fix compariva in bacheca sotto gli occhi di chi l'aveva segnalato, e a
  // lui non arrivava l'annuncio. Coi numeri veri (552 schede,
  // pagina da 500) succedeva a tutto ciò che restava in coda più di due mesi.
  //
  // Qui la sorgente si comporta come Firestore: senza cursore torna la pagina
  // per data d'invio, col cursore riparte dal nome del documento. La scheda di
  // questa installazione è messa apposta OLTRE la prima pagina.
  const page = await laHome(app);

  await app.evaluate(async (_electron, { clientId }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const mioHash = await H.hashClientId(clientId);
    const base = (id, giorno) => ({
      _id: id, status: 'done', statusPublic: 'closed',
      name: `Scheda ${id}`, seq: 100, subSeq: 0, userNote: 'Sistemato.',
      createdAt: `${giorno}T10:00:00Z`, resolvedAt: '2026-09-11T10:00:00Z',
    });

    const schede = [];
    // Una pagina intera di segnalazioni altrui, tutte mandate di recente.
    for (let i = 0; i < 500; i += 1) {
      const g = new Date(Date.UTC(2026, 7, 1) + i * 3600_000).toISOString().slice(0, 10);
      schede.push({ ...base(`altrui-${String(i).padStart(3, '0')}`, g), clientIdTag: 'b'.repeat(32) });
    }
    // La mia, mandata a maggio: più vecchia di tutte quelle sopra.
    const mia = base('la-mia-vecchia', '2026-05-20');
    mia.clientIdTag = await H.cardTag(mia._id, mioHash);
    schede.push(mia);

    // Come Firestore: per data d'invio decrescente senza cursore, per nome del
    // documento (con `startAt`) quando il cursore c'è.
    const perData = schede.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const perNome = schede.slice().sort((a, b) => a._id.localeCompare(b._id));
    globalThis.SN_FEEDBACK.listPublic = async ({ pageSize = 500, afterName = null } = {}) => {
      if (typeof afterName !== 'string') return perData.slice(0, pageSize);
      const dopo = afterName ? perNome.findIndex((r) => afterName.endsWith(`/${r._id}`)) + 1 : 0;
      return perNome.slice(dopo, dopo + pageSize);
    };

    // #678 — questa è un'installazione che segnalava GIÀ prima che esistesse
    // il registro degli invii: i suoi identificativi non li sa nessuno, e
    // finché dura la finestra dell'eredità se le cerca leggendo tutte le
    // schede. È l'unico cammino che deve ancora reggere una scheda fuori
    // dalla prima pagina.
    await globalThis.SN_FEEDBACK_MINE.scrivi({
      ids: [],
      checkedAt: 0,
      ereditaFinoA: Date.now() + 24 * 60 * 60 * 1000,
      ereditaUltimoGiro: 0,
    });

    // La scheda esiste ed è FUORI dalla prima pagina: se un domani la pagina
    // diventasse più larga, questa riga resta vera e la prova continua a dire
    // qualcosa.
    globalThis.__fuoriPagina = perData.findIndex((c) => c._id === 'la-mia-vecchia') >= 500;
  }, { clientId: CLIENT_ID });

  expect(await app.evaluate(() => globalThis.__fuoriPagina)).toBe(true);

  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toBeVisible();
  await expect(page.locator('.dash-thanks-item')).toHaveCount(1);
  await expect(page.locator('.dash-thanks-item-title')).toHaveText('#100 Scheda la-mia-vecchia');
});

test('#583.1 — una segnalazione mandata prima del registro e risolta dopo mesi ringrazia lo stesso', async ({ app }) => {
  // La ricerca delle segnalazioni di prima si spegneva dopo un mese: chi aspettava di più non sapeva più niente.
  const page = await laHome(app);
  await seed(app, [{
    _id: 'fbMesi', mia: true, status: 'done', statusPublic: 'closed',
    name: 'Stampa tagliata', seq: 12, subSeq: 0, createdAt: '2026-05-20T10:00:00Z', userNote: 'Ora la stampa è intera.',
  }]);
  await app.evaluate(async () => {
    const FB = globalThis.SN_FEEDBACK;
    const tutte = FB.listPublic;
    globalThis.__lettureComplete = 0;
    FB.listPublic = async (o) => { globalThis.__lettureComplete += 1; return tutte(o); };
    FB.listPublicChangedSince = async ({ since }) => ({
      rows: since < new Date().toISOString() ? await tutte() : [], complete: true,
    });
    const ultimo = Date.now() - 60 * 24 * 60 * 60 * 1000;
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: [], checkedAt: ultimo, ereditaFinoA: ultimo + 1, ereditaUltimoGiro: ultimo });
  });
  await page.reload();
  await risposta(page);

  await expect(page.locator('#thanksOverlay')).toBeVisible();
  await expect(page.locator('.dash-thanks-item-title')).toHaveText('#12 Stampa tagliata');
  // Guarda solo le schede cambiate: rileggerle tutte ogni giorno costava migliaia di letture.
  expect(await app.evaluate(() => globalThis.__lettureComplete)).toBe(0);
});
