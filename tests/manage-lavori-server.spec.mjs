// I LAVORI SERVER IN GESTIONE (#1159, SPEC-DOMANDE.md §6–7).
//
// COSA DEVE ESSERE VERO
//   1. I lavori col segno `localOnly` non hanno una scheda loro (#1575): stanno nella scheda del loro stato, con
//      l'etichetta «server».
//   2. Automazioni: l'interruttore «Lavori server alle routine» nasce spento (campo assente), si accende e si spegne,
//      e ogni gesto arriva al main come `lavoriServer` vero/falso; un salvataggio fallito torna indietro e lo dice.
//   3. Una pratica passata in cloud che aspetta il PC lo dice sulla scheda («Pronto: aspetta il PC»); rimessa in coda no.
//   4. La scheda di un lavoro passato dice che la fusione arriva al prossimo giro del server (#4058).
//   5. #2258: un lavoro fermo «resta locale» ha nel dettaglio «Dichiara fidato com'è»: prima il server dice cosa, la
//      conferma rimanda quello che l'owner ha visto, e il fermo sparisce; un rifiuto lo dice e lascia riprovare.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const SEGNO = { by: 'owner@esempio', at: Date.parse('2026-10-10T08:00:00Z') };

function fb(over = {}) {
  return Object.assign({
    _id: 'srv-1', name: 'Il token del server si rinnova', text: 'Lavoro sul server.',
    seq: 1200, subSeq: 0, status: 'todo', statusPublic: 'open',
    clientId: 'owner:me', senderProof: 'admin', fiducia: 'fidato', localOnly: SEGNO,
    createdAt: '2026-10-10T07:00:00Z', images: [],
  }, over);
}

async function stubAutomazioni(page, { lavoriServer, rompi = false } = {}) {
  await page.evaluate((cfg) => {
    window.__auto = { enabled: false, autoApprove: {}, routinesEnabled: true };
    if (cfg.lavoriServer !== undefined) window.__auto.lavoriServer = cfg.lavoriServer;
    window.__autoSets = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg && msg.type === 'automation_get') return Object.assign({ ok: true }, window.__auto);
      if (msg && msg.type === 'automation_set') {
        window.__autoSets.push(Object.fromEntries(Object.entries(msg).filter(([k]) => k !== 'type')));
        if (cfg.rompi) return { ok: false, error: 'rete giù' };
        if (typeof msg.lavoriServer === 'boolean') window.__auto.lavoriServer = msg.lavoriServer;
        return Object.assign({ ok: true }, window.__auto);
      }
      return orig(msg);
    };
  }, { lavoriServer, rompi });
}

// L'indice dei lavori che restano locali, come lo scrive il server (#2826): la Gestione lo chiede al main, non alle schede.
async function stubLocali(page, lavori) {
  await page.evaluate((l) => {
    window.__locali = l;
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (!msg || msg.type !== 'routine_locali_get') return orig(msg);
      return { ok: true, lavori: window.__locali };
    };
  }, lavori);
}

async function apriAutomazioni(page, opts) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo);
  await apriScheda(page, 'automation');
  await stubAutomazioni(page, opts);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.loadAutoMode());
}

const cambia = (page, acceso) => page.evaluate((v) => {
  const el = document.getElementById('mgLavoriServer');
  el.checked = v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, acceso);

test('nessuna scheda «Lavori server»: il lavoro col segno sta nella scheda del suo stato, con l’etichetta', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await expect(page.locator('.mg-tab[data-tab="local"]')).toHaveCount(0);
  await expect(page.locator('.mg-tab', { hasText: /Lavori (server|locali)/ })).toHaveCount(0);
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [fb()]);
  await apriScheda(page, 'queue');
  await expect(page.locator('.mg-item[data-id="srv-1"] .mg-local-badge')).toHaveText('server');
});

// #2217: le routine prendono un lavoro server solo fidato; a uno non fidato l'etichetta non lo promette.
test('l’etichetta «server» di un lavoro non fidato dice che aspetta il timbro, quella di un fidato le routine', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); },
    [fb(), fb({ _id: 'srv-2', seq: 1201, fiducia: 'non_fidato', localOnly: { by: 'routine', at: SEGNO.at } })]);
  await apriScheda(page, 'queue');
  await expect(page.locator('.mg-item[data-id="srv-1"] .mg-local-badge')).toHaveAttribute('title', /Lo prendono le routine/);
  const nonFidato = page.locator('.mg-item[data-id="srv-2"] .mg-local-badge');
  await expect(nonFidato).toHaveAttribute('title', /non fidato: nessuna routine lo prende finché non lo segni fidato/);
  await expect(nonFidato).not.toHaveAttribute('title', /Lo prendono le routine/);
});

test('Automazioni: «Lavori server alle routine» nasce spento, si accende e si spegne, e arriva al main', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriAutomazioni(page);
  const sw = page.locator('#mgLavoriServer');
  await expect(page.locator('#mgLavoriServerBlock')).toBeVisible();
  await expect(page.locator('#mgLavoriServerBlock')).toContainText('Lavori server alle routine');
  await expect(page.locator('#mgLavoriServer + .mg-switch-track')).toBeVisible();
  await expect(sw).toBeEnabled();
  await expect(sw).not.toBeChecked();

  await cambia(page, true);
  await expect.poll(() => page.evaluate(() => window.__auto.lavoriServer)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__autoSets)).toContainEqual({ lavoriServer: true });
  await expect(sw).toBeChecked();

  await cambia(page, false);
  await expect.poll(() => page.evaluate(() => window.__auto.lavoriServer)).toBe(false);
  await expect(sw).not.toBeChecked();
  // Solo il campo toccato: gli altri interruttori non viaggiano con lui.
  expect(await page.evaluate(() => window.__autoSets)).toEqual([{ lavoriServer: true }, { lavoriServer: false }]);
});

test('Automazioni: acceso sul server si legge acceso; un salvataggio fallito torna indietro e lo dice', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriAutomazioni(page, { lavoriServer: true, rompi: true });
  const sw = page.locator('#mgLavoriServer');
  await expect(sw).toBeChecked();
  await cambia(page, false);
  await expect(page.locator('#mgLavoriServerMsg')).toContainText('NON è cambiata');
  await expect(sw).toBeChecked();
});

test('Automazioni: chi non è owner vede l’interruttore ma non lo muove', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await apriScheda(page, 'automation');
  await page.evaluate(() => window.__mgTest.setAdmin(false));
  await expect(page.locator('#mgLavoriServer')).toBeDisabled();
});

test('una pratica passata che aspetta il PC lo dice sulla scheda; rimessa in coda no', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubAutomazioni(page);
  const pronta = fb({ status: 'revision_security', attesa: 'fusione_server', branch: 'worker/srv-1-20261012T090000Z' });
  const rimessa = fb({ _id: 'srv-2', seq: 1201, status: 'todo', attesa: 'fusione_server' });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [pronta, rimessa]);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  const riga = page.locator('.mg-item[data-id="srv-1"] .mg-attesa-server');
  await expect(riga).toHaveText('Pronto: aspetta il PC');
  await expect(riga).toHaveAttribute('title', /aspetta il tuo PC.*fusioni-server/);
  await expect(page.locator('.mg-item[data-id="srv-1"]')).not.toContainText('sessione locale');
  await expect(page.locator('.mg-item[data-id="srv-2"]')).toBeVisible();
  await expect(page.locator('.mg-item[data-id="srv-2"] .mg-attesa-server')).toHaveCount(0);
});

test('#2036: un lavoro server che nessuna routine prende sta fermo sulla scheda, col motivo; sanato torna all’iter', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubAutomazioni(page, { lavoriServer: true });
  await page.evaluate(() => window.__mgTest.loadAutoMode());
  const fermo = fb({ _id: 'srv-6', seq: 1903, status: 'revision_security', branch: 'worker/srv-6-20261101T090000Z' });
  const sanato = fb({ _id: 'srv-7', seq: 1904, status: 'revision_security', branch: 'worker/srv-7-20261101T090000Z' });
  const sporco = fb({ _id: 'srv-8', seq: 1905, status: 'revision_capability', branch: 'worker/srv-8-20261101T090000Z' });
  // I segni stanno nell'indice del server, non sulle schede (#2826).
  await stubLocali(page, {
    'srv-6': { motivi: ['ramo non pulito', '<b>ramo del server non pulito</b>'], ruolo: 'secaudit', atMs: Date.parse('2026-11-01T12:00:00Z'),
      cause: ['ramo dell’app: il commit 1234abcd non l’ha dichiarato nessun biglietto pulito', 'la sanatoria della coda non lo toglie: <i>il commit 1234abcd è nato quando nessuna sessione pulita registrata sul ramo era viva</i>'] },
    'srv-8': { motivi: ['contenuto scritto da un biglietto sporco'], ruolo: 'new-work', atMs: Date.parse('2026-11-01T12:00:00Z') },
  });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [fermo, sanato, sporco]);
  // Fermi sull'owner finché non li dichiara fidati: stanno in Aspettano (#3203).
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  const riga = page.locator('.mg-item[data-id="srv-6"] .mg-attesa-server');
  await expect(riga).toHaveText('Fermo: resta locale');
  await expect(riga).toHaveAttribute('title', /biglietto nascerebbe non fidato \(ramo non pulito, <b>ramo del server non pulito<\/b>\)/);
  // Nessun motivo passa da solo (#2036.1): la scheda dice il gesto che sblocca, non promette una ripartenza.
  const spiega = (await riga.getAttribute('title')) || '';
  expect(spiega).not.toMatch(/riparte da solo/i);
  // #2565: il motivo del buco e quello per cui la sanatoria della coda non lo toglie, scritti dal server, si leggono qui.
  expect(spiega).toContain('Perché: ramo dell’app: il commit 1234abcd non l’ha dichiarato nessun biglietto pulito; la sanatoria della coda non lo toglie: <i>il commit 1234abcd è nato quando nessuna sessione pulita registrata sul ramo era viva</i>.');
  expect(spiega).toContain('Il ramo non risulta pulito e la sanatoria non lo copre: se l’hai letto, «Dichiara fidato com’è»');
  expect(spiega).toContain('Il ramo del server non risulta pulito e la sanatoria non lo copre');
  expect(spiega).not.toContain('fiducia:sana');
  await expect(page.locator('.mg-item[data-id="srv-6"] i')).toHaveCount(0);
  const rigaSporca = page.locator('.mg-item[data-id="srv-8"] .mg-attesa-server');
  await expect(rigaSporca).toHaveText('Fermo: resta locale');
  await expect(rigaSporca).toHaveAttribute('title', /non torna pulito da solo: se l’hai letto, «Dichiara fidato com’è»/);
  await expect(rigaSporca).not.toHaveAttribute('title', /riparte da solo|sanatoria/i);
  await expect(page.locator('.mg-item[data-id="srv-6"] b')).toHaveCount(0);
  await expect(page.locator('.mg-item[data-id="srv-7"]')).toHaveCount(0);
  await page.locator('.mg-item[data-id="srv-6"]').screenshot({ path: 'tests/.shots/manage-resta-locale-2036.png' });
  // L'indice cambia senza che cambi una scheda (il giro del server l'ha sanato): al giro dopo della pagina il fermo sparisce.
  await page.evaluate(() => {
    window.__locali = Object.fromEntries(Object.entries(window.__locali).filter(([k]) => k !== 'srv-6'));
    return window.__mgTest.caricaLocali();
  });
  await expect(page.locator('.mg-item[data-id="srv-6"]')).toHaveCount(0);
  await expect(rigaSporca).toHaveText('Fermo: resta locale');
  // Sanati, tornano all'iter nella Fila.
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  for (const id of ['srv-6', 'srv-7']) {
    await expect(page.locator(`.mg-item[data-id="${id}"]`)).toBeVisible();
    await expect(page.locator(`.mg-item[data-id="${id}"] .mg-attesa-server`)).toHaveCount(0);
  }
});

test('#2826: senza l’indice dei locali (server di prima) vale il segno sulla scheda; una lettura fallita non toglie il fermo', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubAutomazioni(page, { lavoriServer: true });
  await page.evaluate(() => window.__mgTest.loadAutoMode());
  await stubLocali(page, null);
  const vecchio = fb({ _id: 'srv-10', seq: 1907, status: 'revision_security', branch: 'worker/srv-10-20261101T090000Z',
    restaLocale: { motivi: ['ramo non pulito'], ruolo: 'secaudit', atMs: Date.parse('2026-11-01T12:00:00Z') } });
  const nuovo = fb({ _id: 'srv-11', seq: 1908, status: 'revision_security', branch: 'worker/srv-11-20261101T090000Z' });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [vecchio, nuovo]);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await expect(page.locator('.mg-item[data-id="srv-10"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
  // Il server nuovo scrive l'indice: vale lui, e il segno rimasto sulla scheda non conta più.
  await page.evaluate(() => { window.__locali = { 'srv-11': { motivi: ['ramo non pulito'], ruolo: 'secaudit', atMs: 1 } }; return window.__mgTest.caricaLocali(); });
  await expect(page.locator('.mg-item[data-id="srv-11"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
  await expect(page.locator('.mg-item[data-id="srv-10"]')).toHaveCount(0);
  // Una lettura che fallisce non fa sparire un fermo per un guasto di rete.
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => (msg && msg.type === 'routine_locali_get' ? { ok: false, error: 'rete giù' } : orig(msg));
    return window.__mgTest.caricaLocali();
  });
  await expect(page.locator('.mg-item[data-id="srv-11"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
});

test('#2036.1: coi lavori server spenti il segno di fermo rimasto non copre la sessione locale', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubAutomazioni(page, { lavoriServer: true });
  await page.evaluate(() => window.__mgTest.loadAutoMode());
  const fermo = fb({ _id: 'srv-9', seq: 1906, status: 'revision_security', branch: 'worker/srv-9-20261101T090000Z' });
  await stubLocali(page, { 'srv-9': { motivi: ['ramo non pulito'], ruolo: 'secaudit', atMs: Date.parse('2026-11-01T12:00:00Z') } });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [fermo]);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  const scheda = page.locator('.mg-item[data-id="srv-9"]');
  await expect(scheda.locator('.mg-attesa-server')).toHaveText('Fermo: resta locale');
  // L'owner spegne i lavori server: il lavoro torna in mano locale, non lo aspetta più, e la scheda lo dice subito.
  await page.evaluate(() => { window.__auto.lavoriServer = false; return window.__mgTest.loadAutoMode(); });
  await expect(scheda).toHaveCount(0);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(scheda.locator('.mg-attesa-server')).toHaveCount(0);
  await expect(scheda).toContainText('In verifica in una sessione locale');
});

test('#4058: la scheda dice che la fusione è in arrivo; un segno di attesa che non esiste più non si mostra', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await stubAutomazioni(page);
  const fusione = fb({ _id: 'srv-3', seq: 1202, status: 'revision_security', attesa: 'fusione', branch: 'worker/srv-3-20261014T090000Z' });
  const suite = fb({ _id: 'srv-4', seq: 1203, status: 'revision_security', attesa: 'suite_server', branch: 'worker/srv-4-20261014T090000Z' });
  const rimessa = fb({ _id: 'srv-5', seq: 1204, status: 'revision_capability', attesa: 'fusione', branch: 'worker/srv-5-20261014T090000Z' });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [fusione, suite, rimessa]);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  const s = page.locator('.mg-item[data-id="srv-3"] .mg-attesa-server');
  await expect(s).toHaveText('Fusione in arrivo');
  await expect(s).toHaveAttribute('title', /lo porta su main al prossimo giro, entro cinque minuti/);
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.screenshot({ path: `tests/.shots/4058-fusione-${tema}.png` });
  }
  await expect(page.locator('.mg-item[data-id="srv-4"]')).toBeVisible();
  await expect(page.locator('.mg-item[data-id="srv-4"] .mg-attesa-server')).toHaveCount(0);
  await expect(page.locator('.mg-item[data-id="srv-5"]')).toBeVisible();
  await expect(page.locator('.mg-item[data-id="srv-5"] .mg-attesa-server')).toHaveCount(0);
});

const PUNTA_APP = 'a'.repeat(40);
const PUNTA_SRV = 'b'.repeat(40);

async function stubDichiara(page, { rifiutaLaPrima = false, niente = false } = {}) {
  await page.evaluate((cfg) => {
    window.__dichiara = [];
    let rifiuti = cfg.rifiutaLaPrima ? 1 : 0;
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (!msg || msg.type !== 'fiducia_dichiara') return orig(msg);
      window.__dichiara.push(Object.fromEntries(Object.entries(msg).filter(([k]) => k !== 'type')));
      if (cfg.niente) return { ok: true, niente: true };
      if (msg.prova) {
        const scritti = [{ at: Date.parse('2026-11-06T13:32:00Z'), ruolo: 'fixer' }, { at: Date.parse('2026-11-07T08:10:00Z'), ruolo: 'manutentore' }];
        return { ok: true, stato: 2, scritti, visto: { stato: 2, app: cfg.app, server: cfg.srv }, rami: [
          { repo: 'app', punta: cfg.app, motivo: 'una voce di biglietti non fidati' },
          { repo: 'server', punta: cfg.srv, motivo: '<b>la punta</b> non è l’ultima registrata' },
        ] };
      }
      if (rifiuti-- > 0) return { ok: false, error: 'il lavoro è cambiato da quando l’hai guardato: riguardalo prima di dichiararlo fidato' };
      return { ok: true, rami: [], stato: 2 };
    };
  }, { rifiutaLaPrima, niente, app: PUNTA_APP, srv: PUNTA_SRV });
}

async function apriFermo(page, opzioni) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  // Coi lavori server spenti il segno rimasto non è un fermo (#2036.1): qui sono accesi.
  await stubAutomazioni(page, { lavoriServer: true });
  await page.evaluate(() => window.__mgTest.loadAutoMode());
  await stubDichiara(page, opzioni);
  const fermo = fb({ _id: 'srv-8', seq: 1160, status: 'todo', branch: 'worker/srv-8-20261029T090000Z' });
  await stubLocali(page, { 'srv-8': { motivi: ['ramo non pulito', 'contenuto scritto da un biglietto sporco'], ruolo: 'new-work', atMs: Date.parse('2026-11-07T10:00:00Z') } });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, [fermo]);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await expect(page.locator('.mg-item[data-id="srv-8"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
  await page.evaluate(() => window.__mgTest.openDetail('srv-8'));
}

test('#2258: l’owner dichiara fidato com’è un lavoro fermo «resta locale»: vede cosa, conferma, e il fermo sparisce', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page, { rifiutaLaPrima: true });
  const stato = page.locator('#mgWorkState');
  // In coda (todo) non c'è iter: il fermo si dice lo stesso, nell'elenco e nel dettaglio.
  await expect(page.locator('.mg-item[data-id="srv-8"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
  await expect(stato.locator('.mg-attesa-server')).toHaveText('Fermo: resta locale');
  const btn = page.locator('#mgDichiaraBtn');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute('title', /riparte al giro dopo/);
  await btn.click();
  const cosa = stato.locator('.mg-dichiara-cosa li');
  await expect(cosa).toHaveText([
    'Ramo dell’app, all’ultimo commit aaaaaaa: una voce di biglietti non fidati',
    'Ramo del server, all’ultimo commit bbbbbbb: <b>la punta</b> non è l’ultima registrata',
    // Quando e da chi: l'owner trova le note da leggere senza rileggerle tutte.
    /^2 scritti di biglietti non fidati fra note e critiche: Correzione 0\d\/11\/2026 \d\d:32; Manutenzione 0\d\/11\/2026 \d\d:10$/,
  ]);
  await expect(stato.locator('.mg-dichiara b')).toHaveCount(0);
  // Si dichiara dopo aver letto: ogni ramo apre le sue modifiche rispetto a main, nel suo repo.
  await expect(cosa.nth(0).locator('a')).toHaveAttribute('href', 'https://github.com/sathyaram1/Filo/compare/main...worker/srv-8-20261029T090000Z');
  await expect(cosa.nth(1).locator('a')).toHaveAttribute('href', 'https://github.com/sathyaram1/filo-security/compare/main...worker/srv-8-20261029T090000Z');
  await expect(cosa.nth(0).locator('a')).toHaveAttribute('target', '_blank');
  await expect(cosa.nth(2).locator('a')).toHaveCount(0);
  await page.locator('#mgWorkState').screenshot({ path: 'tests/.shots/manage-dichiara-fidato-2258.png' });
  // Il primo sì trova il lavoro cambiato: lo dice, e la conferma resta lì per riprovare.
  await page.locator('#mgDichiaraSi').click();
  await expect(page.locator('#mgManageMsg')).toHaveText(/Non dichiarato fidato: il lavoro è cambiato/);
  await expect(page.locator('#mgDichiaraSi')).toBeEnabled();
  await page.locator('#mgDichiaraSi').click();
  await expect(page.locator('#mgManageMsg')).toHaveText('Ramo e note del lavoro di #1160 sono fidati: riparte al prossimo giro, se non lo ferma altro.');
  await expect(stato.locator('.mg-attesa-server')).toHaveCount(0);
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);
  await expect(page.locator('.mg-item[data-id="srv-8"] .mg-attesa-server')).toHaveCount(0);
  const visto = { stato: 2, app: PUNTA_APP, server: PUNTA_SRV };
  expect(await page.evaluate(() => window.__dichiara)).toEqual([
    { feedbackId: 'srv-8', prova: true }, { feedbackId: 'srv-8', visto }, { feedbackId: 'srv-8', visto },
  ]);
});

test('#2258: annullare torna al tasto senza scrivere; se ramo e note sono già puliti lo dice, col motivo che resta', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page);
  await page.locator('#mgDichiaraBtn').click();
  await page.locator('#mgDichiaraNo').click();
  await expect(page.locator('#mgDichiaraBtn')).toBeVisible();
  await expect(page.locator('.mg-dichiara-cosa')).toHaveCount(0);
  expect(await page.evaluate(() => window.__dichiara)).toEqual([{ feedbackId: 'srv-8', prova: true }]);

  const altra = await openTab(MANAGE);
  await apriFermo(altra, { niente: true });
  await altra.locator('#mgDichiaraBtn').click();
  await expect(altra.locator('#mgManageMsg')).toHaveText('Ramo e note sono già puliti: lo tiene fermo altro (ramo non pulito, contenuto scritto da un biglietto sporco).');
  await expect(altra.locator('#mgWorkState .mg-attesa-server')).toHaveText('Fermo: resta locale');
});

test('#2267.2: un pacchetto fermo per le sue unite dice quale e perché, e ognuna si sblocca aprendola', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page);
  const unita = (seq, over) => fb({ _id: `u${seq}`, seq, name: `Originale ${seq}`, status: 'archived', statusPublic: 'closed', localOnly: undefined, unitoIn: 'pac', ...over });
  const pacchetto = fb({ _id: 'pac', seq: 532, status: 'todo', unisce: [12, 13, 14].map((n) => ({ id: `u${n}`, num: `#${n}` })) });
  await stubLocali(page, { pac: { motivi: ['unita #12: testo di un feedback non fidato', 'unita #13: contenuto scritto da un biglietto sporco'], ruolo: 'new-work', atMs: 1 } });
  await page.evaluate((l) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (!msg || msg.type !== 'fiducia_segna') return orig(msg);
      window.__segnata = msg.feedbackId;
      return { ok: true, fiducia: 'fidato' };
    };
    window.__mgTest.setData(l);
  }, [pacchetto, unita(12, { fiducia: 'non_fidato' }), unita(13), unita(14)]);
  const fermo = page.locator('.mg-item[data-id="pac"] .mg-attesa-server');
  await expect(fermo).toHaveAttribute('title', /#12, unita a questo pacchetto, non è fidata.*La conversazione di #13.*«Dichiara fidato com’è»/);
  // Sul pacchetto, già fidato e pulito, nessun gesto servirebbe.
  await page.evaluate(() => window.__mgTest.openDetail('pac'));
  await expect(page.locator('#mgWorkState .mg-attesa-server')).toHaveText('Fermo: resta locale');
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);

  await page.locator('#mgAssorbiteLista .mg-attesa[data-id="u12"] button').click();
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);
  await page.locator('#mgFiduciaBtn').click();
  await expect(page.locator('#mgFiduciaBtn')).toHaveText('🤝 Fidato');
  expect(await page.evaluate(() => window.__segnata)).toBe('u12');

  await page.evaluate(() => window.__mgTest.openDetail('u13'));
  await page.locator('#mgWorkState #mgDichiaraBtn').click();
  await page.screenshot({ path: 'tests/.shots/manage-unita-ferma-2267.png' });
  await page.locator('#mgDichiaraSi').click();
  await expect(page.locator('#mgManageMsg')).toHaveText(/del lavoro di #13 sono fidati/);
  expect((await page.evaluate(() => window.__dichiara)).map((d) => d.feedbackId)).toEqual(['u13', 'u13']);

  await page.evaluate(() => window.__mgTest.openDetail('u14'));
  await expect(page.locator('#mgWorkState')).toBeHidden();
});

test('#3203: in Aspettano un clic sulla riga apre cosa diventa fidato, e confermato il lavoro esce dai fermi', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page);
  const riga = page.locator('.mg-item[data-id="srv-8"]');
  // Da quando il server l'ha visto così, e cosa aspetta: sotto il puntatore, come gli altri fermi.
  const eta = riga.locator('.mg-posto--eta');
  await expect(eta).toHaveText(/^da \d+ giorni$/);
  await expect(eta).toHaveAttribute('title', /Aspetta che tu lo dichiari fidato[\s\S]*Fermo dal 7 novembre/);
  const t0 = Date.now();
  await riga.locator('.mg-item-title').click();
  const cosa = page.locator('#mgWorkState .mg-dichiara-cosa li');
  await expect(cosa).toHaveCount(3);
  console.log(`[#3203] dal clic sulla riga al riepilogo: ${Date.now() - t0} ms`);
  expect(await page.evaluate(() => window.__dichiara)).toEqual([{ feedbackId: 'srv-8', prova: true }]);
  await page.screenshot({ path: 'tests/.shots/manage-aspettano-locale-3203.png' });
  // Aperta per leggere: Spazio per scorrere o Invio non dichiarano niente, solo un gesto sulla conferma.
  for (const tasto of ['Space', 'Enter']) await page.keyboard.press(tasto);
  await expect(cosa).toHaveCount(3);
  expect((await page.evaluate(() => window.__dichiara)).filter((d) => !d.prova)).toEqual([]);
  await page.locator('#mgDichiaraSi').click();
  await expect(page.locator('#mgManageMsg')).toHaveText(/sono fidati: riparte al prossimo giro/);
  await expect(riga).toHaveCount(0);
});

test('#2258: senza essere l’owner il tasto non c’è', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page);
  await page.evaluate(() => { window.__mgTest.setAdmin(false); window.__mgTest.openDetail('srv-8'); });
  await expect(page.locator('#mgWorkState .mg-attesa-server')).toHaveText('Fermo: resta locale');
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);
});

test('#2258: coi lavori server spenti il segno rimasto non è un fermo, e il tasto non c’è: la stessa regola della riga', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apriFermo(page);
  await expect(page.locator('#mgDichiaraBtn')).toBeVisible();
  await page.evaluate(() => { window.__auto.lavoriServer = false; return window.__mgTest.loadAutoMode(); });
  await page.evaluate(() => window.__mgTest.openDetail('srv-8'));
  await expect(page.locator('.mg-item[data-id="srv-8"] .mg-attesa-server')).toHaveCount(0);
  await expect(page.locator('#mgWorkState .mg-attesa-server')).toHaveCount(0);
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);
});
