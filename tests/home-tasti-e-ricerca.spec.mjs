// #2372, #2781 — i tasti della griglia si compongono (si spostano, vanno nel «+» fisso e ne tornano, anche dopo il
// riavvio e a parole), e la ricerca nel filo è un tasto: prende la colonna, mostra al centro il risultato scelto, Esc la
// chiude e il fuoco torna nella chat. Le foto (chiara, scura, col «+» aperto, con la ricerca) vanno in tests/.shots/.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const inVista = (page) => page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"]').evaluateAll((ns) => ns.map((n) => n.dataset.id));
const tasto = (page, id) => page.locator(`#altro .dash-altro-app[data-tasto="1"][data-id="${id}"]`);
const fuori = (page, id) => page.locator(`#altroFuori .dash-altro-app[data-id="${id}"]`);

// La home intera, ricaricata: quella aperta all'avvio era ancora quella del primo incontro.
async function casa(app) {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

async function apriPiu(page) {
  const piu = page.locator('#altroPiu');
  if ((await piu.getAttribute('aria-expanded')) !== 'true') await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
}

test('trascino le Impostazioni nel «+», dopo il riavvio sono ancora lì e le riporto in colonna; il «+» non si sposta', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-tasti-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  let app = await lancia();
  try {
    let page = await casa(app);
    // Di serie (#2781) tutti i tasti sono nella griglia, profilo compreso, e il «+» è vuoto.
    expect(await inVista(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'impostazioni', 'profilo']);
    await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
    await page.screenshot({ path: join(SHOTS, '2372-tasti-chiara.png') });

    await tasto(page, 'impostazioni').dragTo(page.locator('#altroPiu'));
    await expect.poll(() => inVista(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'profilo']);
    await expect(page.locator('#altroPiu')).toHaveText(/1/);
    await apriPiu(page);
    await expect(fuori(page, 'impostazioni')).toBeVisible();
    await page.screenshot({ path: join(SHOTS, '2372-piu-aperto.png') });

    // Il «+» non si trascina: lasciato sopra la ricerca non cambia niente, e resta l'ultimo.
    expect(await page.locator('#altroPiu').getAttribute('draggable')).toBe('false');
    // A mano, con tutti e due in vista: `dragTo` a tasto premuto scorre la colonna fino alla ricerca, e a partire è il
    // tasto finito sotto il puntatore.
    await tasto(page, 'cerca').scrollIntoViewIfNeeded();
    await expect(page.locator('#altroPiu')).toBeInViewport({ ratio: 1 });
    await expect(tasto(page, 'cerca')).toBeInViewport({ ratio: 1 });
    const centro = async (l) => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    await page.mouse.move(...await centro(page.locator('#altroPiu')));
    await page.mouse.down();
    await page.mouse.move(...await centro(tasto(page, 'cerca')), { steps: 5 });
    await page.mouse.up();
    expect(await inVista(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'profilo']);
    await expect(page.locator('.dash-altro-griglia.vista > .dash-altro-cella').last().locator('#altroPiu')).toHaveCount(1);
    await page.locator('#altroPiu').click({ button: 'right' });
    expect(await menuDi(page).haVoce('Metti nel «+»')).toBe(false);
    await expect.poll(async () => { await page.keyboard.press('Escape'); return menuDi(page).pannelli.count(); }).toBe(0);
    await chiudiApp(app);

    app = await lancia();
    page = await home(app);
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    expect(await inVista(page)).toEqual(['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'profilo']);
    await apriPiu(page);
    // Dal «+» lo riporto sulla ricerca: prende il suo posto, e la ricerca va nel primo posto libero.
    await fuori(page, 'impostazioni').dragTo(tasto(page, 'cerca'));
    await expect.poll(() => inVista(page)).toEqual(['impostazioni', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'cerca', 'profilo']);
    await expect(fuori(page, 'impostazioni')).toHaveCount(0);
    await expect(page.locator('#altroPiu')).toHaveText(/^\s*$/);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('tasto destro su un tasto: sposta, metti nel «+», rimetti in vista; e a parole «togli le impostazioni dalla home»', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  await tasto(page, 'cronologia').click({ button: 'right' });
  // A icone (#2555): le stesse voci, ogni icona seguita dalle varianti del suo verbo.
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  expect(await menu.vociScritte()).toEqual(['Apri Memorie', 'Sposta prima', 'Sposta dopo', 'Metti nel «+»', 'Assegna una lettera']);
  await menu.scegli('Sposta prima');
  await expect.poll(() => inVista(page)).toEqual(['cerca', 'perDopo', 'cronologia', 'scaricamenti', 'bacheca', 'impostazioni', 'profilo']);
  await tasto(page, 'cronologia').click({ button: 'right' });
  await menu.scegli('Metti nel «+»');
  await expect.poll(() => inVista(page)).not.toContain('cronologia');
  await apriPiu(page);
  await fuori(page, 'cronologia').click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  expect(await menu.vociScritte()).toEqual(['Apri Memorie', 'Rimetti in vista', 'Assegna una lettera']);
  await menu.scegli('Rimetti in vista');
  await expect.poll(() => inVista(page)).toContain('cronologia');

  // A parole, con l'azione della chat: il tasto delle impostazioni va nel «+», le carte non si toccano.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"togli","carta":"impostazioni"}' }] },
    { text: 'Fatto: le impostazioni sono nel «+».' },
  ]);
  await page.locator('#input').fill('togli le impostazioni dalla home');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'nel «+»' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => inVista(page)).not.toContain('impostazioni');
  await expect(fuori(page, 'impostazioni')).toHaveCount(1);
  await expect(page.locator('#tieni .dash-carta[data-tipo="rapide"]')).toHaveCount(1);
});

// Un filo di prova: lo scambio sulle orche, e tanti scambi dopo, così il centro deve davvero scorrere per mostrarlo.
async function semina(app) {
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    const iso = (minFa) => new Date(ora - minFa * 60_000).toISOString();
    const ev = [];
    const chat = (id, testi, minFa) => {
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: id }, { ts: iso(minFa), dispositivo: qui }));
      testi.forEach(([role, text], i) => ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: id, msg: { role, text } }, { ts: iso(minFa - i * 0.1), dispositivo: qui, autore: role === 'user' ? 'utente' : 'filo' })));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: id }, { ts: iso(minFa - 0.5), dispositivo: qui }));
    };
    chat('orche', [['user', 'come cacciano le orche?'], ['filo', 'In branco, con le onde.']], 300);
    chat('balene', [['user', 'quanto pesano le balene?'], ['filo', 'Fino a 150 tonnellate.']], 280);
    for (let i = 0; i < 40; i++) chat(`x${i}`, [['user', `riempitivo numero ${i}`], ['filo', `risposta ${i}`]], 200 - i * 4);
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  });
}

test('la ricerca è un tasto: prende la colonna, le frecce mostrano il risultato al centro, Esc rimette il fuoco nella chat', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  const page = await casa(app);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'come cacciano le orche?' });

  await tasto(page, 'cerca').click();
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await expect(page.locator('#tieni')).toBeHidden();
  await expect(page.locator('#altro')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('cercaInput');

  await page.keyboard.type('orche');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'come cacciano le orche?' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(bolla).toBeInViewport();
  await expect(bolla).toHaveClass(/dash-trovato/);
  await page.screenshot({ path: join(SHOTS, '2372-ricerca-chiara.png') });

  // Il passaggio del mouse su un altro risultato porta lì il centro.
  await page.locator('#cercaInput').fill('balene');
  const balene = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'quanto pesano le balene?' });
  await expect(balene).toBeVisible();
  await balene.hover();
  await expect(page.locator('.dash-bubble-user', { hasText: 'quanto pesano le balene?' })).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await expect(page.locator('#tieni')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('input');

  // #2780 — la X accanto al campo la chiude come Esc; la lente porta solo il fuoco nel campo.
  await tasto(page, 'cerca').click();
  const x = page.locator('#cercaFilo .dash-pannello-x');
  await expect(x).toBeVisible();
  const rx = await x.boundingBox();
  const rc = await page.locator('#cercaFilo .dash-cerca-campo').boundingBox();
  expect(rx.x, 'la X sta a destra del campo, fuori dal suo bordo').toBeGreaterThanOrEqual(rc.x + rc.width - 1);
  await page.locator('#cercaFilo').screenshot({ path: join(SHOTS, '2780-ricerca-x.png') });
  await page.locator('#cercaFilo .dash-cerca-lente').click();
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('cercaInput');
  await x.click();
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('input');
});

// La X è il «+» aperto, ruotato (#2786.1): una riga sola per un'icona sola costava spazio su una finestra bassa.
test('#2780 — il pannello del «+» ha la sua X: la chiude col mouse e da tastiera, e il «+» la riapre', async ({ app }) => {
  const page = await casa(app);
  await apriPiu(page);
  const x = page.locator('#altroPiu');
  await expect(x).toBeVisible();
  // Col puntatore sopra il title lo tiene l'etichetta di Filo: si legge da fuori.
  await page.mouse.move(5, 5);
  await expect(x).toHaveAttribute('title', 'Chiudi');
  await expect(page.locator('#altroFuori .dash-altro-vuoto')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '2780-piu-x.png') });
  await x.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect(page.locator('#altroPiu')).toHaveAttribute('aria-expanded', 'false');

  await apriPiu(page);
  await page.locator('#altroPiu').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('altroPiu');
});

// Con un'attesa a ogni tasto, chi scrive senza fermarsi non vedeva niente fino in fondo.
test('i risultati arrivano mentre si scrive, senza aspettare che la mano si fermi, e alla fine sono quelli dell\'ultima parola', async ({ app }) => {
  await semina(app);
  const page = await casa(app);
  await tasto(page, 'cerca').click();
  await page.evaluate(() => {
    const campo = document.querySelector('#cercaInput');
    window.__alPrimo = null;
    new MutationObserver(() => { if (window.__alPrimo === null && document.querySelector('#cercaRisultati .dash-cerca-voce')) window.__alPrimo = campo.value; })
      .observe(document.querySelector('#cercaRisultati'), { childList: true, subtree: true });
  });
  await page.locator('#cercaInput').pressSequentially('riempitivo numero', { delay: 90 });
  await expect(page.locator('#cercaRisultati .dash-cerca-voce').first()).toContainText('riempitivo', { ignoreCase: true });
  const alPrimo = await page.evaluate(() => window.__alPrimo);
  expect(alPrimo.length).toBeLessThan('riempitivo numero'.length);
});

test('dopo la pausa nello scrivere il centro va da solo sul risultato più probabile; scorso a mano, si ferma', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 300 } }));
  const page = await casa(app);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'come cacciano le orche?' });
  await expect(bolla).not.toBeInViewport();

  await tasto(page, 'cerca').click();
  await page.keyboard.type('orche');
  await expect(bolla).toBeInViewport({ timeout: 5_000 });

  await page.keyboard.press('Escape');
  await page.locator('#bubbles').evaluate((b) => { b.scrollTop = b.scrollHeight; });
  await expect(bolla).not.toBeInViewport();
  await tasto(page, 'cerca').click();
  // L'utente scorre il centro a mano: da lì il centro non segue più la battitura.
  await page.locator('#bubbles').hover();
  await page.mouse.wheel(0, 200);
  await page.locator('#cercaInput').focus();
  await page.keyboard.type('orche');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg').first()).toBeVisible();
  await page.waitForTimeout(900);
  await expect(bolla).not.toBeInViewport();
});

// #2821 — la pausa che scadeva dopo la scelta riportava il centro sul primo risultato, e chiudeva i «risali» di fila.
test('un risultato scelto prima della pausa resta al centro: la pausa che scade dopo non porta sul primo', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  const PAUSA = 2500;
  await app.evaluate((_e, ms) => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: ms } }), PAUSA);
  const page = await casa(app);
  const bollaDi = (testo) => page.locator('.dash-bubble-user').filter({ hasText: new RegExp(`${testo}(?!\\d)`) });
  await tasto(page, 'cerca').click();
  const t0 = Date.now();
  await page.locator('#cercaInput').fill('riempitivo');
  const voci = page.locator('#cercaRisultati .dash-cerca-msg');
  await expect(voci.nth(4)).toBeVisible();
  const titoli = (await voci.locator('.dash-cerca-titolo').allTextContents()).map((t) => t.trim());
  const [primo, scelto] = [titoli[0], titoli[titoli.length - 1]];
  await voci.nth(titoli.length - 1).click();
  expect(Date.now() - t0, 'la scelta arriva prima che scada la pausa').toBeLessThan(PAUSA);
  await expect(bollaDi(scelto)).toHaveClass(/dash-trovato/);
  await expect(bollaDi(scelto)).toBeInViewport();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(PAUSA + 600);
  await expect(bollaDi(scelto)).toBeInViewport();
  await expect(bollaDi(primo)).not.toHaveClass(/dash-trovato/);
});

// #2821.1 — scelto un risultato mentre l'ultima lettera cerca ancora, l'elenco ridisegnato dopo non riarmava la pausa.
test('scelto col clic o con Invio prima che torni la ricerca dell’ultima lettera, il centro resta sul risultato scelto', async ({ app }) => {
  test.setTimeout(90_000);
  await semina(app);
  const PAUSA = 2500;
  await app.evaluate((_e, ms) => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: ms } }), PAUSA);
  const page = await casa(app);
  const bollaDi = (testo) => page.locator('.dash-bubble-user').filter({ hasText: new RegExp(`${testo}(?!\\d)`) });
  const voci = page.locator('#cercaRisultati .dash-cerca-msg');
  const titoli = async () => (await voci.locator('.dash-cerca-titolo').allTextContents()).map((t) => t.trim());
  // Una lettera in più e, nello stesso istante, la scelta: la ricerca della lettera nuova torna dopo.
  const letteraEScelta = (come, i) => page.evaluate(([come, i]) => {
    // Il segno resta sulle bolle mostrate prima dalle frecce: da qui conta solo dove va il centro dopo la scelta.
    for (const n of document.querySelectorAll('.dash-trovato')) n.classList.remove('dash-trovato');
    const c = document.querySelector('#cercaInput');
    c.value += 'o';
    c.dispatchEvent(new Event('input', { bubbles: true }));
    if (come === 'clic') document.querySelectorAll('#cercaRisultati .dash-cerca-msg')[i].click();
    else c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return Date.now();
  }, [come, i]);
  const restaSul = async (scelto, primo, t) => {
    await expect(bollaDi(scelto)).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.querySelector('#cercaInput').value)).toMatch(/o$/);
    await expect(voci.first()).toBeVisible();
    await page.waitForTimeout(Math.max(0, t + PAUSA + 800 - Date.now()));
    await expect(bollaDi(scelto)).toBeInViewport();
    await expect(bollaDi(scelto)).toHaveClass(/dash-trovato/);
    await expect(bollaDi(primo)).not.toHaveClass(/dash-trovato/);
  };

  await tasto(page, 'cerca').click();
  await page.mouse.move(5, 5);
  await page.locator('#cercaInput').fill('riempitivo numer');
  await expect(voci.nth(4)).toBeVisible();
  let t = await titoli();
  await restaSul(t[t.length - 1], t[0], await letteraEScelta('clic', t.length - 1));

  // Con Invio: le frecce portano su un risultato più in basso, poi lettera e Invio insieme.
  await page.keyboard.press('Escape');
  await tasto(page, 'cerca').click();
  await page.mouse.move(5, 5);
  await page.locator('#cercaInput').fill('riempitivo numer');
  await expect(voci.nth(4)).toBeVisible();
  t = await titoli();
  for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowDown');
  await expect(voci.nth(3)).toHaveClass(/scelta/);
  await restaSul(t[3], t[0], await letteraEScelta('invio'));
});

// Le orchidee, le più nuove, sono il primo risultato di «orch» e spariscono con «orche»: l'elenco cambia sotto il puntatore.
async function seminaOrchidee(app) {
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ts = new Date(Date.now() - 60_000).toISOString();
    await globalThis.SN_IL_FILO.importa([
      E.crea(E.TIPI.CHAT_APERTA, { chat: 'orchidee' }, { ts, dispositivo: qui }),
      E.crea(E.TIPI.MESSAGGIO, { chat: 'orchidee', msg: { role: 'user', text: 'quando annaffio le orchidee?' } }, { ts, dispositivo: qui, autore: 'utente' }),
      E.crea(E.TIPI.CHAT_CHIUSA, { chat: 'orchidee' }, { ts, dispositivo: qui }),
    ].map(E.riga).join(''));
  });
}

// #2821.1 — l'elenco aggiornato che compare sotto il puntatore fermo non è un passaggio dell'utente.
test('cliccato un risultato subito dopo l’ultima lettera, l’elenco nuovo sotto il puntatore fermo non sposta il centro', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await seminaOrchidee(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 2500 } }));
  const page = await casa(app);
  await tasto(page, 'cerca').click();
  await page.locator('#cercaInput').fill('orch');
  const orchidee = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  await expect(orchidee).toBeVisible();
  const r = await orchidee.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'quando annaffio le orchidee?' });
  await expect(bolla).toHaveClass(/dash-trovato/);
  await page.locator('#cercaInput').press('e');
  await page.mouse.down();
  await page.mouse.up();
  await expect(orchidee).toHaveCount(0);
  await expect(page.locator('#cercaRisultati .dash-cerca-msg').first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('.dash-bubble-user.dash-trovato')).toHaveText(['quando annaffio le orchidee?']);
  await expect(bolla).toBeInViewport();

  // Un movimento vero del puntatore sopra l'elenco torna a mostrare il risultato su cui passa.
  const sotto = page.locator('#cercaRisultati .dash-cerca-msg').first();
  const titolo = (await sotto.locator('.dash-cerca-titolo').textContent()).trim();
  const s = await sotto.boundingBox();
  await page.mouse.move(s.x + s.width / 2 + 3, s.y + s.height / 2 + 1);
  await page.mouse.move(s.x + 10, s.y + s.height / 2);
  await expect(page.locator('.dash-bubble-user', { hasText: titolo })).toHaveClass(/dash-trovato/);
});

// #2821.2 — conta il movimento sopra l'elenco nuovo, non quello fatto prima che arrivasse.
test('cliccato subito e poi un tremito sul risultato, l’elenco nuovo non sposta il centro; il primo movimento dopo sì', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await seminaOrchidee(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 2500 } }));
  const page = await casa(app);
  await tasto(page, 'cerca').click();
  await page.locator('#cercaInput').fill('orch');
  const orchidee = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  await expect(orchidee).toBeVisible();
  const r = await orchidee.boundingBox();
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  await page.mouse.move(x, y);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'quando annaffio le orchidee?' });
  await expect(bolla).toHaveClass(/dash-trovato/);
  await page.locator('#cercaInput').press('e');
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(x + 2, y + 1);
  await expect(orchidee).toHaveCount(0);
  const sotto = page.locator('#cercaRisultati .dash-cerca-msg').first();
  await expect(sotto).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('.dash-bubble-user.dash-trovato')).toHaveText(['quando annaffio le orchidee?']);
  await expect(bolla).toBeInViewport();

  // Il risultato comparso sotto il puntatore diventa un passaggio col primo movimento, anche restando sulla riga.
  const titolo = (await sotto.locator('.dash-cerca-titolo').textContent()).trim();
  await page.mouse.move(x + 5, y + 1);
  await expect(page.locator('.dash-bubble-user', { hasText: titolo })).toHaveClass(/dash-trovato/);
  await expect(page.locator('.dash-bubble-user', { hasText: titolo })).toBeInViewport();
});

// #2821.1 — la scelta ferma il seguire solo fino alla lettera dopo, o alla frase chiesta a parole.
test('dopo una scelta, una lettera nuova o «cerca nel filo …» rimettono il centro a seguire la ricerca', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await seminaOrchidee(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 600 } }));
  const page = await casa(app);
  const orche = page.locator('.dash-bubble-user', { hasText: 'come cacciano le orche?' });
  const scegliOrchidee = async () => {
    await page.evaluate(() => { for (const n of document.querySelectorAll('.dash-trovato')) n.classList.remove('dash-trovato'); });
    await page.locator('#cercaInput').fill('orch');
    const orchidee = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
    await expect(orchidee).toBeVisible();
    await orchidee.click();
    await page.mouse.move(5, 5);
    await expect(page.locator('.dash-bubble-user', { hasText: 'quando annaffio le orchidee?' })).toBeInViewport();
    await page.waitForTimeout(900);
    await expect(page.locator('.dash-bubble-user.dash-trovato', { hasText: 'come cacciano le orche?' })).toHaveCount(0);
  };

  await tasto(page, 'cerca').click();
  await scegliOrchidee();
  await page.locator('#cercaInput').press('e');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg').first()).toContainText('come cacciano le orche?');
  await expect(orche).toHaveClass(/dash-trovato/, { timeout: 5_000 });
  await expect(orche).toBeInViewport();

  // A ricerca già aperta, la frase scritta nella chat.
  await page.locator('#cercaInput').fill('');
  await scegliOrchidee();
  await page.locator('#input').fill('cerca nel filo orche');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#cercaInput')).toHaveValue('orche');
  await expect(orche).toHaveClass(/dash-trovato/, { timeout: 5_000 });
  await expect(orche).toBeInViewport();
});

test('«cerca nel filo orche» scritto nella chat apre la stessa ricerca, senza chiedere al modello', async ({ app }) => {
  test.setTimeout(45_000);
  await semina(app);
  const page = await casa(app);
  await modelloFinto(app, [{ text: 'NON DOVEVO RISPONDERE' }]);
  await page.locator('#input').fill('cerca nel filo orche');
  await page.keyboard.press('Enter');
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await expect(page.locator('#cercaInput')).toHaveValue('orche');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'come cacciano le orche?' })).toBeVisible();
  await expect(page.locator('#input')).toHaveValue('');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'NON DOVEVO RISPONDERE' })).toHaveCount(0);

  // In tema scuro, la colonna della ricerca.
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.screenshot({ path: join(SHOTS, '2372-ricerca-scura.png') });
  await page.keyboard.press('Escape');
  await apriPiu(page);
  await page.screenshot({ path: join(SHOTS, '2372-tasti-scura.png') });
});

// #2372.2 — chi chiede altro oltre alla ricerca ha la risposta di Filo, e la frase non va riscritta.
test('«cerca nel filo … e fammi un riassunto» va a Filo: la frase resta in chat, lui risponde e la ricerca non si apre', async ({ app }) => {
  test.setTimeout(45_000);
  await semina(app);
  const page = await casa(app);
  await modelloFinto(app, [{ text: 'Riassunto: cacciano in branco.' }]);
  const frase = 'cerca nel filo cosa mi aveva detto Marco sulle orche e fammi un riassunto';
  await page.locator('#input').fill(frase);
  await page.keyboard.press('Enter');
  await expect(page.locator('.dash-bubble-user', { hasText: frase })).toBeVisible();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Riassunto: cacciano in branco.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#cercaFilo')).toBeHidden();
});

// #2372.1 — un risultato che è una pagina apre al centro la sua riga di pagine; un altro risultato o la ricerca chiusa
// la richiudono.
test('mouse o frecce su una pagina trovata aprono la sua riga di pagine; un altro risultato o Esc la richiudono', async ({ app }) => {
  test.setTimeout(60_000);
  const NARVALI = 'https://narvali.example/zanna';
  await app.evaluate(async (_e, url) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const iso = (minFa) => new Date(Date.now() - minFa * 60_000).toISOString();
    const ev = [];
    const chat = (id, testo, minFa) => {
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: id }, { ts: iso(minFa), dispositivo: qui }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: id, msg: { role: 'user', text: testo } }, { ts: iso(minFa - 0.1), dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: id }, { ts: iso(minFa - 0.5), dispositivo: qui }));
    };
    chat('primo', 'apro qualche pagina', 120);
    ev.push(E.crea(E.TIPI.NAVIGAZIONE, { url, titolo: 'La zanna dei narvali' }, { ts: iso(110), dispositivo: qui }));
    ev.push(E.crea(E.TIPI.NAVIGAZIONE, { url: 'https://altro.example/', titolo: 'Un altro sito' }, { ts: iso(109), dispositivo: qui }));
    chat('narvali', 'perché i narvali hanno una zanna sola?', 100);
    for (let i = 0; i < 20; i++) chat(`r${i}`, `riempitivo ${i}`, 90 - i * 3);
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, NARVALI);
  const page = await casa(app);
  const rigaAperta = () => page.evaluate((url) => [...document.querySelectorAll('.dash-pagine')]
    .filter((n) => n._gruppo && n._gruppo.pagine.some((p) => p.url === url))
    .some((n) => n.classList.contains('dash-pagine-aperte')), NARVALI);
  expect(await rigaAperta()).toBe(false);

  await tasto(page, 'cerca').click();
  await page.keyboard.type('narvali');
  const pagina = page.locator('#cercaRisultati .dash-cerca-pagina', { hasText: 'La zanna dei narvali' });
  const messaggio = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'perché i narvali' });
  await expect(pagina).toBeVisible();
  await expect(messaggio).toBeVisible();
  await pagina.hover();
  await expect.poll(rigaAperta).toBe(true);
  await expect(page.locator('.dash-pagine.dash-pagine-aperte')).toBeInViewport();
  await page.screenshot({ path: join(SHOTS, '2372-1-ricerca-pagina.png') });
  // Su un messaggio la riga aperta dalla ricerca si richiude.
  await messaggio.hover();
  await expect.poll(rigaAperta).toBe(false);

  // Con le frecce: la pagina scelta la apre, Esc chiude la ricerca e la riga.
  await page.locator('#cercaInput').focus();
  const voci = await page.locator('#cercaRisultati .dash-cerca-voce').evaluateAll((ns) => ns.map((n) => n.classList.contains('dash-cerca-pagina')));
  for (let i = 0; i <= voci.indexOf(true); i++) await page.keyboard.press('ArrowDown');
  await expect.poll(rigaAperta).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await expect.poll(rigaAperta).toBe(false);
});

// #2372.1 — il tasto del Profilo porta la foto dell'account all'apertura della home, in vista e nel «+», anche dopo
// che i tasti si ridisegnano.
test('col tasto del Profilo in vista o nel «+» c’è la foto dell’account, anche dopo un ridisegno dei tasti', async ({ app }) => {
  test.setTimeout(60_000);
  const foto = await app.evaluate(() => globalThis.__filoCopieIcone.conserva(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC'));
  // Un account entrato con la sua foto già copiata, come dopo un accesso vero; il servizio dei token irraggiungibile,
  // come senza rete, così la sessione finta resta.
  await app.evaluate(async (_e, foto) => {
    const vera = globalThis.fetch;
    globalThis.fetch = function fetch(input, init) {
      const url = String((input && input.url) || input);
      if (/^https:\/\/securetoken\.googleapis\.com\//.test(url)) return Promise.reject(new TypeError('fetch failed'));
      return vera.call(this, input, init);
    };
    const req = process.getBuiltinModule('module').createRequire(`${process.cwd()}/src/main/main.js`);
    const ga = req('./auth/google-auth');
    const remota = 'https://lh3.example/foto-di-prova';
    req('./auth/token-store').save({ refreshToken: 'r-finto', email: 'mario@example.it', name: 'Mario Rossi', picture: remota, foto, fotoDi: remota });
    ga.restore();
    ga.getUid = async () => 'uid-di-prova';
  }, foto);
  const page = await casa(app);
  const avatar = (sel) => sel.locator('img.account-avatar');
  // All'apertura il Profilo sta nella griglia (#2781): la foto c'è già.
  await expect(avatar(tasto(page, 'profilo'))).toHaveAttribute('src', foto);
  await expect(tasto(page, 'profilo')).toHaveAttribute('aria-label', 'Profilo: Mario Rossi');
  // Messo nel «+», il tasto ridisegnato ha la sua foto.
  await tasto(page, 'profilo').click({ button: 'right' });
  await menuDi(page).scegli('Metti nel «+»');
  await expect(avatar(fuori(page, 'profilo'))).toHaveAttribute('src', foto);
  await apriPiu(page);
  await expect.poll(() => avatar(fuori(page, 'profilo')).evaluate((i) => i.naturalWidth)).toBe(1);
  // Rimesso in vista, il tasto ridisegnato ha la sua foto.
  await fuori(page, 'profilo').click({ button: 'right' });
  await menuDi(page).scegli('Rimetti in vista');
  await expect(tasto(page, 'profilo')).toBeVisible();
  await expect(page.locator('.dash-altro-griglia.vista .dash-altro-app[data-id="profilo"] img.account-avatar')).toHaveAttribute('src', foto);
  // Un altro ridisegno (il «+» richiuso) non la perde.
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroPiu')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.dash-altro-griglia.vista .dash-altro-app[data-id="profilo"] img.account-avatar')).toHaveAttribute('src', foto);
  await page.screenshot({ path: join(SHOTS, '2372-1-profilo-foto.png') });
});
