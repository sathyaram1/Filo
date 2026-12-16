// L'AVVISO DELLE FUSIONI IN ATTESA — docs/SPEC-RIDISEGNO-MAX.md §10.
//
// COSA DEVE ESSERE VERO
//   I controlli deterministici del server fermano le fusioni che toccano le
//   aree protette. Il lavoro locale dell'owner ci cade dentro quasi sempre, e
//   senza una superficie dove approvarlo non avrebbe nessuna strada verso il
//   ramo principale.
//
//   Dal contratto del 13/09/2026 quella superficie è la SEGNALAZIONE: una
//   fusione ferma è un feedback col quadrato rosso, e i tasti stanno nel
//   pannello di quel quadrato (vedi tests/livelli-forme.spec.mjs). Questo file
//   copre l'altra metà — le richieste che una segnalazione non ce l'hanno (un
//   ramo locale chiuso con `npm run finish`, senza numero): vivono in
//   Automazioni, con gli stessi tasti, e deve restare vero che:
//
//     1. l'owner le trova lì, con ramo, commit, chi ha chiesto e i motivi del
//        blocco — ANCHE SE la pagina era già aperta: prima l'elenco si leggeva
//        solo all'apertura, quindi l'avviso di cui parla il terminale non
//        compariva mai sotto gli occhi di chi lo aspettava;
//     2. sulle schede-lista non compaiono: lì non hanno più niente da fare, e
//        rubavano altezza alle tre aree (#498);
//     3. un utente qualunque non le vede MAI, e il main gli risponde di no
//        anche se prova a chiamare il comando a mano; una scheda su un sito
//        qualunque non riceve nemmeno l'avviso di aggiornamento (dice su cosa
//        sta lavorando l'owner);
//     4. la prima schermata del browser NON le mostra: la home di tutti i
//        giorni non è il posto delle pratiche dell'owner;
//     5. la scheda dice CHI ha chiesto la fusione.
//
//   In più: approvare non parte al primo click (è irreversibile), e "Scarta"
//   toglie la richiesta senza fondere niente.
//
// COME
//   In test non c'è né una sessione da proprietario né il backend di sicurezza:
//   si stubba il canale verso il main (stesso schema di manage-page.spec.mjs) e
//   si ripercorre il codice VERO di lettura e disegno. Il gate d'origine e il
//   gate proprietario si verificano invece SENZA stub, sul main vero.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const NEWTAB = 'filo://newtab/';
const MANAGE = 'filo://manage/manage.html';

const SHA = 'a1b2c3d4'.repeat(5);

const GIORNO = 24 * 60 * 60 * 1000;

function richiesta(over = {}) {
  return Object.assign({
    id: 'ab12cd34ef56ab12cd34ef56',
    branch: 'claude/approvazione-fusioni',
    sha: SHA,
    who: 'owner@esempio',
    blocks: [
      { gate: 'guard_the_guards', label: 'Tocca aree protette (guardie, regole del database, chiavi, automatismi)', items: ['firestore.rules', 'scripts/lib/owner-merge.mjs'], more: 0 },
      { gate: 'dependency_change', label: 'Cambia le dipendenze del progetto', items: ['package.json'], more: 0 },
    ],
    createdAtMs: Date.now() - 2 * 60 * 1000,
    expiresAtMs: Date.now() + GIORNO - 2 * 60 * 1000,
    expired: false,
    used: false,
    discarded: false,
  }, over);
}

/**
 * Quello che fa il main quando il campanello suona: rilegge e manda l'elenco
 * alle pagine filo:// aperte. Si usa la funzione VERA di broadcast
 * (globalThis.SN_BROADCAST_FILO), non una copia.
 */
async function avvisaDalMain(app, payload) {
  await app.evaluate((_electron, msg) => globalThis.SN_BROADCAST_FILO(msg), {
    type: 'merge_approvals_changed',
    pending: payload.pending || [],
    recent: payload.recent || [],
    ttlMs: GIORNO,
  });
}

/**
 * Sostituisce il canale verso il main: chi sono (proprietario o no) e cosa c'è
 * in attesa. Tutto il resto passa all'handler vero.
 *
 * Registra le chiamate di approvazione/scarto su `window.__macCalls`, così si
 * può asserire che il gesto è arrivato davvero al main — non solo che la UI ha
 * cambiato colore.
 */
async function stubApprovals(page, { admin = true, pending = [], failed = [], recent = [], approveReply = null } = {}) {
  await page.evaluate((cfg) => {
    window.__macCalls = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: cfg.admin, isAdmin: cfg.admin, profile: null };
      if (t === 'merge_approvals_get') {
        if (!cfg.admin) return { ok: false, error: 'Operazione riservata agli amministratori.' };
        // Al primo scarto la scheda "approvata ma non avvenuta" esce
        // dall'elenco, come farebbe il server: serve per asserire che dopo
        // "Segna come sistemata" la scheda sparisce davvero.
        const failedNow = cfg.failed.filter((f) => !window.__macCalls.some((c) => c.op === 'discard' && c.id === f.id));
        return { ok: true, pending: cfg.pending, failed: failedNow, recent: cfg.recent, ttlMs: 7 * 24 * 60 * 60 * 1000 };
      }
      if (t === 'merge_approval_approve') {
        window.__macCalls.push({ op: 'approve', id: msg.id });
        return cfg.approveReply || { ok: true, result: 'merged', sha: 'deadbeefcafe' };
      }
      if (t === 'merge_approval_discard') {
        window.__macCalls.push({ op: 'discard', id: msg.id });
        return { ok: true, result: 'discarded' };
      }
      return orig(msg);
    };
  }, { admin, pending, failed, recent, approveReply });
}

/**
 * Gestione → Automazioni, dove vivono le fusioni ferme che NON nascono da una
 * segnalazione (un ramo locale, senza numero: sono queste le richieste finte
 * di questo file). Quelle che nascono da una segnalazione si approvano dal
 * quadrato della sua scheda — `tests/livelli-forme.spec.mjs`.
 */
async function apriGestione(page, opts) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubApprovals(page, opts);
  await page.evaluate((admin) => window.__mgTest.setAdmin(admin), opts?.admin !== false);
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await apriScheda(page, 'automation');
}

/** Gestione → Log: dove vive la traccia delle decisioni passate (#1110). */
async function apriLog(page, opts) {
  await apriGestione(page, opts);
  await apriScheda(page, 'log');
}

// ── 1. Una fusione senza segnalazione l'owner la trova in Automazioni ───────

test('Automazioni: una fusione ferma senza segnalazione c’è, e dice ramo, commit e perché', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });

  const avviso = page.locator('#mgMergeApprovalsOrphans .sn-mac');
  await expect(avviso).toBeVisible({ timeout: 8_000 });
  await expect(avviso).toContainText('Una fusione aspetta il tuo via libera');
  await expect(avviso).toContainText('claude/approvazione-fusioni');
  await expect(avviso).toContainText(SHA.slice(0, 8));
  // I motivi del blocco in parole dell'owner: senza, "approva" è un sì al buio.
  await expect(avviso).toContainText('Tocca aree protette');
  await expect(avviso).toContainText('firestore.rules');
  await expect(avviso).toContainText('Cambia le dipendenze del progetto');
  // La scadenza si dice PRIMA, non premendo il bottone — e la finestra è di un
  // giorno, quindi si legge in ore.
  await expect(avviso.locator('.sn-mac-expiry')).toContainText(/scade fra \d+ ore/);

  // Nei Ricevuti non c'è più niente del genere: le tre aree non hanno più
  // niente sopra che le schiacci.
  await expect(page.locator('#panel-list .sn-mac')).toHaveCount(0);
});

// ── 1ter. Su quale main sono girati gli unit della fusione (#929) ───────────
//
// Al clic, anche giorni dopo, nessuno rifà gli unit sul risultato della fusione: la scheda dice quando sono girati.

test('la scheda dice su quale main sono girati gli unit della fusione, e che approvando non si rifanno', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const prova = { esito: 'verde', mainSha: 'c0ffee00'.repeat(5), atMs: Date.now() - 3 * 60 * 60 * 1000 };
  await apriGestione(page, { pending: [richiesta({ provaUnit: prova })] });

  const riga = page.locator('#mgMergeApprovalsOrphans .sn-mac .sn-mac-prova');
  await expect(riga).toHaveText('Unit verdi sulla fusione con main di 3 ore fa', { timeout: 8_000 });
  await expect(riga).toHaveAttribute('title', /c0ffee00.*non si rifanno/);
  await page.locator('#mgMergeApprovalsOrphans .sn-mac').first().screenshot({ path: 'tests/.shots/merge-approvals-prova-unit.png' }).catch(() => {});
});

test('una richiesta di prima, senza la prova, non dice niente degli unit', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-prova')).toHaveCount(0);
});

// ── 1bis. Un sì già dato che non ha prodotto niente resta in vista ──────────
//
// Caso vero (#500, 27/08): approvata, conflitto di merge, e la scheda è
// sparita fra le decisioni passate — l'owner si è ritrovato con "niente da
// accettare" e un ramo mai fuso, senza nessun segno visibile.

test('una fusione approvata ma non avvenuta resta in vista, con la spiegazione', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const conflitto = richiesta({
    id: 'ff12cd34ef56ab12cd34ef56',
    branch: 'worker/lavoro-in-conflitto',
    used: true,
    outcome: 'conflict',
    decidedAtMs: Date.now() - 60 * 60 * 1000,
  });
  // Anche SENZA nessuna richiesta in attesa: il conflitto basta da solo.
  await apriGestione(page, { pending: [], failed: [conflitto] });

  const avviso = page.locator('#mgMergeApprovalsOrphans .sn-mac-failed');
  await expect(avviso).toBeVisible({ timeout: 8_000 });
  await expect(avviso).toContainText('Una fusione approvata non è avvenuta');
  await expect(avviso).toContainText('worker/lavoro-in-conflitto');
  await expect(avviso).toContainText('la fusione NON è avvenuta');
  // Niente "Approva": non c'è più niente da approvare.
  await expect(avviso.locator('.sn-mac-btn-go')).toHaveCount(0);
});

test('"Segna come sistemata" arriva al main e la scheda sparisce', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const conflitto = richiesta({ id: 'ff12cd34ef56ab12cd34ef56', used: true, outcome: 'conflict' });
  await apriGestione(page, { pending: [], failed: [conflitto] });

  await page.locator('#mgMergeApprovalsOrphans .sn-mac-card-failed button', { hasText: 'Segna come sistemata' }).click();
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-failed')).toHaveCount(0, { timeout: 8_000 });
  const calls = await page.evaluate(() => window.__macCalls);
  expect(calls).toEqual([{ op: 'discard', id: 'ff12cd34ef56ab12cd34ef56' }]);
});

test('due richieste = due schede, e il titolo lo dice', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta(), richiesta({ id: 'ff'.repeat(12), branch: 'claude/altro' })],
  });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card')).toHaveCount(2);
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).toContainText('2 fusioni aspettano');
});

test('la scheda dice CHI ha chiesto la fusione', async ({ openTab }) => {
  // Questa superficie esiste per separare chi chiede da chi approva: il server
  // manda già l'identità della richiesta, e non mostrarla le toglieva metà del
  // senso.
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta({ who: 'sathya@esempio.it' })] });
  const chi = page.locator('#mgMergeApprovalsOrphans .sn-mac-who');
  await expect(chi).toBeVisible({ timeout: 8_000 });
  await expect(chi).toHaveText('chiesta da sathya@esempio.it');
});

test('una richiesta senza email non stampa un identificativo tecnico', async ({ openTab }) => {
  // Una stringa opaca non dice niente a chi deve decidere: si dice cosa
  // significa, non la si mostra.
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta({ who: 'K3nD9xQw1aZ7mB2pL0rT' })] });
  const chi = page.locator('#mgMergeApprovalsOrphans .sn-mac-who');
  await expect(chi).toBeVisible({ timeout: 8_000 });
  await expect(chi).toContainText(/senza email/i);
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).not.toContainText('K3nD9xQw1aZ7mB2pL0rT');
});

// ── 1 bis. Una pagina GIÀ APERTA se ne accorge ──────────────────────────────
//
// Il guasto vero, e ci si è cascati subito: il terminale dice "approvala da
// Filo", ma la pagina leggeva l'elenco solo all'apertura. Con la pagina già
// aperta non compariva niente finché non se ne apriva una nuova.

test('la Gestione già aperta vede arrivare una richiesta nuova, senza riaprire niente', async ({ app, openTab }) => {
  const page = await openTab(MANAGE);
  // La situazione vera: pagina aperta da un pezzo, niente in sospeso.
  await apriGestione(page, { pending: [] });
  await expect(page.locator('#mgMergeApprovalsOrphans')).toBeHidden();

  // …e adesso una fusione viene bloccata dai controlli. Nessuno tocca questa
  // pagina: è il main ad avvisarla.
  await avvisaDalMain(app, { pending: [richiesta()] });

  const avviso = page.locator('#mgMergeApprovalsOrphans .sn-mac');
  await expect(avviso).toBeVisible({ timeout: 8_000 });
  await expect(avviso).toContainText('claude/approvazione-fusioni');
  await expect(avviso).toContainText('Tocca aree protette');
});

test('e sparisce da sola quando la richiesta non c’è più', async ({ app, openTab }) => {
  // L'owner può averla decisa da un'altra finestra: un avviso che resta lì
  // dopo che non c'è più niente da approvare fa cliccare a vuoto.
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).toBeVisible({ timeout: 8_000 });

  await avvisaDalMain(app, { pending: [] });
  await expect(page.locator('#mgMergeApprovalsOrphans')).toBeHidden({ timeout: 8_000 });
});

// ── 2. Vive in Automazioni, e nelle schede-lista non compare ────────────────

test('l’elenco vive in Automazioni: sulle schede-lista non c’è', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).toBeVisible({ timeout: 8_000 });

  for (const scheda of ['inbox', 'queue', 'waiting', 'resolved', 'archived']) {
    await apriScheda(page, scheda);
    await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).not.toBeVisible();
    await expect(page.locator('#panel-list .sn-mac')).toHaveCount(0);
  }

  // Tornando in Automazioni è ancora lì, senza ricaricare niente.
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac')).toBeVisible();
});

test('senza richieste non compare niente', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [] });
  await expect(page.locator('#mgMergeApprovalsOrphans')).toBeHidden();
  await expect(page.locator('.sn-mac')).toHaveCount(0);
});

// ── 3. La prima schermata non la mostra più ─────────────────────────────────

test('la home NON mostra l’avviso, nemmeno se il main avvisa', async ({ app, openTab }) => {
  // Scelta owner 2026-08-26: la home di tutti i giorni non è il posto delle
  // pratiche dell'owner — la decisione vive nei Ricevuti della Gestione.
  const page = await openTab(NEWTAB);
  await expect(page.locator('#input')).toBeVisible({ timeout: 8_000 });
  await avvisaDalMain(app, { pending: [richiesta()] });
  // Un attimo per essere sicuri che l'avviso sia stato consegnato e ignorato.
  await page.waitForTimeout(500);
  await expect(page.locator('#mergeApprovals')).toHaveCount(0);
  await expect(page.locator('.sn-mac')).toHaveCount(0);
});

// ── 4. Un utente qualunque non la vede, e il main gli dice di no ────────────

test('un utente normale non vede l’avviso, nemmeno se il server avesse qualcosa', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  // `admin:false` → la lettura risponde "riservato", come fa il main vero.
  await apriGestione(page, { admin: false, pending: [richiesta()] });
  await expect(page.locator('#mgMergeApprovalsOrphans')).toBeHidden();
  await expect(page.locator('.sn-mac')).toHaveCount(0);
});

test('il main rifiuta lettura, approvazione e scarto a chi non è il proprietario', async ({ openTab }) => {
  // Nessuno stub: è il gate VERO. Su userData pulito non c'è nessuna sessione,
  // quindi questo è esattamente ciò che vede un utente qualunque.
  const page = await openTab(NEWTAB);
  await expect(page.locator('#input')).toBeVisible({ timeout: 8_000 });
  for (const type of ['merge_approvals_get', 'merge_approval_approve', 'merge_approval_discard']) {
    const r = await page.evaluate((t) => window.filo.message({ type: t, id: 'ab12cd34ef56ab12cd34ef56' }), type);
    expect(r, type).toBeTruthy();
    expect(r.ok, type).toBe(false);
    expect(String(r.error || ''), type).toMatch(/amministrator/i);
  }
});

test('una pagina web NON può chiedere se c’è una fusione in attesa, né approvarla', async ({ app, shell }) => {
  // Il canale dei messaggi è UNO solo e ci arrivano anche i content script dei
  // siti visitati. Senza il gate d'origine, un sito saprebbe su cosa sta
  // lavorando l'owner (il nome del ramo, i file toccati) e potrebbe tentare di
  // far approvare una fusione mentre lui guarda altrove — cioè esattamente la
  // cosa che questa superficie esiste per impedire.
  void shell; // attende il boot: SN_HANDLE_MESSAGE dev'essere montato
  const out = await app.evaluate(async () => {
    const MSG = globalThis.SN_MSG.MSG;
    const web = { url: 'https://sito-ostile.example/pagina' };
    const send = (type) => globalThis.SN_HANDLE_MESSAGE({ type, id: 'ab12cd34ef56ab12cd34ef56' }, web);
    return {
      get: await send(MSG.MERGE_APPROVALS_GET),
      approve: await send(MSG.MERGE_APPROVAL_APPROVE),
      discard: await send(MSG.MERGE_APPROVAL_DISCARD),
    };
  });
  // Il confronto resta ESATTO: nella risposta a un sito non deve comparire
  // nient'altro, nemmeno un campo che sembra innocuo (quante fusioni ci sono,
  // se c'è un owner su questa macchina). `code` è il motivo in una parola, e
  // serve a chi deve DIRE all'utente cosa è successo: senza, un rifiuto arriva
  // a una pagina come un errore qualunque e finisce tradotto in «controlla la
  // connessione», che manda a guardare la cosa sbagliata.
  const rifiuto = { ok: false, code: 'forbidden', error: 'forbidden' };
  expect(out.get).toEqual(rifiuto);
  expect(out.approve).toEqual(rifiuto);
  expect(out.discard).toEqual(rifiuto);
});

test('l’avviso NON arriva alle schede su siti qualunque', async ({ app, openTab, testServer }) => {
  // Il messaggio porta nomi di rami e percorsi di file: dice su cosa sta
  // lavorando l'owner. È la stessa regola del gate d'origine sugli handler,
  // vista dal verso opposto — se un sito non lo può chiedere, non glielo si
  // manda nemmeno da soli.
  await openTab(MANAGE);
  await testServer.openReady(openTab, '<html><body><p>sito qualunque</p></body></html>');

  const conteggi = await app.evaluate(({ BrowserWindow }) => {
    const spie = [];
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win._filoTabs) continue;
      for (const t of win._filoTabs.tabs) {
        const wc = t.view.webContents;
        const spia = { url: String(wc.getURL() || ''), n: 0 };
        const orig = wc.send.bind(wc);
        wc.send = (...a) => { spia.n++; return orig(...a); };
        spie.push(spia);
      }
    }
    globalThis.SN_BROADCAST_FILO({ type: 'merge_approvals_changed', pending: [], recent: [] });
    return spie.map((s) => ({ url: s.url, n: s.n }));
  });

  const filo = conteggi.filter((c) => c.url.startsWith('filo://'));
  const web = conteggi.filter((c) => c.url.startsWith('http://'));
  expect(filo.length, 'serve almeno una pagina filo:// aperta').toBeGreaterThan(0);
  expect(web.length, 'serve almeno una scheda su un sito qualunque').toBeGreaterThan(0);
  for (const c of filo) expect(c.n, c.url).toBeGreaterThan(0);
  for (const c of web) expect(c.n, c.url).toBe(0);
});

// ── 5. Approvare e scartare ─────────────────────────────────────────────────

test('approvare chiede conferma sul posto, e il gesto arriva al main', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });

  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await expect(btn).toBeVisible({ timeout: 8_000 });

  // Irreversibile → il primo click NON manda niente: chiede conferma sul posto.
  await btn.click();
  await expect(btn).toHaveText('Confermi?');
  expect(await page.evaluate(() => window.__macCalls), 'primo click').toEqual([]);

  await btn.click();
  // L'esito che conta per l'owner: il codice è su main.
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText(/su main/i, { timeout: 8_000 });
  const calls = await page.evaluate(() => window.__macCalls);
  expect(calls).toEqual([{ op: 'approve', id: 'ab12cd34ef56ab12cd34ef56' }]);
});

test('scartare va dritto, e non fonde niente', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });

  await page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-quiet').click();
  await expect.poll(() => page.evaluate(() => window.__macCalls), { timeout: 8_000 })
    .toEqual([{ op: 'discard', id: 'ab12cd34ef56ab12cd34ef56' }]);
  expect((await page.evaluate(() => window.__macCalls)).some((c) => c.op === 'approve')).toBe(false);
});

// ── Gli esiti che non sono "fatto" ──────────────────────────────────────────

test('se il ramo è andato avanti l’avviso lo dice, e non finge di aver pubblicato', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta()],
    approveReply: { ok: true, result: 'stale', headSha: 'ff'.repeat(20) },
  });
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await btn.click();
  await btn.click();
  const status = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
  await expect(status).toContainText(/andato avanti/i, { timeout: 8_000 });
  await expect(status).toContainText(/npm run finish/);
  await expect(status).not.toContainText(/su main/);
});

test('#1497: la richiesta di un ramo del server lo dice, e il sì racconta che la fusione la porta il server', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta({ repo: 'server', who: 'cancello del server', blocks: [
      { gate: 'guard_the_guards', label: 'Tocca aree protette (guardie, regole del database, chiavi, automatismi)', items: ['functions/src/l5/gates.js'], more: 0 },
    ] })],
    approveReply: { ok: true, result: 'server', esito: 'server:attesa_suite' },
  });
  const ramo = page.locator('#mgMergeApprovalsOrphans .sn-mac-branch');
  await expect(ramo).toHaveText('server · claude/approvazione-fusioni', { timeout: 8_000 });
  await expect(ramo).toHaveAttribute('title', /filo-security/);
  await page.locator('#mgMergeApprovalsOrphans .sn-mac').first().screenshot({ path: 'tests/.shots/merge-approvals-server-1497.png' }).catch(() => {});
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await btn.click();
  await btn.click();
  const status = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
  await expect(status).toContainText(/Approvata: il server riprende/, { timeout: 8_000 });
  await expect(status).not.toContainText(/inatteso|nessuna fusione/i);
  await page.locator('#mgMergeApprovalsOrphans .sn-mac').first().screenshot({ path: 'tests/.shots/merge-approvals-server-1497-dopo.png' }).catch(() => {});
});

test('un guasto del server non diventa un “fatto”: si dice, e la richiesta resta', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta()],
    approveReply: { ok: false, error: 'callable ownerMergeApprovals 500: github_unreachable' },
  });
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await btn.click();
  await btn.click();
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText(/non raggiungibile/i, { timeout: 8_000 });
  // La richiesta è ancora lì: si può riprovare senza rifare i controlli.
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card')).toHaveCount(1);
  await expect(btn).toBeEnabled();
});

test('dopo un guasto i tasti sono dove erano: ripremere nello stesso punto riarma Approva, non scarta', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta()],
    approveReply: { ok: false, error: 'callable ownerMergeApprovals 500: github_unreachable' },
  });
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await expect(btn).toBeVisible({ timeout: 8_000 });
  const prima = await btn.boundingBox();
  const punto = { x: prima.x + 3, y: prima.y + prima.height / 2 };
  await page.mouse.click(punto.x, punto.y);
  await page.mouse.click(punto.x, punto.y);
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText(/non raggiungibile/i, { timeout: 8_000 });
  await expect(btn).toBeEnabled();
  const dopo = await btn.boundingBox();
  for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(dopo[k] - prima[k]), `Approva si è mosso (${k})`).toBeLessThan(0.5);

  await page.mouse.click(punto.x, punto.y);
  await expect(btn).toHaveText('Confermi?');
  expect(await page.evaluate(() => window.__macCalls)).toEqual([{ op: 'approve', id: 'ab12cd34ef56ab12cd34ef56' }]);
});

// Una rilettura che arriva mentre «Confermi?» è armato aspetta: rifatta sotto il
// cursore, la card perdeva la conferma e un elenco cambiato spostava i tasti (#550).
test('una rilettura mentre «Confermi?» è armato aspetta che la conferma finisca, poi arriva', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  const host = page.locator('#mgMergeApprovalsOrphans');
  const go = host.locator('.sn-mac-btn-go');
  await expect(go).toBeVisible({ timeout: 8_000 });
  await go.click();
  await expect(go).toHaveText('Confermi?');

  const altra = richiesta({ id: 'ff12cd34ef56ab12cd34ef99', branch: 'claude/altro-ramo' });
  await page.evaluate((lista) => window.__mgTest.loadMergeApprovals({ ok: true, pending: lista, failed: [], recent: [] }),
    [altra, richiesta()]);
  await page.waitForTimeout(300);
  await expect(host.locator('.sn-mac-card')).toHaveCount(1);
  await expect(go).toHaveText('Confermi?');

  // Disarmata da sola, la card lascia passare l'elenco nuovo.
  await expect(host.locator('.sn-mac-card')).toHaveCount(2, { timeout: 8_000 });
  await expect(host).toContainText('claude/altro-ramo');
});

test('un guasto alla conferma resta scritto anche quando la rilettura rimandata ridisegna la card', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta()],
    approveReply: { ok: false, error: 'callable ownerMergeApprovals 500: github_unreachable' },
  });
  const host = page.locator('#mgMergeApprovalsOrphans');
  const go = host.locator('.sn-mac-btn-go');
  await expect(go).toBeVisible({ timeout: 8_000 });
  await go.click();
  await expect(go).toHaveText('Confermi?');
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await go.click();
  await expect(host.locator('.sn-mac-status')).toContainText(/non raggiungibile/i, { timeout: 8_000 });
  await page.waitForTimeout(500);
  await expect(host.locator('.sn-mac-status')).toContainText(/non raggiungibile/i);
  await expect(go).toBeEnabled();
});

// La coda di un doppio clic non è una conferma: «Approva e fondi» è irreversibile
// (stessa guardia del cestino dell'editor, #415).
test('un doppio clic su «Approva e fondi» arma soltanto; il clic voluto dopo fonde', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  const go = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await expect(go).toBeVisible({ timeout: 8_000 });
  await go.dblclick();
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__macCalls)).toEqual([]);
  await expect(go).toHaveText('Confermi?');
  await go.click();
  await expect.poll(() => page.evaluate(() => window.__macCalls)).toEqual([{ op: 'approve', id: 'ab12cd34ef56ab12cd34ef56' }]);
});

// ── La traccia delle decisioni passate (Log) ────────────────────────

test('il Log elenca le decisioni già prese: un’eccezione deve lasciare traccia', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriLog(page, {
    pending: [],
    recent: [
      richiesta({ id: '11'.repeat(12), used: true, outcome: 'merged', decidedAtMs: Date.now() - 3 * 60 * 1000 }),
      richiesta({ id: '22'.repeat(12), branch: 'claude/scartato', discarded: true, decidedAtMs: Date.now() - 9 * 60 * 1000 }),
    ],
  });
  const recenti = page.locator('#mgMergeApprovalsRecent');
  await expect(recenti).toBeVisible({ timeout: 8_000 });
  await expect(recenti).toContainText('approvata e fusa');
  await expect(recenti).toContainText('scartata');
  await expect(recenti).toContainText('claude/scartato');
  // Chi, cosa, quando: senza il "chi" la traccia risponde a due domande su tre.
  await expect(recenti).toContainText('chiesta da owner@esempio');
});

// ── 6. Le due provenienze, e il legame con la segnalazione ──────────────────
//
// Il blocco di sicurezza ferma sia il lavoro locale sia quello di
// un'automazione. Finiscono nello stesso elenco, ma non sono la stessa cosa da
// approvare: il lavoro di un'automazione nasce dal testo di uno sconosciuto, e
// la scheda deve dire quale segnalazione era — con un click per aprirla, visto
// che l'avviso vive già dentro la dashboard dei feedback.

test('una fusione fermata a un’automazione si riconosce da quella locale', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [
      richiesta({ id: 'aa11bb22cc33aa11bb22cc33', origin: 'routine', num: '412', who: 'secaudit · notturna', branch: 'claude/feedback-412' }),
      richiesta({ id: 'bb22cc33dd44bb22cc33dd44', origin: 'locale', who: 'sathya@esempio.it' }),
    ],
  });

  const automazione = page.locator('#mgMergeApprovalsOrphans .sn-mac-card[data-origin="routine"]');
  const locale = page.locator('#mgMergeApprovalsOrphans .sn-mac-card[data-origin="locale"]');
  await expect(automazione).toBeVisible({ timeout: 8_000 });
  await expect(locale).toBeVisible();

  // La provenienza si legge sulla scheda, e porta al numero della segnalazione.
  await expect(automazione.locator('.sn-mac-origin')).toContainText(/automazione/i);
  await expect(automazione.locator('.sn-mac-origin')).toContainText('#412');
  await expect(locale.locator('.sn-mac-origin')).not.toContainText(/automazione/i);

  // …e si approva da lì, come quella locale: è il punto di tutta la modifica.
  await automazione.locator('.sn-mac-btn-go').click();
  await automazione.locator('.sn-mac-btn-go').click();
  await expect
    .poll(() => page.evaluate(() => window.__macCalls), { timeout: 8_000 })
    .toEqual([{ op: 'approve', id: 'aa11bb22cc33aa11bb22cc33' }]);
});

test('il numero della segnalazione si stampa con UN cancelletto, comunque arrivi', async ({ openTab }) => {
  // Il server manda `num` a volte già con il `#` davanti: la richiesta vera
  // del 2026-08-26 stampava "feedback ##444".
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta({ origin: 'routine', num: '#444', who: 'secaudit · notturna' })],
  });
  const origin = page.locator('#mgMergeApprovalsOrphans .sn-mac-origin');
  await expect(origin).toBeVisible({ timeout: 8_000 });
  await expect(origin).toContainText('feedback #444');
  await expect(origin).not.toContainText('##');
});

test('se la segnalazione c’è, la richiesta NON sta in Automazioni: sta sulla sua scheda', async ({ openTab }) => {
  // È la regola nuova: una fusione ferma è una segnalazione col quadrato rosso.
  // In Automazioni restano solo quelle che una segnalazione non ce l'hanno —
  // un ramo locale chiuso con la pubblicazione, che un numero non ha.
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta({ origin: 'routine', num: '#412', who: 'secaudit · notturna' })],
  });
  await page.evaluate(() => window.__mgTest.setData([{
    _id: 'test-fb-412',
    text: 'Il menu della copertina perde metà delle voci.',
    name: 'Menu copertina',
    seq: 412,
    subSeq: 0,
    status: 'design',
    statusReason: 'l5',
    clientId: 'tester@example.com',
    createdAt: '2026-08-20T10:00:00Z',
    images: [],
  }]));

  // Sparita da Automazioni…
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card')).toHaveCount(0);

  // …e riconoscibile nella lista, fra i lavori che aspettano una tua decisione (#3114).
  await apriScheda(page, 'waiting');
  const card = page.locator('.mg-item', { hasText: 'Menu copertina' });
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(card.locator('.mg-fusione-badge')).toBeVisible();

  // Il quadrato della scheda porta i tasti di sempre.
  await card.click();
  await page.locator('#mgLivelliRow .mg-forma[data-livello="l5"]').click();
  await expect(page.locator('#mgSideBody .sn-mac-card')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('#mgSideBody .sn-mac-btn-go')).toBeVisible();
});

test('una richiesta di un’automazione non manda l’owner a lanciare la pubblicazione locale', async ({ openTab }) => {
  // Il consiglio sbagliato è peggio di nessun consiglio: quel comando pubblica
  // il lavoro di QUESTO computer, e non c'entra niente con un ramo scritto da
  // un'automazione.
  const page = await openTab(MANAGE);
  await apriGestione(page, {
    pending: [richiesta({ origin: 'routine', num: '412' })],
    approveReply: { ok: true, result: 'stale', headSha: 'f'.repeat(40) },
  });

  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  await card.locator('.sn-mac-btn-go').click();
  await card.locator('.sn-mac-btn-go').click();

  const esito = card.locator('.sn-mac-status');
  await expect(esito).toBeVisible({ timeout: 8_000 });
  await expect(esito).not.toContainText('npm run finish');
});

// ── 7. Il riallineamento fatto dal server ───────────────────────────────────
//
// Approvata, ma main era andato avanti: il server fonde main nel ramo, rifà i
// controlli e o fonde, o chiude la richiesta `stale` e ne apre una nuova per la
// punta riallineata coi soli blocchi nuovi. L'elenco delle decise deve dirlo:
// prima una `stale` consumata compariva come «approvata».

const RIA = { from: SHA, to: 'e'.repeat(40), mainSha: 'd'.repeat(40) };

test('Log: una richiesta riallineata dal server NON compare come «approvata»', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriLog(page, {
    pending: [],
    recent: [
      richiesta({ id: '33'.repeat(12), branch: 'worker/riallineata', used: true, outcome: 'stale', realigned: RIA, newRequestId: '44'.repeat(12), decidedAtMs: Date.now() - 3 * 60 * 1000 }),
      richiesta({ id: '55'.repeat(12), branch: 'worker/decaduta', used: true, outcome: 'stale', decidedAtMs: Date.now() - 5 * 60 * 1000 }),
      richiesta({ id: '66'.repeat(12), branch: 'worker/fusa-dopo', used: true, outcome: 'merged', realigned: RIA, decidedAtMs: Date.now() - 9 * 60 * 1000 }),
    ],
  });
  const recenti = page.locator('#mgMergeApprovalsRecent');
  await expect(recenti).toBeVisible({ timeout: 8_000 });
  const riga = (branch) => recenti.locator('.sn-mac-recent-row', { hasText: branch }).locator('.sn-mac-recent-what');
  await expect(riga('worker/riallineata')).toHaveText('riallineata, chiede di nuovo');
  await expect(riga('worker/decaduta')).toHaveText('decaduta');
  await expect(riga('worker/fusa-dopo')).toHaveText('approvata, riallineata e fusa');
});

test('Ricevuti: la richiesta nata dal riallineamento dice che è la punta riallineata e mostra solo il nuovo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const nuova = richiesta({
    id: '44'.repeat(12), sha: RIA.to, supersedes: '33'.repeat(12), realigned: RIA,
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette (guardie, regole del database, chiavi, automatismi)', items: ['scripts/lib/owner-merge.mjs'], more: 0 }],
  });
  await apriGestione(page, { pending: [nuova] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toHaveCount(1, { timeout: 8_000 });
  await expect(card.locator('.sn-mac-realigned')).toContainText('Punta riallineata su main dal server (era ' + SHA.slice(0, 8) + ')');
  await expect(card.locator('.sn-mac-realigned')).toContainText('solo ciò che non avevi ancora visto');
  await expect(card.locator('.sn-mac-why')).toContainText('solo il nuovo');
  await expect(card.locator('.sn-mac-block')).toHaveCount(1);
  await expect(card.locator('.sn-mac-block')).toContainText('scripts/lib/owner-merge.mjs');
  // Una richiesta normale non ha la riga.
  await apriGestione(page, { pending: [richiesta()] });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-realigned')).toHaveCount(0);
});

test('approvare una richiesta che il server riallinea con blocchi nuovi: l’esito lo dice, e l’elenco si ricarica con la nuova', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const vecchia = richiesta();
  const nuova = richiesta({ id: '44'.repeat(12), sha: RIA.to, supersedes: vecchia.id, realigned: RIA });
  await apriGestione(page, {
    pending: [vecchia],
    approveReply: { ok: true, result: 'stale', headSha: RIA.to, realigned: RIA, newRequest: nuova.id, newBlocks: nuova.blocks },
  });
  // Dopo l'approvazione il server elenca la richiesta nuova al posto della vecchia.
  await page.evaluate((n) => {
    const orig = window.filo.message;
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'merge_approvals_get' && window.__macCalls.some((c) => c.op === 'approve')) {
        return { ok: true, pending: [n], failed: [], recent: [], ttlMs: 7 * 24 * 60 * 60 * 1000 };
      }
      return orig(msg);
    };
  }, nuova);
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await btn.click();
  await btn.click();
  const status = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
  await expect(status).toContainText(/riallineato il ramo/, { timeout: 8_000 });
  await expect(status).toContainText(/richiesta nuova/);
  await expect(status).not.toContainText(/decade/);
  await expect(status).not.toContainText(/npm run finish/);
  // …e la scheda nuova prende il posto della vecchia, con la riga del riallineamento.
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-realigned')).toHaveCount(1, { timeout: 8_000 });
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card')).toHaveAttribute('data-request-id', nuova.id);
});

test('approvata ma non avvenuta: se il server ha provato a riallineare, la scheda dice perché non ci è riuscito', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const conflitto = richiesta({
    id: 'ff12cd34ef56ab12cd34ef56', origin: 'routine', num: '#582', used: true, outcome: 'conflict',
    realignReason: 'riallineamento automatico non riuscito: realign_branch_moved (genitori: abc)',
    decidedAtMs: Date.now() - 60 * 1000,
  });
  await apriGestione(page, { pending: [], failed: [conflitto] });
  const why = page.locator('#mgMergeApprovalsOrphans .sn-mac-card-failed .sn-mac-why');
  await expect(why).toContainText('Il server ha provato a riallineare da sé, senza riuscirci: ', { timeout: 8_000 });
  await expect(why).toContainText('si era mosso');
  await expect(why).not.toContainText('realign_branch_moved');
});
