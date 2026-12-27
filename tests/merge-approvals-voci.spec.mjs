// I blocchi di una fusione ferma letti per intero (#1404): guardie toccate, capacità nuove e diff da guardare
// separati; ogni riga col suo file e numero, che apre il diff su GitHub; tre righe di contesto a richiesta; l'elenco
// completo. Vale per le schede in attesa (Automazioni) e per le fuse senza chiedere (Log): il disegno è uno solo.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const SHA = 'a1b2c3d4'.repeat(5);
const BASE = 'b0b0b0b0'.repeat(5);
const DIFF = `https://github.com/sathyaram1/Filo/compare/${BASE}...${SHA}`;
const GIORNO = 24 * 60 * 60 * 1000;

const voce = (file, riga, testo, extra = {}) => Object.assign({
  file, riga, testo, url: `${DIFF}#diff-${'0'.repeat(64)}R${riga}`,
  prima: ['   const a = 1;', '   const b = 2;', '-  vecchio();'], dopo: ['   return r;', ' }', ' '],
}, extra);

const CAPACITA = Array.from({ length: 40 }, (_, i) => voce(`src/main/servizio${i}.js`, 10 + i, `execFile('strumento-${i}', [percorso]);`));

function richiesta(over = {}) {
  return Object.assign({
    id: 'cd12cd34ef56ab12cd34ef56',
    branch: 'claude/blocchi-per-intero',
    sha: SHA,
    diffUrl: DIFF,
    who: 'owner@esempio',
    blocks: [
      { gate: 'child_process', gruppo: 'capacita', label: 'Avvia un programma esterno', voci: CAPACITA, more: 0 },
      { gate: 'guard_the_guards', gruppo: 'guardie', label: 'Tocca aree protette', voci: [{ file: 'firestore.rules', testo: '', url: `${DIFF}#diff-${'1'.repeat(64)}` }], more: 0 },
      {
        gate: 'diff_integrity', gruppo: 'contenuto', label: 'Il diff non si lascia leggere per intero',
        voci: [
          { file: 'tools/aiuto.bin', testo: 'file binario che non è un’immagine né un PDF', url: 'javascript:alert(1)' },
          voce('src/x.js', 3, '<img src=x onerror="window.__iniettato=1">', { url: 'https://sito-qualunque.com/x' }),
        ],
        more: 2,
      },
    ],
    createdAtMs: Date.now() - 60 * 1000,
    expiresAtMs: Date.now() + GIORNO,
    expired: false,
    used: false,
    discarded: false,
  }, over);
}

async function apriGestione(page, { pending = [], preapproved = [] } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((cfg) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') {
        return { ok: true, pending: cfg.pending, failed: [], recent: [], preapproved: cfg.preapproved, preapprovedTotal: cfg.preapproved.length, ttlMs: 7 * 24 * 60 * 60 * 1000 };
      }
      return orig(msg);
    };
  }, { pending, preapproved });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await apriScheda(page, 'automation');
}

test('una fusione ferma dice guardie, capacità e diff separati, con file, riga e l’elenco intero', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });

  await expect(card.locator('.sn-mac-gruppo-title')).toHaveText(['Guardie toccate', 'Capacità nuove', 'Diff da guardare a mano']);
  // L'elenco intero: quaranta righe, le prime dodici a vista e le altre a un clic; nessun taglio a 160 caratteri.
  const capacita = card.locator('.sn-mac-gruppo[data-gruppo="capacita"] .sn-mac-voce');
  await expect(capacita).toHaveCount(40);
  await expect(capacita.nth(11)).toBeVisible();
  await expect(capacita.nth(12)).toBeHidden();
  await card.locator('.sn-mac-gruppo[data-gruppo="capacita"] .sn-mac-tutte').click();
  await expect(capacita.nth(39)).toBeVisible();
  await expect(capacita.nth(39)).toContainText('src/main/servizio39.js:49');
  await expect(capacita.nth(39)).toContainText("execFile('strumento-39', [percorso]);");

  // File e riga aprono quella riga nel diff su GitHub, in una scheda.
  const dove = capacita.first().locator('a.sn-mac-voce-dove');
  await expect(dove).toHaveText('src/main/servizio0.js:10');
  await expect(dove).toHaveAttribute('href', `${DIFF}#diff-${'0'.repeat(64)}R10`);
  await expect(dove).toHaveAttribute('target', '_blank');
  // Il commit in testa apre il diff intero.
  await expect(card.locator('a.sn-mac-sha')).toHaveAttribute('href', DIFF);

  // Tre righe prima e dopo, a richiesta: la riga scattata in evidenza.
  const intorno = capacita.first().locator('.sn-mac-intorno');
  await expect(intorno).toBeHidden();
  await capacita.first().locator('.sn-mac-voce-testo').click();
  await expect(intorno).toBeVisible();
  await expect(intorno.locator('.sn-mac-intorno-riga')).toHaveCount(7);
  await expect(intorno.locator('.is-voce')).toHaveText("+execFile('strumento-0', [percorso]);");

  // Le guardie: il percorso, senza riga.
  await expect(card.locator('.sn-mac-gruppo[data-gruppo="guardie"] .sn-mac-voce')).toHaveText('firestore.rules');
  // Quante non entrano si dice.
  await expect(card.locator('.sn-mac-gruppo[data-gruppo="contenuto"]')).toContainText('… e altre 2');
  await card.screenshot({ path: 'tests/.shots/merge-approvals-voci-chiaro.png' }).catch(() => {});
});

// #3793: una difesa tolta scritta con «+» si legge al contrario, proprio dove l'owner decide.
test('una riga tolta si riconosce a voce chiusa e aperta, con o senza righe intorno; le altre restano col «+»', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const voci = [
    voce('src/main/auth/a.js', 7, 'if (!proprietario) return;', { tolta: true }),
    voce('src/main/auth/b.js', 9, 'if (!token) return;', { tolta: true, prima: [], dopo: [] }),
    voce('src/main/auth/c.js', 11, 'consenti();'),
  ];
  await apriGestione(page, { pending: [richiesta({ blocks: [{ gate: 'removed_check', gruppo: 'guardie', label: 'Toglie un controllo da un file di confine', voci, more: 0 }] })] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  const testa = card.locator('.sn-mac-voce-testo');
  await expect(testa).toHaveText(['-if (!proprietario) return;', '-if (!token) return;', 'consenti();']);
  for (const [i, riga] of [[0, 'line-through'], [1, 'line-through'], [2, 'none']]) await expect(testa.nth(i)).toHaveCSS('text-decoration-line', riga);
  await testa.nth(0).click();
  await testa.nth(2).click();
  const scattate = card.locator('.is-voce');
  await expect(scattate).toHaveText(['-if (!proprietario) return;', '+consenti();']);
  await expect(scattate.nth(0)).toHaveAttribute('data-segno', 'meno');
  await expect(scattate.nth(1)).toHaveAttribute('data-segno', 'piu');
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await card.screenshot({ path: `tests/.shots/merge-approvals-tolta-${tema}.png` }).catch(() => {});
  }
});

test('un indirizzo che non è di GitHub non diventa un collegamento, e il codice si legge come testo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta()] });
  const contenuto = page.locator('#mgMergeApprovalsOrphans .sn-mac-gruppo[data-gruppo="contenuto"]');
  await expect(contenuto).toBeVisible({ timeout: 8_000 });
  await expect(contenuto.locator('.sn-mac-voce a')).toHaveCount(0);
  await expect(contenuto.locator('.sn-mac-voce-dove').first()).toHaveText('tools/aiuto.bin');
  await expect(contenuto).toContainText('<img src=x onerror="window.__iniettato=1">');
  await expect(contenuto.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__iniettato)).toBeUndefined();
});

// #3433: le frasi del server, raggruppate. Il codice resta dietro il collegamento al diff.
const FRASI = [
  { titolo: 'Servizi nuovi', frasi: ['Nomina per la prima volta il servizio api.meteo.it (in src/main/meteo.js, tests/unit/meteo.test.mjs)', 'Nomina per la prima volta il servizio cdn.meteo.it (in src/main/meteo.js)'] },
  { titolo: 'Dipendenze', frasi: ['Aggiunge la dipendenza x⟨U+000A⟩<img src=x onerror="window.__iniettato=1">https://cattivo.it (versione ^1.0.0)'] },
  { titolo: 'File protetti', frasi: Array.from({ length: 14 }, (_, i) => `Tocca src/main/auth/passo${i}.js (accesso e chiavi)`) },
];

test('con le frasi del server la richiesta si legge senza codice, tutta a vista, e si approva subito', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriGestione(page, { pending: [richiesta({ frasi: FRASI })] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(card.locator('.sn-mac-gruppo-title')).toHaveText(FRASI.map((g) => g.titolo));
  await expect(card.locator('.sn-mac-frase')).toHaveText(FRASI.flatMap((g) => g.frasi));
  for (const f of await card.locator('.sn-mac-frase').all()) await expect(f).toBeVisible();
  await expect(card).not.toContainText('execFile');
  // Un nome scelto da chi scrive la modifica resta testo; il collegamento è uno, al diff.
  await expect(card.locator('img')).toHaveCount(0);
  await expect(card.locator('a')).toHaveCount(1);
  await expect(card.locator('a')).toHaveAttribute('href', DIFF);
  const approva = card.locator('.sn-mac-btn-go');
  await expect(approva).toHaveText('Approva e fondi');
  await approva.click();
  await expect(approva).toHaveText('Confermi?');
});

test('le fuse senza chiedere, nel Log, si leggono con lo stesso disegno', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const fusa = richiesta({
    id: 'ee12cd34ef56ab12cd34ef56', used: true, outcome: 'merged', preapproved: true, skippedL5: true, motivo: 'fiducia',
    mergeSha: 'c'.repeat(40), diffUrl: `https://github.com/sathyaram1/Filo/commit/${'c'.repeat(40)}`, decidedAtMs: Date.now() - 1000,
  });
  await apriGestione(page, { preapproved: [fusa] });
  await apriScheda(page, 'log');
  const riga = page.locator('#mgMergeApprovalsPreapproved .sn-mac-preapproved-row');
  await expect(riga).toBeVisible({ timeout: 8_000 });
  await expect(riga.locator('.sn-mac-gruppo-title')).toHaveText(['Guardie toccate', 'Capacità nuove', 'Diff da guardare a mano']);
  await expect(riga.locator('.sn-mac-gruppo[data-gruppo="capacita"] .sn-mac-voce')).toHaveCount(40);
  await expect(riga.locator('a.sn-mac-sha')).toHaveAttribute('href', `https://github.com/sathyaram1/Filo/commit/${'c'.repeat(40)}`);
});

test('tema scuro: la scheda e l’intorno restano leggibili', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.emulateMedia({ colorScheme: 'dark' });
  await apriGestione(page, { pending: [richiesta()] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  await card.locator('.sn-mac-gruppo[data-gruppo="capacita"] .sn-mac-voce-testo').first().click();
  const [fondo, testo] = await card.locator('.sn-mac-intorno .is-voce').first().evaluate((n) => {
    const cs = getComputedStyle(n);
    return [getComputedStyle(n.closest('.sn-mac-card')).backgroundColor, cs.color];
  });
  expect(fondo).not.toBe(testo);
  await card.screenshot({ path: 'tests/.shots/merge-approvals-voci-scuro.png' }).catch(() => {});
});

// Il sì vale per tutto il commit: con voci chiuse non si dà, e nessun carattere invisibile cambia quello che si legge (#1502).
test('quattordici voci: tutte visibili a elenco aperto, e il sì aspetta che l’elenco sia aperto', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const quattordici = Array.from({ length: 14 }, (_, i) => voce(`src/main/modulo${i}.js`, 5 + i, `spawn('passo-${i}');`));
  quattordici[13] = voce('src/main/modulo13.js', 18, 'if (admin)\u202E { consenti(); }\u2066 // ok');
  const req = richiesta({ blocks: [{ gate: 'child_process', gruppo: 'capacita', label: 'Avvia un programma esterno', voci: quattordici, more: 0 }] });
  await apriGestione(page, { pending: [req] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  const voci = card.locator('.sn-mac-voce');
  const approva = card.locator('.sn-mac-btn-go');
  await expect(voci).toHaveCount(14);
  await expect(voci.nth(12)).toBeHidden();
  await expect(approva).toHaveText('Apri le 2 voci');
  await expect(card.locator('.sn-mac-btn-quiet')).toBeEnabled();
  await card.screenshot({ path: 'tests/.shots/merge-approvals-14-chiuse.png' }).catch(() => {});

  await card.locator('.sn-mac-tutte').filter({ hasText: 'Mostra le altre 2 voci' }).click();
  for (let i = 0; i < 14; i++) await expect(voci.nth(i)).toBeVisible();
  await expect(card.locator('.sn-mac-tutte')).toHaveCount(0);
  await expect(approva).toHaveText('Approva e fondi');
  await expect(approva).toBeEnabled();
  // Il carattere che rigira il testo si vede per quello che è.
  await expect(voci.nth(13).locator('.sn-mac-voce-testo')).toHaveText('if (admin)⟨U+202E⟩ { consenti(); }⟨U+2066⟩ // ok');
  await expect(voci.nth(13).locator('.sn-mac-voce-testo .sn-mac-invisibile')).toHaveText(['⟨U+202E⟩', '⟨U+2066⟩']);
  await card.screenshot({ path: 'tests/.shots/merge-approvals-14-aperte.png' }).catch(() => {});

  // Una rilettura ridisegna la card: le voci aperte restano aperte, e il tasto acceso.
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card .sn-mac-voce').nth(13)).toBeVisible();
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card .sn-mac-btn-go')).toBeEnabled();
  await page.locator('#mgMergeApprovalsOrphans .sn-mac-card .sn-mac-btn-go').click();
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-card .sn-mac-btn-go')).toHaveText('Confermi?');
});

test('voci che un server di prima non ha mandato: si dice quante, dove stanno, e il tasto aspetta che le apri', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const dodici = Array.from({ length: 12 }, (_, i) => voce(`src/main/m${i}.js`, 1 + i, `exec('x${i}');`));
  const req = richiesta({ id: 'ab12cd34ef56ab12cd34ef99', blocks: [{ gate: 'child_process', gruppo: 'capacita', label: 'Avvia un programma esterno', voci: dodici, more: 7 }] });
  await apriGestione(page, { pending: [req] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(card.locator('.sn-mac-btn-go')).toHaveText('Apri le 7 voci');
  await card.locator('.sn-mac-tutte').filter({ hasText: 'Mostra le altre 7 voci' }).click();
  const mancanti = card.locator('.sn-mac-mancanti');
  await expect(mancanti).toBeVisible();
  await expect(mancanti).toContainText('… e altre 7 che il server non ha mandato');
  await expect(mancanti.locator('a')).toHaveAttribute('href', DIFF);
  await expect(card.locator('.sn-mac-btn-go')).toHaveText('Approva e fondi');
  await expect(card.locator('.sn-mac-btn-go')).toBeEnabled();
});

// #2250: con voci chiuse il tasto non è spento, che sembrerebbe una fusione in corso: dice di aprirle e le apre.
test('voci chiuse: «Apri le 8 voci» è acceso, le apre tutte e porta in vista la prima, poi diventa «Approva e fondi»', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const venti = Array.from({ length: 20 }, (_, i) => voce(`src/main/venti${i}.js`, 1 + i, `spawn('v-${i}');`));
  const sedici = Array.from({ length: 16 }, (_, i) => voce(`src/main/sedici${i}.js`, 1 + i, `exec('s-${i}');`));
  const req = richiesta({ blocks: [
    { gate: 'child_process', gruppo: 'capacita', label: 'Avvia un programma esterno', voci: venti, more: 0 },
    { gate: 'guard_the_guards', gruppo: 'guardie', label: 'Tocca aree protette', voci: sedici, more: 0 },
  ] });
  await apriGestione(page, { pending: [req] });
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 8_000 });
  const approva = card.locator('.sn-mac-btn-go');
  // Le nascoste di tutti i blocchi: 8 delle venti più 4 delle sedici.
  await expect(approva).toHaveText('Apri le 12 voci');
  await expect(approva).toBeEnabled();
  await expect(approva).toHaveAttribute('title', /non hai ancora visto/);
  await expect(card.locator('.sn-mac-serve-aprire')).toHaveCount(0);
  await card.locator('.sn-mac-gruppo[data-gruppo="guardie"] .sn-mac-tutte').click();
  await expect(approva).toHaveText('Apri le 8 voci');
  await expect(approva).toBeEnabled();
  await card.screenshot({ path: 'tests/.shots/merge-approvals-apri-voci.png' }).catch(() => {});

  // Il clic apre, non arma: niente «Confermi?».
  await approva.click();
  const capacita = card.locator('.sn-mac-gruppo[data-gruppo="capacita"] .sn-mac-voce');
  for (let i = 12; i < 20; i++) await expect(capacita.nth(i)).toBeVisible();
  await expect(card.locator('.sn-mac-tutte')).toHaveCount(0);
  await expect(capacita.nth(12)).toBeInViewport();
  await expect(approva).toHaveText('Approva e fondi');
  await expect(approva).toBeEnabled();

  // Poi il sì di sempre, con la sua conferma.
  await approva.click();
  await expect(approva).toHaveText('Confermi?');
});

test('un doppio clic su «Apri le voci» le apre e basta: non arma il sì', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const venti = Array.from({ length: 20 }, (_, i) => voce(`src/main/d${i}.js`, 1 + i, `spawn('d-${i}');`));
  await apriGestione(page, { pending: [richiesta({ blocks: [{ gate: 'child_process', gruppo: 'capacita', label: 'Avvia un programma esterno', voci: venti, more: 0 }] })] });
  const approva = page.locator('#mgMergeApprovalsOrphans .sn-mac-card .sn-mac-btn-go');
  await expect(approva).toHaveText('Apri le 8 voci', { timeout: 8_000 });
  await approva.dblclick();
  await expect(approva).toHaveText('Approva e fondi');
});
