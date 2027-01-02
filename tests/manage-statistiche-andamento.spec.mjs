// GIORNO PER GIORNO nelle Statistiche feedback di Gestione (#3115).
//
// COSA DEVE ESSERE VERO
//   1. con dati di prova le serie (aperti dentro e fuori dalla fila, priorità, arrivi per origine, fusioni, fermi sull'owner) hanno
//      le altezze attese, e l'hover di un pezzo di barra dice giorno, voce, numero e percentuale;
//   2. un giorno senza fotografia non ha barra, uno con la fotografia a zero ha la tacca;
//   3. «percentuali» porta ogni barra a 100, ripremuto torna ai numeri, e la scelta resta alla riapertura;
//   4. una lettura fallita lo dice e «Riprova» rilegge;
//   5. si legge su chiaro e su scuro (schermate in tests/.shots/), e il disegno si misura;
//   6. un giorno degli arrivi si apre sulle segnalazioni che conta (#3115.3), al posto del vecchio grafico degli arrivi.
//
// COME
//   La lista dei feedback si inietta con `__mgTest.setFsData`, come nelle altre prove della scheda; le fotografie del
//   server arrivano dal canale col main, sostituito per il solo messaggio delle fotografie.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const URL = 'filo://manage/manage.html';

// Giorni fa → fotografia. Il giorno 3 manca: lì non deve esserci una barra.
const FOTO = {
  4: { aperti: { p3: 1, p2: 1, p1: 1, p0: 1 }, fermi: { domande: 1, sicurezza: 0, fusioni: 1 }, med: 5, max: 8 },
  2: { aperti: { p3: 4, p2: 2, p1: 1, p0: 1 }, fermi: { domande: 2, sicurezza: 1, fusioni: 1 }, med: 10, max: 30 },
  1: { aperti: { p3: 0, p2: 2, p1: 0, p0: 0 }, fermi: { domande: 0, sicurezza: 0, fusioni: 0 }, med: null, max: null },
  0: { aperti: { p3: 1, p2: 1, p1: 1, p0: 1 }, fermi: { domande: 1, sicurezza: 0, fusioni: 0 }, med: 3, max: 3, fila: 2 },
};

async function prepara(page, { risposta = 'ok' } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.__mgAndamento);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ FOTO, risposta }) => {
    const A = window.SN_FEEDBACK_ANDAMENTO;
    const giorno = (n) => A.giornoDi(Date.now() - n * 864e5);
    window.__chiesteFoto = [];
    window.__rispostaFoto = risposta;
    const vero = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (!m || m.type !== 'statistiche_giorni_get') return vero(m);
      window.__chiesteFoto.push({ dal: m.dal, al: m.al });
      if (window.__rispostaFoto !== 'ok') return { ok: false, code: 'not_admin', error: 'not_admin' };
      const giorni = Object.entries(FOTO).map(([n, f]) => {
        const fermi = { domande: { n: f.fermi.domande }, sicurezza: { n: f.fermi.sicurezza }, fusioni: { n: f.fermi.fusioni } };
        const tot = f.fermi.domande + f.fermi.sicurezza + f.fermi.fusioni;
        fermi.tutti = { n: tot, medianaOre: f.med, massimaOre: f.max };
        return {
          giorno: giorno(Number(n)), presoIl: Date.now(),
          aperti: { perPriorita: f.aperti, illeggibili: 0 },
          fila: f.fila ? { accesa: true, inFila: f.fila } : { accesa: false, inFila: null },
          fermi,
        };
      });
      return { ok: true, giorni, letti: giorni.length };
    };
  }, { FOTO, risposta });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await apriScheda(page, 'fbstats');
}

// I feedback di prova: arrivi di ieri e di oggi, tre fusioni su due giorni (due chiusure della stessa fusione).
function feedbacks() {
  const mezzogiorno = (n) => { const d = new Date(Date.now() - n * 864e5); d.setHours(12, 0, 0, 0); return d; };
  const fb = (seq, n, extra) => Object.assign({ _id: `a${seq}`, seq, subSeq: 0, createdAt: mezzogiorno(n).toISOString(), status: 'todo', name: 't', text: 'x' }, extra);
  return [
    fb(1, 1, { mittenteClasse: 'utente', priority: 3 }),
    fb(2, 1, { mittenteClasse: 'utente', priority: 2 }),
    fb(3, 1, { mittenteClasse: 'owner', priority: 0 }),
    fb(4, 1, { mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
    fb(5, 0, { mittenteClasse: 'routine', mittenteRuolo: 'prober', priority: 1 }),
    fb(6, 40, { mittenteClasse: 'utente', priority: 3, statusPublic: 'closed', fusoIl: mezzogiorno(2).getTime(), fusioneSha: 'aaa' }),
    fb(7, 40, { mittenteClasse: 'utente', priority: 3, statusPublic: 'closed', fusoIl: mezzogiorno(2).getTime() + 1000, fusioneSha: 'aaa' }),
    fb(8, 40, { mittenteClasse: 'utente', fusoIl: mezzogiorno(0).getTime(), fusioneSha: 'bbb' }),
    fb(9, 40, { mittenteClasse: 'utente', fusoIl: mezzogiorno(0).getTime() + 1000, fusioneSha: 'ccc' }),
  ];
}

async function mostra(page) {
  const t0 = await page.evaluate(() => performance.now());
  await page.evaluate((d) => window.__mgTest.setFsData({ feedbacks: d }), feedbacks());
  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-and="fermi"] .mg-and-pila').first()).toBeVisible();
  return (await page.evaluate(() => performance.now())) - t0;
}

const col = (page, grafico, n) => page.evaluate(({ grafico, n }) => {
  const g = window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - n * 864e5);
  const c = document.querySelector(`[data-and="${grafico}"] .mg-and-col[data-giorno="${g}"]`);
  if (!c) return null;
  // L'area delle barre senza la linea di base, che è bordo e non scala.
  const barre = c.parentElement.clientHeight;
  const pila = c.querySelector('.mg-and-pila');
  return {
    vuota: c.dataset.vuota === '1', totale: c.dataset.totale == null ? null : Number(c.dataset.totale),
    zero: !!c.querySelector('.mg-and-zero'),
    altezza: pila ? Math.round((pila.getBoundingClientRect().height / barre) * 100) : 0,
    segmenti: [...c.querySelectorAll('.mg-and-seg')].map((s) => ({ voce: s.dataset.voce, n: Number(s.dataset.n), title: s.getAttribute('title') })),
  };
}, { grafico, n });

test('#3115 — le quattro serie hanno le altezze attese, e un giorno senza fotografia non ha barra', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  const ms = await mostra(page);

  // Aperti: la colonna più alta (8) è il giorno 2; il 3 non ha fotografia; prima del 4 niente barre, non zeri.
  expect((await col(page, 'aperti', 2)).altezza).toBe(100);
  expect((await col(page, 'aperti', 4)).altezza).toBe(50);
  expect((await col(page, 'aperti', 1)).altezza).toBe(25);
  expect((await col(page, 'aperti', 0)).altezza).toBe(50);
  for (const n of [3, 5, 20]) {
    const c = await col(page, 'aperti', n);
    expect(c.vuota, `giorno ${n}`).toBe(true);
    expect(c.segmenti.length).toBe(0);
  }
  // Divisa solo a fila accesa (#3115.1): oggi 2 dentro e 2 fuori; a fila spenta la barra è una sola.
  const due = await col(page, 'aperti', 2);
  expect(due.segmenti.map((s) => [s.voce, s.n])).toEqual([['interi', 8]]);
  expect(due.segmenti[0].title).toMatch(/^\d+\/\d+\/\d{4}\nAperti: 8\nLa fila era spenta$/);
  const diviso = await col(page, 'aperti', 0);
  expect(diviso.segmenti.map((s) => [s.voce, s.n])).toEqual([['fuori', 2], ['fila', 2]]);
  expect(diviso.segmenti[0].title).toContain('Nella fila: 2\nFuori dalla fila: 2');
  await expect(page.locator('[data-and="aperti"] .mg-and-legenda')).toContainText('Nella fila');

  // Priorità (#1415), aperte a fine giornata: ieri una 3, una 2, uno 0 scelto e tre senza. Le quote sommano a 100.
  const perPrio = await col(page, 'priorita', 1);
  expect(perPrio.segmenti.map((s) => [s.voce, s.n])).toEqual([['p3', 1], ['p2', 1], ['p0', 1], ['senza', 3]]);
  const quote = perPrio.segmenti.map((s) => Number(/\(([\d,]+)%\)/.exec(s.title)[1].replace(',', '.')));
  expect(Math.round(quote.reduce((a, b) => a + b, 0) * 10) / 10).toBe(100);
  expect(perPrio.segmenti[3].title).toContain('Senza priorità: 3 (50%), il giorno prima 2\nAperti a fine giornata: 6');
  // Le due chiuse il giorno 2 contano fino al giorno prima.
  expect([(await col(page, 'priorita', 3)).totale, (await col(page, 'priorita', 2)).totale]).toEqual([4, 2]);

  // Arrivi: ieri 4 (due utenti, l'owner, il manutentore), oggi uno dell'esploratore; gli altri giorni a zero hanno la tacca.
  const ieri = await col(page, 'arrivi', 1);
  expect([ieri.totale, ieri.altezza]).toEqual([4, 100]);
  expect(ieri.segmenti.map((s) => [s.voce, s.n])).toEqual([['utenti', 2], ['tu', 1], ['routine', 1]]);
  expect(ieri.segmenti[0].title).toContain('Utenti: 2 (50%)');
  const oggi = await col(page, 'arrivi', 0);
  expect([oggi.totale, oggi.altezza, oggi.segmenti[0].voce]).toEqual([1, 25, 'routine']);
  const vuoto = await col(page, 'arrivi', 10);
  expect([vuoto.vuota, vuoto.totale, vuoto.zero]).toEqual([false, 0, true]);

  // Fusioni: una il giorno 2 (due chiusure della stessa fusione), due oggi, zero ieri, nessun dato prima della prima.
  expect([(await col(page, 'fusioni', 2)).totale, (await col(page, 'fusioni', 2)).altezza]).toEqual([1, 50]);
  expect([(await col(page, 'fusioni', 0)).totale, (await col(page, 'fusioni', 0)).altezza]).toEqual([2, 100]);
  expect((await col(page, 'fusioni', 1)).zero).toBe(true);
  expect((await col(page, 'fusioni', 3)).vuota).toBe(true);

  // Fermi: 2, 4, 0, 1; l'età mediana è una linea, e l'hover la dice.
  expect((await col(page, 'fermi', 4)).altezza).toBe(50);
  expect((await col(page, 'fermi', 2)).altezza).toBe(100);
  expect((await col(page, 'fermi', 1)).zero).toBe(true);
  expect((await col(page, 'fermi', 0)).altezza).toBe(25);
  expect((await col(page, 'fermi', 3)).vuota).toBe(true);
  const fermi2 = await col(page, 'fermi', 2);
  expect(fermi2.segmenti.map((s) => [s.voce, s.n])).toEqual([['domande', 2], ['sicurezza', 1], ['fusioni', 1]]);
  expect(fermi2.segmenti[0].title).toContain('Fermi: 4 · età mediana 10 h, massima 30 h');
  // Tre giorni con un'età (4, 2, oggi) separati da giorni senza: tre tratti, non una linea che inventa i buchi.
  await expect(page.locator('[data-and="fermi"] .mg-and-eta polyline')).toHaveCount(3);
  await expect(page.locator('[data-and="fermi"] .mg-and-legenda')).toContainText('età mediana (punta 10 h)');

  // Una lettura sola, per la finestra intera; il disegno misurato.
  const chieste = await page.evaluate(() => window.__chiesteFoto);
  expect(chieste.length).toBe(1);
  const misura = await page.evaluate(() => window.__mgAndamento.misura());
  test.info().annotations.push({ type: 'tempo', description: `scheda pronta in ${Math.round(ms)} ms, disegno ${misura.disegnoMs} ms, lettura ${misura.letturaMs} ms, ${misura.letti} documenti` });
  console.log(`[3115] scheda pronta in ${Math.round(ms)} ms; disegno ${misura.disegnoMs} ms; lettura ${misura.letturaMs} ms; documenti letti ${misura.letti}`);
  expect(misura.disegnoMs).toBeLessThan(200);
  expect(misura.letti).toBe(4);
});

test('#3115 — «percentuali» porta ogni barra a 100, ripremuto torna ai numeri, e la scelta si ricorda', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.evaluate(() => { try { localStorage.removeItem('filo_manage_andamento_pct'); } catch (_) {} });
  await prepara(page);
  await mostra(page);
  // Le priorità partono dalle quote: è ciò che quel grafico mostra.
  await expect(page.locator('[data-and-pct="quote"]')).toHaveAttribute('aria-pressed', 'true');
  for (const n of [4, 2, 1, 0]) expect((await col(page, 'priorita', n)).altezza, `giorno ${n}`).toBe(100);
  await expect(page.locator('[data-and="priorita"] .mg-and-asse')).toContainText('100%');
  // Gli arrivi restano in numeri: la scelta è di ogni grafico.
  expect((await col(page, 'arrivi', 0)).altezza).toBe(25);
  await page.locator('[data-and-pct="arrivi"]').click();
  expect((await col(page, 'arrivi', 0)).altezza).toBe(100);
  await page.locator('[data-and-pct="quote"]').click();

  await page.reload();
  await prepara(page);
  await mostra(page);
  await expect(page.locator('[data-and-pct="arrivi"]')).toHaveAttribute('aria-pressed', 'true');
  expect((await col(page, 'arrivi', 0)).altezza).toBe(100);
  await expect(page.locator('[data-and-pct="quote"]')).toHaveAttribute('aria-pressed', 'false');
  expect((await col(page, 'priorita', 2)).altezza).toBe(29);
  await page.locator('[data-and-pct="quote"]').click();
  await page.locator('[data-and-pct="arrivi"]').click();
});

// #1415: il numero letto passando su una fascia è quello dell'elenco che si apre, in tutte e due le letture.
test('#1415 — una fascia di priorità si apre sulle segnalazioni che conta, arrivate e aperte', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.evaluate(() => { try { localStorage.removeItem('filo_manage_andamento_lettura'); } catch (_) {} });
  await prepara(page);
  await mostra(page);
  const ieri = await page.evaluate(() => window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - 864e5));
  const fascia = (k) => page.locator(`[data-and="priorita"] .mg-and-col[data-giorno="${ieri}"] .mg-and-seg[data-voce="${k}"]`);
  const righe = page.locator('#mgFsDrillList .mg-fs-drill-row');
  for (const [lettura, senza, titolo] of [['aperti', 3, /^Senza priorità, aperte a fine giornata il /], ['arrivati', 1, /^Senza priorità, arrivate il /]]) {
    await page.locator(`[data-and-lettura="${lettura}"]`).click();
    await expect(page.locator('#mgFsDrill')).toBeHidden();
    await expect(fascia('senza')).toHaveAttribute('data-n', String(senza));
    await fascia('senza').click();
    await expect(righe).toHaveCount(senza);
    await expect(page.locator('#mgFsDrillTitle')).toHaveText(titolo);
  }
  await page.locator('[data-and-lettura="aperti"]').click();
});

test('#3115 — una lettura fallita lo dice in parole sue, e «Riprova» rilegge', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, { risposta: 'negata' });
  await page.evaluate((d) => window.__mgTest.setFsData({ feedbacks: d }), feedbacks());
  const hint = page.locator('#mgAndHint');
  await expect(hint).toContainText('serve l\'accesso con l\'account dell\'owner');
  expect((await col(page, 'aperti', 0)).vuota).toBe(true);
  expect((await col(page, 'arrivi', 1)).totale).toBe(4);
  await page.evaluate(() => { window.__rispostaFoto = 'ok'; });
  await hint.locator('[data-and-riprova]').click();
  await expect(page.locator('[data-and="aperti"] .mg-and-pila').first()).toBeVisible();
  await expect(hint).toBeHidden();
});

// #3115.3: il vecchio grafico «Quando sono arrivati» se n'è andato, e il suo clic è passato agli arrivi giorno per giorno.
test('#3115 — un giorno degli arrivi si apre sulle segnalazioni che conta: col clic, da tastiera e col tasto destro', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await mostra(page);
  await expect(page.locator('#mgFsTrend')).toHaveCount(0);
  await expect(page.locator('#mgFsBody h3', { hasText: 'Quando sono arrivati' })).toHaveCount(0);

  const giorno = (n) => page.evaluate((n) => window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - n * 864e5), n);
  const ieri = await giorno(1);
  const oggi = await giorno(0);
  const colonna = (g) => page.locator(`[data-and="arrivi"] .mg-and-col[data-giorno="${g}"]`);
  const titolo = page.locator('#mgFsDrillTitle');
  const righe = page.locator('#mgFsDrillList .mg-fs-drill-row');

  // Il pezzo di barra apre la sua origine: ieri due utenti.
  const t0 = await page.evaluate(() => performance.now());
  await colonna(ieri).locator('.mg-and-seg[data-voce="utenti"]').click();
  await expect(righe).toHaveCount(2);
  console.log(`[3115.3] elenco aperto in ${Math.round((await page.evaluate(() => performance.now())) - t0)} ms dal clic`);
  await expect(titolo).toContainText('· Utenti');
  await expect(page.locator('#mgFsDrillList')).toContainText('#1');
  await expect(page.locator('#mgFsDrillList')).toContainText('#2');

  // Sopra la barra, nella colonna, si apre il giorno intero: oggi uno dell'esploratore.
  const box = await colonna(oggi).boundingBox();
  await colonna(oggi).click({ position: { x: Math.max(0, box.width / 2 - 0.5), y: 3 } });
  await expect(righe).toHaveCount(1);
  await expect(titolo).toHaveText(/^Arrivate il \d{1,2}\/\d{1,2}\/\d{4} · 1 segnalazione$/);
  await expect(page.locator('#mgFsDrillList')).toContainText('#5');

  // Il tasto destro sopra un'origine offre anche il giorno intero, e tutte e due le cose si aprono.
  await colonna(ieri).locator('.mg-and-seg[data-voce="tu"]').click({ button: 'right' });
  const voci = (await menuDi(page).vociScritte()).join('\n');
  expect(voci).toContain('Mostra la segnalazione contata');
  expect(voci).toContain('Mostra tutte le arrivate quel giorno (4)');
  expect(voci).toContain('Restringi la finestra a questo giorno');
  await menuDi(page).scegli('Mostra tutte le arrivate quel giorno');
  await expect(righe).toHaveCount(4);

  // Da tastiera: una fermata sola per il grafico, le frecce fra i giorni con arrivi, Invio apre, Esc chiude e il fuoco torna.
  await page.keyboard.press('Escape');
  await expect(page.locator('#mgFsDrill')).toBeHidden();
  await expect(page.locator('[data-and="arrivi"] [role="button"][tabindex="0"]')).toHaveCount(1);
  await colonna(oggi).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(colonna(ieri)).toBeFocused();
  await page.locator('[data-and="arrivi"]').screenshot({ path: 'tests/.shots/3115-3-arrivi-fuoco.png' });
  await page.keyboard.press('Enter');
  await expect(righe).toHaveCount(4);
  await page.locator('#mgFsDrill').screenshot({ path: 'tests/.shots/3115-3-elenco-del-giorno.png' });
  await page.keyboard.press('Escape');
  await expect(colonna(ieri)).toBeFocused();

  // Un giorno a zero non finge di aprirsi.
  const vuoto = await giorno(10);
  await colonna(vuoto).click();
  await expect(page.locator('#mgFsDrill')).toBeHidden();
  await expect(colonna(vuoto)).not.toHaveAttribute('role', 'button');
});

test('#3115 — il filtro per origine vale anche per l\'elenco che apre un giorno', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await mostra(page);
  await page.locator('[data-fs-creator="tu"]').click();
  const ieri = await page.evaluate(() => window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - 864e5));
  await expect(page.locator(`[data-and="arrivi"] .mg-and-col[data-giorno="${ieri}"]`)).toHaveAttribute('data-totale', '1');
  await page.locator(`[data-and="arrivi"] .mg-and-col[data-giorno="${ieri}"]`).click();
  await expect(page.locator('#mgFsDrillList .mg-fs-drill-row')).toHaveCount(1);
  await expect(page.locator('#mgFsDrillList')).toContainText('#3');
});

test('#3115 — i grafici giorno per giorno si leggono su scuro e su chiaro, in numeri e in percentuali', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.evaluate(() => { try { localStorage.removeItem('filo_manage_andamento_pct'); } catch (_) {} });
  await prepara(page);
  await mostra(page);
  const sezione = page.locator('#mgAndRoot');
  for (const tema of ['dark', 'light']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.waitForTimeout(150);
    // Ogni priorità ha un colore suo, pieno, in tutti e due i temi.
    const colori = await page.evaluate(() => ['p3', 'p2', 'p1', 'p0'].map((k) => getComputedStyle(document.querySelector(`[data-and="priorita"] .mg-and-seg[data-voce="${k}"]`)).backgroundColor));
    expect(new Set(colori).size, `tema ${tema}: ${colori.join(' ')}`).toBe(4);
    for (const c of colori) expect(c).not.toBe('rgba(0, 0, 0, 0)');
    // In ogni grafico ogni voce della legenda ha un colore diverso dalle altre.
    for (const g of ['aperti', 'priorita', 'arrivi', 'fermi']) {
      const sw = await page.locator(`[data-and="${g}"] .mg-and-legenda .mg-and-seg`).evaluateAll((els) => els.map((e) => getComputedStyle(e).background));
      expect(new Set(sw).size, `tema ${tema}, ${g}: ${sw.join(' ')}`).toBe(sw.length);
    }
    // Il pallino di una priorità in lista ha il colore della sua barra.
    const pallino = await page.evaluate(() => {
      const s = document.createElement('span');
      s.className = 'mg-priority';
      s.dataset.prio = '3';
      s.innerHTML = '<span class="mg-dot mg-dot--on"></span>';
      document.body.appendChild(s);
      const c = getComputedStyle(s.firstChild).backgroundColor;
      s.remove();
      return c;
    });
    expect(pallino).toBe(colori[0]);
    await sezione.scrollIntoViewIfNeeded();
    await sezione.screenshot({ path: `tests/.shots/3115-andamento-numeri-${tema}.png` });
    // La scheda intera, per contare cosa c'è prima e dopo un cambio (spec-su-main).
    await page.locator('#mgFsBody').screenshot({ path: `tests/.shots/3115-scheda-${tema}.png` });
    await page.locator('[data-and-pct="quote"]').click();
    await page.locator('[data-and-pct="arrivi"]').click();
    await sezione.screenshot({ path: `tests/.shots/3115-andamento-percentuali-${tema}.png` });
    await page.locator('[data-and-pct="quote"]').click();
    await page.locator('[data-and-pct="arrivi"]').click();
  }
});
