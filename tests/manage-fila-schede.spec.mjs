// Gestione → Feedback con la fila (#3114, SPEC-FILA): Ricevuti solo i nuovi, Aspettano i lavori fermi sull'owner (un clic
// apre la domanda), Fila col selettore 3 2 1 0 ricordato, il posto sulle righe, gli spostamenti col tasto destro e col
// trascinamento, e la fila in Automazioni. Il main è finto in pagina, come in manage-fila-quanto.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });
const ORA = Date.now();
const GIORNO = 24 * 60 * 60 * 1000;

function fb(id, seq, extra = {}) {
  return {
    _id: id, _updateTime: 't1', text: `Testo ${id}.`, name: `Titolo ${id}`, seq, subSeq: 0,
    clientId: 'tester@example.com', createdAt: new Date(ORA - seq * 60000).toISOString(), images: [],
    status: 'todo', statusPublic: 'open', fiducia: 'fidato', ...extra,
  };
}

// Le righe della Fila: una per posto, più i casi che contano (fuso, fermo, numeri che mancano).
const RIGHE = [
  fb('emerg', 700, { priority: 3 }),
  fb('primo', 701, { priority: 2 }),
  fb('secondo', 702, { priority: 2 }),
  fb('terzo', 703, { priority: 2 }),
  fb('letto5', 704),
  fb('letto0', 705),
  fb('fermo', 706, { priority: 1, posto1: { motivo: 'fermo', su: 'aspetta #77', causa: 'attesa', rientra: true, dalMs: ORA - GIORNO } }),
  fb('catal', 707, { priority: 0 }),
  // Aspetta un altro feedback: resta in fila al suo posto, non in Aspettano.
  fb('attende', 708, { priority: 2, waitsFor: [{ id: 'primo', num: '701' }] }),
];
// Le righe fuori dalla Fila: un nuovo da giudicare, e i lavori fermi sull'owner.
const ALTRE = [
  fb('nuovo', 720, { status: 'aligned', fiducia: 'non_fidato' }),
  fb('domanda', 721, { priority: 2, domandeBloccanti: ['D-21'], updatedAt: new Date(ORA - 3 * GIORNO).toISOString() }),
  fb('l5', 722, { status: 'design', statusReason: 'l5', branch: 'worker/l5', updatedAt: new Date(ORA - GIORNO).toISOString() }),
  fb('chiarire', 723, { status: 'design', statusReason: 'clarify', domandaId: 'D-22', updatedAt: new Date(ORA).toISOString() }),
  fb('l4', 724, { status: 'design', statusReason: 'secaudit', branch: 'worker/l4', updatedAt: new Date(ORA - 2 * GIORNO).toISOString() }),
];

const QUANTO = {
  ok: true, accesa: true,
  voci: {
    emerg: { numero: '700', posto: 3, davanti: 0, giorni: 0 },
    primo: { numero: '701', posto: 2, davanti: 1, giorni: 0.5 },
    secondo: { numero: '702', posto: 2, davanti: 2 },
    attende: { numero: '708', posto: 2, davanti: 3, giorni: 1.5 },
    letto5: { numero: '704', posto: 1, motivo: 'da_giudicare', lettiPrima: 5 },
    letto0: { numero: '705', posto: 1, motivo: 'da_giudicare', lettiPrima: 0 },
    fermo: { numero: '706', posto: 1, motivo: 'fermo', su: 'aspetta #77' },
    catal: { numero: '707', posto: 0 },
  },
  fila: {
    tetto: 200, inFila: 4, emergenze: 1, giorni: 1.5,
    lavori: { 700: { partito: true }, 701: { perche: 'file occupati da #700' }, 702: { perche: 'posti finiti' } },
    incagliati: [{ numero: '700', ore: 15, dietro: ['701'] }],
  },
};

const DOMANDA = (id, fid) => ({
  id, numero: Number(id.slice(2)), stato: 'aperta', priorita: 'importante', titolo: `Domanda ${id}`, problema: 'Va scelto.',
  creataIl: ORA, origine: { tipo: 'feedback', id: fid }, legata: fid, blocca: true, consiglio: { opzione: 0, perche: 'meglio' },
  opzioni: [
    { testo: 'Sì', pro: 'va', contro: 'costa', azione: { tipo: 'riprendi', feedbackId: fid } },
    { testo: 'No', pro: 'costa meno', contro: 'non va', azione: { tipo: 'riprendi', feedbackId: fid } },
  ],
});

async function prepara(page, { quanto = QUANTO, righe = [...RIGHE, ...ALTRE], sessioni = null } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ quanto, sessioni }) => {
    // `quanto` e `rifiuta` si cambiano a metà prova: la fila che il server dà dopo un gesto, un salvataggio rifiutato.
    window.__fq = { chieste: 0, scritte: [], sessioni: [], quanto: null, rifiuta: '' };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fila_quanto_get') { window.__fq.chieste += 1; return window.__fq.quanto || quanto; }
      if (t === 'feedback_update') { window.__fq.scritte.push({ id: msg.id, priority: msg.priority, priorityManual: msg.priorityManual }); return { ok: true }; }
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'automation_sessions_get' && sessioni) return Object.assign({ ok: true, letto: true }, sessioni);
      if (t === 'automation_sessions_set' && sessioni) {
        if (window.__fq.rifiuta) return { ok: false, error: window.__fq.rifiuta };
        const patch = {};
        for (const k of ['filaAccesa', 'filaTetto', 'filaEsclusi', 'filaSogliaIncagliatoOre', 'gruppoCancello']) if (msg[k] !== undefined) patch[k] = msg[k];
        window.__fq.sessioni.push(patch);
        return Object.assign({ ok: true, letto: true }, sessioni, patch);
      }
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
  }, { quanto, sessioni });
  await page.evaluate((docs) => window.__mgTest.setData(docs), righe);
  await page.evaluate((ds) => window.__mgTest.setDomande(ds, {
    riferimenti: { domanda: { num: '#721', priorita: 2, stato: 'todo', motivo: '' }, chiarire: { num: '#723', priorita: 1, stato: 'design', motivo: 'clarify' } },
  }), [DOMANDA('D-21', 'domanda'), DOMANDA('D-22', 'chiarire')]);
}

const riga = (page, id) => page.locator(`.mg-item[data-id="${id}"]`);
const ids = (page) => page.locator('#mgList .mg-item').evaluateAll((els) => els.map((e) => e.dataset.id));
const voce = (page, n) => page.locator(`#mgFilaVoci [data-posto="${n}"]`);

test('Aspettano: i lavori fermi sull’owner dal più vecchio, con l’età; il clic apre la domanda; risposta data, torna in fila', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'inbox');
  expect(await ids(page)).toEqual(['nuovo']);

  const t0 = Date.now();
  await apriScheda(page, 'waiting');
  await expect(riga(page, 'domanda')).toBeVisible();
  console.log(`Aspettano aperta in ${Date.now() - t0} ms`);
  // Dal più vecchio; chi aspetta un altro feedback non sta qui.
  expect(await ids(page)).toEqual(['domanda', 'l4', 'l5', 'chiarire']);
  await expect(riga(page, 'domanda').locator('.mg-posto')).toHaveText('da 3 giorni');
  await expect(riga(page, 'domanda').locator('.mg-posto')).toHaveAttribute('title', /^Aspetta la tua risposta alla domanda\nFermo dal /);
  await expect(riga(page, 'l5').locator('.mg-posto')).toHaveText('da ieri');
  await expect(riga(page, 'chiarire').locator('.mg-posto')).toHaveText('da oggi');
  await expect(page.locator('.mg-tab[data-tab="waiting"] .mg-tab-count')).toHaveText('(4)');
  await page.screenshot({ path: join(SHOTS, 'manage-fila-aspettano.png') });

  // Il clic sulla riga apre la domanda.
  await riga(page, 'domanda').locator('.mg-item-title').click();
  await expect(page.locator('#panel-domande')).toHaveClass(/mg-panel--active/);
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-21"]')).toBeVisible();
  // Un'approvazione si apre col pannello del suo livello: la fusione (L5) e il controllo di sicurezza (L4).
  for (const [id, livello] of [['l5', 'l5'], ['l4', 'l4']]) {
    await page.locator('.mg-sezione[data-sezione="feedback"]').click();
    await apriScheda(page, 'waiting');
    await riga(page, id).locator('.mg-item-title').click();
    await expect(page.locator('#mgDetail')).toBeVisible();
    await expect(page.locator('#mgSide')).toBeVisible();
    await expect(page.locator(`#mgForme .mg-forma[data-livello="${livello}"]`)).toHaveClass(/mg-forma--scelta/);
    expect(await page.evaluate(() => window.__mgTest.livelloAperto()), id).toBe(livello);
  }
  await page.screenshot({ path: join(SHOTS, 'manage-fila-aspettano-l4.png') });

  // Risposta data: il server toglie la domanda che lo fermava, e il lavoro esce da Aspettano e torna al suo posto in fila.
  const risposto = { ...ALTRE[1], domandeBloccanti: [] };
  await page.evaluate((docs) => window.__mgTest.setData(docs), [...RIGHE, ALTRE[0], risposto, ALTRE[2], ALTRE[3], ALTRE[4]]);
  await apriScheda(page, 'waiting');
  expect(await ids(page)).toEqual(['l4', 'l5', 'chiarire']);
  await apriScheda(page, 'queue');
  await voce(page, 2).click();
  await expect(riga(page, 'domanda')).toBeVisible();
});

test('Fila: un posto alla volta coi conteggi, il posto sulla riga col perché nell’hover, la voce ricordata', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  const t0 = Date.now();
  await apriScheda(page, 'queue');
  await expect(page.locator('#mgFilaVoci')).toBeVisible();
  await expect(riga(page, 'primo').locator('.mg-posto')).toBeVisible();
  console.log(`Fila aperta coi posti in ${Date.now() - t0} ms`);

  await expect(voce(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(voce(page, 3)).toHaveText('3 (1)');
  await expect(voce(page, 2)).toHaveText('2 (4)');
  await expect(voce(page, 1)).toHaveText('1 (3)');
  await expect(voce(page, 0)).toHaveText('0 (1)');
  await expect(voce(page, 3)).toHaveAttribute('title', 'Emergenze: Partono appena possibile, davanti a tutta la fila.');
  await expect(page.locator('#mgListHead')).toHaveText('In fila');
  // Nell'ordine della fila; senza posto noto in fondo, col trattino.
  expect(await ids(page)).toEqual(['primo', 'secondo', 'attende', 'terzo']);
  await expect(riga(page, 'primo').locator('.mg-posto')).toHaveText('in fila: 2°, circa 0,5 giorni');
  await expect(riga(page, 'secondo').locator('.mg-posto')).toHaveText('in fila: 3°, giorni -');
  await expect(riga(page, 'terzo').locator('.mg-posto')).toHaveText('in fila: -');
  await expect(riga(page, 'primo').locator('.mg-posto')).toHaveAttribute('title', 'In fila\n1 davanti\nCirca 0,5 giorni\nNon parte: file occupati da #700');
  await expect(riga(page, 'secondo').locator('.mg-posto')).toHaveAttribute('title', /Non parte: posti finiti$/);
  await expect(riga(page, 'primo').locator('.mg-priority')).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, 'manage-fila-voce-2.png') });

  await voce(page, 3).click();
  expect(await ids(page)).toEqual(['emerg']);
  await expect(riga(page, 'emerg').locator('.mg-posto')).toHaveText('emergenza: 1°');
  await expect(riga(page, 'emerg').locator('.mg-posto')).toHaveAttribute('title', /In corso$/);
  await page.screenshot({ path: join(SHOTS, 'manage-fila-voce-3.png') });

  await voce(page, 1).click();
  await expect(page.locator('#mgListHead')).toHaveText('Fuori dalla fila');
  await expect(riga(page, 'fermo').locator('.mg-posto')).toHaveText('fermo: aspetta #77');
  await expect(riga(page, 'letto5').locator('.mg-posto')).toHaveText('da giudicare');
  await expect(riga(page, 'letto5').locator('.mg-posto')).toHaveAttribute('title', 'Fuori dalla fila\n5 verranno letti prima di lui');
  // Per prossimo letto: prima chi il giro legge prima, i fermi dopo.
  await page.locator('#mgSortBtn').click();
  await page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Per prossimo letto' }).click();
  expect(await ids(page)).toEqual(['letto0', 'letto5', 'fermo']);
  await expect(page.locator('#mgSortBtn')).toHaveAttribute('title', /Ordinamento: Per prossimo letto/);
  await page.screenshot({ path: join(SHOTS, 'manage-fila-voce-1.png') });

  // Fuori dalla voce 1 quell'ordine non c'è: il tasto dice il predefinito e il menu spunta quello (#3114.1).
  await voce(page, 0).click();
  expect(await ids(page)).toEqual(['catal']);
  await expect(page.locator('#mgSortBtn')).toHaveAttribute('title', 'Riordina i feedback — clic o tasto destro');
  await expect(page.locator('#mgSortBtn')).not.toHaveClass(/mg-sort-btn--active/);
  await page.locator('#mgSortBtn').click();
  await expect(page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Ordine predefinito' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Per prossimo letto' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await apriScheda(page, 'inbox');
  await expect(page.locator('#mgSortBtn')).toHaveAttribute('title', 'Riordina i feedback — clic o tasto destro');
  // Tornati alla voce 1 la scelta ricordata vale di nuovo.
  await apriScheda(page, 'queue');
  await voce(page, 1).click();
  await expect(page.locator('#mgSortBtn')).toHaveAttribute('title', /Ordinamento: Per prossimo letto/);
  expect(await ids(page)).toEqual(['letto0', 'letto5', 'fermo']);

  await voce(page, 0).click();
  expect(await ids(page)).toEqual(['catal']);
  await expect(riga(page, 'catal').locator('.mg-posto')).toHaveText('catalogo');
  await page.screenshot({ path: join(SHOTS, 'manage-fila-voce-0.png') });

  // Riaperta, la Fila riparte dalla voce scelta.
  await page.reload();
  await prepara(page);
  await apriScheda(page, 'queue');
  await expect(voce(page, 0)).toHaveAttribute('aria-pressed', 'true');
  expect(await ids(page)).toEqual(['catal']);
  await expect(page.locator('#mgSortBtn')).toHaveAttribute('title', 'Riordina i feedback — clic o tasto destro');
});

test('un lavoro che aspetta la fusione da cui nasce sta nella Fila, non nei Ricevuti; un giorno e un lavoro al singolare', async ({ openTab }) => {
  const page = await openTab(URL);
  const derivato = fb('derivato', 730, { status: 'unlabeled', statusReason: 'attesa_origine', parentId: 'primo', priority: 2 });
  const quanto = {
    ok: true, accesa: true,
    voci: { primo: { numero: '701', posto: 2, davanti: 1, giorni: 1 }, derivato: { numero: '730', posto: 2, davanti: 4 } },
    fila: { tetto: 200, inFila: 1, emergenze: 0, giorni: 1, lavori: {}, incagliati: [{ numero: '700', ore: 1, dietro: [] }] },
  };
  await prepara(page, { quanto, righe: [...RIGHE, ...ALTRE, derivato], sessioni: { filaAccesa: true } });
  await apriScheda(page, 'inbox');
  await expect(riga(page, 'nuovo')).toBeVisible();
  expect(await ids(page)).toEqual(['nuovo']);
  await expect(page.locator('.mg-tab[data-tab="inbox"] .mg-tab-count')).toHaveText('(1)');
  await apriScheda(page, 'queue');
  await voce(page, 2).click();
  await expect(riga(page, 'derivato')).toBeVisible();
  await expect(riga(page, 'primo').locator('.mg-posto')).toHaveText('in fila: 2°, circa 1 giorno');
  await expect(riga(page, 'primo').locator('.mg-posto')).toHaveAttribute('title', /\nCirca 1 giorno\n?/);
  // Dal dettaglio non si «manda nella Fila» una pratica che ci sta già: si può solo smettere di aspettare.
  await riga(page, 'derivato').locator('.mg-item-title').click();
  await expect(page.locator('#mgAcceptBtn')).toHaveText('Non aspettare più');
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgFilaLunghezza')).toHaveText('Lunghezza: 1 lavoro, circa 1 giorno');
  await expect(page.locator('#mgFilaIncagliati .mg-auto-warn')).toHaveText('#700 tiene i suoi file da 1 ora.');
});

test('approvare dice la scheda in cui va la pratica, e a fila accesa il posto che avrà davvero', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'queue');
  await expect(riga(page, 'primo').locator('.mg-posto')).toBeVisible();
  await apriScheda(page, 'inbox');
  await riga(page, 'nuovo').locator('.mg-item-title').click();
  const tasto = page.locator('#mgActions button').filter({ hasText: /^→ / }).first();
  await expect(tasto).toHaveText('→ Fila');
  await expect(tasto).toHaveAttribute('title', /va nella Fila\. Senza priorità resta fuori dalla fila, da giudicare/);
  await expect(page.locator('.mg-tab[data-tab="queue"]')).toHaveText(/^Fila/);
  await page.locator('#mgOwnerBar').screenshot({ path: join(SHOTS, 'manage-fila-approva.png') });
});

test('spostare di posto: tasto destro e trascinamento sulla voce, con «Annulla»', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'queue');
  await voce(page, 2).click();
  await expect(riga(page, 'primo').locator('.mg-posto')).toBeVisible();

  await riga(page, 'secondo').click({ button: 'right' });
  await menuDi(page).scegli('Emergenza');
  await expect(riga(page, 'secondo')).toHaveCount(0);
  await expect(voce(page, 3)).toHaveText('3 (2)');
  expect(await page.evaluate(() => window.__fq.scritte)).toEqual([{ id: 'secondo', priority: 3, priorityManual: true }]);

  await riga(page, 'primo').dragTo(voce(page, 0));
  await expect(riga(page, 'primo')).toHaveCount(0);
  await expect(voce(page, 0)).toHaveText('0 (2)');
  const avviso = page.locator('#mgToast');
  await expect(avviso).toContainText('#701 è nel catalogo.');
  await avviso.locator('.mg-toast-azione').click();
  await expect(riga(page, 'primo')).toBeVisible();
  await expect(voce(page, 0)).toHaveText('0 (1)');
  expect(await page.evaluate(() => window.__fq.scritte.map((s) => [s.id, s.priority]))).toEqual([['secondo', 3], ['primo', 0], ['primo', 2]]);
});

test('la pagina aperta segue la fila: una riga spostata altrove cambia voce, e i posti si rileggono', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'queue');
  await expect(riga(page, 'terzo').locator('.mg-posto')).toHaveText('in fila: -');
  const prima = await page.evaluate(() => window.__fq.chieste);
  await page.mouse.move(900, 700);
  const terzo = { ...RIGHE[3], priority: 0, _updateTime: 't2' };
  await page.evaluate(({ righe, d }) => {
    window.__mgTest.setLiveSources({
      listVersions: async () => righe.map((r) => ({ _id: r._id, _updateTime: r._id === d._id ? d._updateTime : r._updateTime })),
      getMany: async () => [d],
    });
  }, { righe: [...RIGHE, ...ALTRE], d: terzo });
  expect((await page.evaluate(() => window.__mgTest.pollNow())).changed).toBe(1);
  await expect(riga(page, 'terzo')).toHaveCount(0);
  await expect(voce(page, 0)).toHaveText('0 (2)');
  await expect.poll(() => page.evaluate(() => window.__fq.chieste)).toBe(prima + 1);
});

test('fila spenta: la Fila è la coda di oggi coi pallini, senza posti inventati; Aspettano resta', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, { quanto: { ok: true, accesa: false, voci: {} } });
  await apriScheda(page, 'queue');
  await expect.poll(() => page.evaluate(() => window.__fq.chieste)).toBe(1);
  await expect(page.locator('#mgFilaVoci')).toBeHidden();
  await expect(riga(page, 'primo').locator('.mg-priority')).toBeVisible();
  await expect(page.locator('#mgList .mg-posto')).toHaveCount(0);
  expect((await ids(page)).length).toBe(RIGHE.length);
  await apriScheda(page, 'waiting');
  await expect(riga(page, 'domanda').locator('.mg-posto')).toHaveText('da 3 giorni');
});

test('Automazioni: lunghezza, quanti per posto, incagliati, i numeri che si salvano da soli e la spiegazione al tasto destro', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, {
    sessioni: { filaAccesa: true, filaTetto: 200, filaSogliaIncagliatoOre: 12, filaEsclusi: ['src/shared/patchNotes.js', 'tests/verifica/'] },
  });
  await apriScheda(page, 'queue');
  await expect(riga(page, 'primo').locator('.mg-posto')).toBeVisible();
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgFilaAccesa')).toBeChecked();
  await expect(page.locator('#mgFilaLunghezza')).toHaveText('Lunghezza: 5 lavori, circa 1,5 giorni');
  await expect(page.locator('#mgFilaPosti')).toHaveText('Emergenze 1 · In fila 3 · Fuori dalla fila 3 (2 da giudicare, 1 fermo) · Catalogo 1');
  await expect(page.locator('#mgFilaIncagliati .mg-auto-warn')).toHaveText('#700 tiene i suoi file da 15 ore: lo aspettano #701.');
  await expect(page.locator('#mgFilaTetto')).toHaveValue('200');
  await expect(page.locator('#mgFilaEsclusi')).toHaveValue('src/shared/patchNotes.js\ntests/verifica/');
  await page.locator('#mgFilaBlock').screenshot({ path: join(SHOTS, 'manage-fila-automazioni.png') });

  await page.locator('#mgFilaTetto').fill('150');
  await page.locator('#mgFilaTetto').press('Tab');
  await expect.poll(() => page.evaluate(() => window.__fq.sessioni)).toEqual([{ filaTetto: 150 }]);
  await expect(page.locator('#mgFilaTettoMsg')).toHaveText('Salvato.');
  // Un numero storto non parte, e lo dice.
  await page.locator('#mgFilaSoglia').fill('0');
  await page.locator('#mgFilaSoglia').press('Tab');
  await expect(page.locator('#mgFilaSogliaMsg')).toContainText('Non salvato');
  expect(await page.evaluate(() => window.__fq.sessioni.length)).toBe(1);

  await page.locator('[data-fila-riga="filaTetto"] .mg-auto-sub-label').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toContainText('il manutentore non ne aggiunge altri');
  // «Valore di partenza» rimette quello del dato condiviso, e lo salva.
  await menuDi(page).scegli('Valore di partenza');
  await expect.poll(() => page.evaluate(() => window.__fq.sessioni.at(-1))).toEqual({ filaTetto: 200 });
  await expect(page.locator('#mgFilaTetto')).toHaveValue('200');

  // Quanti lavori server prova insieme il cancello (#4017): senza il campo sul server vale la partenza, e ci si torna.
  const insieme = page.locator('#mgGruppoCancello');
  await expect(insieme).toHaveValue('5');
  const limiti = await page.evaluate(() => window.SN_ROUTINE_SESSIONI.GRUPPO_CANCELLO);
  await expect(insieme).toHaveAttribute('min', String(limiti.min));
  await expect(insieme).toHaveAttribute('max', String(limiti.max));
  await insieme.fill(String(limiti.max + 1));
  await insieme.press('Tab');
  await expect(page.locator('#mgGruppoCancelloMsg')).toContainText(`da ${limiti.min} a ${limiti.max}. Non salvato.`);
  await insieme.fill('3');
  await insieme.press('Tab');
  await expect.poll(() => page.evaluate(() => window.__fq.sessioni.at(-1))).toEqual({ gruppoCancello: 3 });
  await expect(page.locator('#mgGruppoCancelloMsg')).toHaveText('Salvato.');
  await page.locator('[data-fila-riga="gruppoCancello"] label').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toContainText('una suite sola');
  await menuDi(page).scegli('Valore di partenza');
  await expect.poll(() => page.evaluate(() => window.__fq.sessioni.at(-1))).toEqual({ gruppoCancello: 5 });
  await expect(insieme).toHaveValue('5');

  // I file esclusi si salvano da soli, uno per riga.
  await page.locator('#mgFilaEsclusi').fill('src/shared/patchNotes.js\ndocs/');
  await page.locator('#mgFilaEsclusi').press('Tab');
  await expect.poll(() => page.evaluate(() => window.__fq.sessioni.at(-1))).toEqual({ filaEsclusi: ['src/shared/patchNotes.js', 'docs/'] });
  await expect(page.locator('#mgFilaEsclusiMsg')).toHaveText('Salvato.');
});

test('Automazioni, l’interruttore della fila: si salva, i posti delle righe si rileggono subito, un rifiuto lo rimette com’era', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, { sessioni: { filaAccesa: true, filaTetto: 200, filaSogliaIncagliatoOre: 12, filaEsclusi: [] } });
  await apriScheda(page, 'queue');
  await expect(page.locator('#mgFilaVoci')).toBeVisible();
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgFilaAccesa')).toBeChecked();

  // Il server rifiuta: l'interruttore torna acceso e il perché si legge accanto.
  await page.evaluate(() => { window.__fq.rifiuta = 'il server è in manutenzione'; });
  await page.locator('#mgFilaSwitch').click();
  await expect(page.locator('#mgFilaMsg')).toHaveText('Non salvato: il server è in manutenzione. Riprova.');
  await expect(page.locator('#mgFilaAccesa')).toBeChecked();
  expect(await page.evaluate(() => window.__fq.sessioni)).toEqual([]);

  // Spenta davvero: si salva, la fila si rilegge subito e le righe tornano ai pallini.
  const prima = await page.evaluate(() => window.__fq.chieste);
  await page.evaluate(() => { window.__fq.rifiuta = ''; window.__fq.quanto = { ok: true, accesa: false, voci: {} }; });
  const t0 = Date.now();
  await page.locator('#mgFilaSwitch').click();
  await expect(page.locator('#mgFilaMsg')).toHaveText('Salvato.');
  await expect(page.locator('#mgFilaAccesa')).not.toBeChecked();
  expect(await page.evaluate(() => window.__fq.sessioni)).toEqual([{ filaAccesa: false }]);
  await expect.poll(() => page.evaluate(() => window.__fq.chieste)).toBeGreaterThan(prima);
  await expect(page.locator('#mgFilaPosti')).toHaveText('Emergenze - · In fila - · Fuori dalla fila - (- da giudicare, - fermi) · Catalogo -');
  console.log(`interruttore spento e fila riletta in ${Date.now() - t0} ms`);
  await apriScheda(page, 'queue');
  await expect(page.locator('#mgFilaVoci')).toBeHidden();
  await expect(riga(page, 'primo').locator('.mg-priority')).toBeVisible();
});

test('Automazioni a fila spenta: i numeri che non si sanno sono trattini', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, { quanto: { ok: true, accesa: false, voci: {} }, sessioni: { filaAccesa: false } });
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgFilaAccesa')).not.toBeChecked();
  await expect(page.locator('#mgFilaLunghezza')).toHaveText('Lunghezza: - lavori, giorni -');
  await expect(page.locator('#mgFilaPosti')).toHaveText('Emergenze - · In fila - · Fuori dalla fila - (- da giudicare, - fermi) · Catalogo -');
  await expect(page.locator('#mgFilaIncagliati')).toBeHidden();
});
