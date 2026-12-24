// #1448 — i segnaposti del correttore con modello e ricerca finti: «nel 14xx» mostra 1492 sopra le x e un clic lo mette
// col lampo; «x te», «3x4» e i baci restano senza segni; un dato di adesso passa dalla ricerca finta e il tasto destro ne
// cita la fonte e la data; «Correggi tutti gli errori» riempie i segnaposti; spenti, niente. Nessuna chiamata esce.
// I contatori (#1586): ogni ricerca, il suo esito, il valore messo o ignorato, e il costo della pagina delicata.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi, stileDelSegno } from './helpers/segniDelCorrettore.mjs';
import { voceOggi } from './helpers/riquadriOggi.mjs';
import { livelloPrivacy } from './helpers/privacy.mjs';

// La proposta del correttore per i segnaposti, nell'ora di oggi: [mostrata, accettata, rifiutata, ignorata].
const suggerimentoOggi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const g = globalThis.SN_CONTATORI.giornoDi(Date.now());
  const tot = [0, 0, 0, 0];
  for (const [id, ora] of Object.entries(s.ore || {})) {
    if (!id.startsWith(`${g}T`)) continue;
    for (const c of Object.values((ora.correttore || {}).suggerimento || {})) c.forEach((n, i) => { tot[i] += n; });
  }
  return tot;
});

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:60px 20px 20px;font:16px sans-serif">
<main>
  <textarea id="ta" lang="it" style="display:block;width:760px;height:140px;font:22px sans-serif;padding:24px 8px 8px"></textarea>
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px sans-serif;border:1px solid #999;margin-top:40px;padding:24px 8px 8px"></div>
</main>
</body>`;

// `ragionato`: pezzo del testo nuovo → righe che il controllo ragionato finto risponde; `rapido`: le righe del controllo
// rapido finto, che sennò non trova niente; `estrai`: la riga del modello che
// legge le fonti; `web` e `wiki`: le fonti che danno le ricerche finte. Con `__trattieniWeb` la ricerca aspetta.
async function apri(app, openTab, testServer, opz = {}) {
  await app.evaluate(async (_e, opz) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      ...(opz.tema ? { theme: opz.tema } : {}),
      featureFlags: { spellcheck: true, spellcheckContext: opz.suggerimenti !== false },
      correttore: { modelloErrori: true, ripetizioni: true, pausaRagionatoMs: 1000, segnaposti: opz.segnaposti !== false, segnapostiWeb: opz.web !== false },
    });
    Object.assign(globalThis, {
      __ragionate: [], __rapide: [], __rapido: opz.rapido || [], __estrazioni: [], __webChieste: [], __wikiChieste: [], __ragionato: opz.ragionato || {},
      __estrai: opz.estrai || '[][][][nessuno]', __fontiWeb: opz.web === false ? [] : (opz.fontiWeb || []),
      __fontiWiki: opz.fontiWiki || [], __trattieniWeb: false, __inAttesaWeb: [], __trattieniRagionato: false, __inAttesaRagionato: [],
    });
    globalThis.__rilasciaWeb = () => { globalThis.__trattieniWeb = false; for (const r of globalThis.__inAttesaWeb.splice(0)) r(); };
    globalThis.__rilasciaRagionato = () => { globalThis.__trattieniRagionato = false; for (const r of globalThis.__inAttesaRagionato.splice(0)) r(); };
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const busta = (t, dopo) => {
      const i = t.indexOf(dopo);
      if (i < 0) return '';
      const a = t.indexOf(M.inizio, i) + M.inizio.length + 1;
      return t.slice(a, t.indexOf(M.fine, a) - 1);
    };
    const finto = async ({ messages }) => {
      // Le regole del ragionato stanno nel system, il testo nel messaggio dell'utente (#1580).
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('Chi scrive ha messo delle x')) {
        globalThis.__estrazioni.push(t);
        return fine(globalThis.__estrai);
      }
      if (sistema.includes('Sei il controllo rapido')) {
        globalThis.__rapide.push(t);
        return fine(globalThis.__rapido.join('\n') || 'NIENTE');
      }
      if (sistema.includes('proponi SUGGERIMENTI')) {
        const nuovo = busta(t, 'TESTO DA RILEGGERE:\n');
        globalThis.__ragionate.push({ nuovo, prompt: `${sistema}\n${t}`, candidati: busta(t, 'Candidati del controllo automatico') });
        if (globalThis.__trattieniRagionato) await new Promise((r) => globalThis.__inAttesaRagionato.push(r));
        const out = Object.entries(globalThis.__ragionato).filter(([p]) => nuovo.includes(p)).flatMap(([, righe]) => righe);
        return fine(out.join('\n') || '[][][][nessuno]');
      }
      return fine('[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    F.wikipedia = async (q, l) => { globalThis.__wikiChieste.push({ q, l }); return globalThis.__fontiWiki; };
    F.web = async (q) => {
      globalThis.__webChieste.push(q);
      if (globalThis.__trattieniWeb) await new Promise((r) => globalThis.__inAttesaWeb.push(r));
      return globalThis.__fontiWeb;
    };
  }, opz);
  const page = await testServer.openReady(openTab, opz.html || PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

const ocra = (page, testo) => segniDi(page, '.sn-spell-overlay .sn-suggerimento', { hasText: testo });
const valore = (page, testo) => segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: testo });
const globale = (app, nome) => app.evaluate((_e, n) => globalThis[n], nome);

async function tastoDestroSu(page, loc) {
  const b = await riquadroDelSegno(loc);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  await expect(menuDi(page).pannelli.first()).toBeVisible({ timeout: 5000 });
  return menuDi(page);
}

const COLOMBO = '[nel 14xx][nel 1492][Cristoforo Colombo sbarcò in America il 12 ottobre 1492][segnaposto]';

for (const campo of ['#ta', '#ce']) {
  test(`«nel 14xx» (${campo}): 1492 compare sopra le x e un clic lo mette, col lampo`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] } });
    await page.locator(campo).click();
    await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
    await expect(ocra(page, '14xx')).toHaveCount(1, { timeout: 4000 });
    const v = valore(page, '1492');
    await expect(v).toBeVisible({ timeout: 8000 });
    await expect(ocra(page, '14xx')).not.toHaveClass(/sn-dubbio/);
    const [segno, sopra] = [await riquadroDelSegno(ocra(page, '14xx')), await v.boundingBox()];
    expect(sopra.y + sopra.height).toBeLessThanOrEqual(segno.y + 2);
    expect(Math.abs((sopra.x + sopra.width / 2) - (segno.x + segno.width / 2))).toBeLessThan(6);
    // Su un sito il valore ha solo famiglie generiche: da quali pezzi di un font chiamato per nome carica il browser, il
    // sito saprebbe quali cifre ha disegnato Filo (#2299).
    expect((await stileDelSegno(v, ['font-family']))['font-family']).toBe('system-ui, sans-serif');
    expect((await globale(app, '__ragionate'))[0].candidati).toContain('14xx (segnaposto)');
    await v.click();
    // Un campo modificabile scrive lo spazio in fondo come spazio unificatore.
    const testo = () => page.locator(campo).evaluate((el) => (el.tagName === 'TEXTAREA' ? el.value : el.textContent).replace(/ /g, ' '));
    await expect.poll(testo).toBe("l'America l'hanno scoperta nel 1492. ");
    await expect(segniDi(page, '.sn-spell-valori .sn-spell-lampo').first()).toBeAttached({ timeout: 1000 });
    await expect(segniDi(page, '.sn-spell-valori .sn-spell-lampo')).toHaveCount(0, { timeout: 3000 });
    await expect(valore(page, '1492')).toHaveCount(0);
    await expect(ocra(page, '14xx')).toHaveCount(0);
    // Il campo ha ancora il fuoco: si continua a scrivere dove si era.
    await page.keyboard.type('Bene');
    await expect.poll(testo).toBe("l'America l'hanno scoperta nel 1492. Bene");
    // Il valore lo sapeva il modello, senza ricerca (#1586).
    await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'memoria'), { timeout: 5000 }).toEqual({ riempito: 1 });
  });
}

const RIGA_1 = 'Ieri sera a cena parlavamo di storia con gli amici di sempre, e ricordavo che ';
const testoDi = (page) => page.locator('#ta').evaluate((el) => ({ testo: el.value, cursore: el.selectionStart }));

// #1448.11, D-168: sopra le parole della riga prima il valore le copre e si legge come sulla prima riga.
const ASPETTO = ['opacity', 'color', 'background-color', 'border-top-color', 'box-shadow', 'font-size', 'font-weight'];
const FRASE_1448_11 = `${RIGA_1}l'America l'hanno scoperta nel 14xx.`;
async function valoreSullaSecondaRiga({ app, openTab, testServer }, tema) {
  {
    const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] }, tema });
    await page.waitForFunction((t) => document.documentElement.dataset.snTheme === t, tema, { timeout: 8000 });
    const ta = page.locator('#ta');
    await ta.click();
    await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
    const v = valore(page, '1492');
    await expect(v).toBeVisible({ timeout: 8000 });
    await expect(v).not.toHaveClass(/sn-sopra-testo/);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
    const primaRiga = await stileDelSegno(v, ASPETTO);
    expect(Number(primaRiga.opacity)).toBe(1);

    await ta.fill('');
    await ta.click();
    await page.keyboard.type(FRASE_1448_11);
    await page.keyboard.press('End');
    await expect(v).toBeVisible({ timeout: 8000 });
    await expect(v).toHaveClass(/sn-sopra-testo/);
    // Il puntatore lontano dalle x: il valore si legge senza passarci sopra.
    await page.mouse.move(5, 5);
    await expect(v).not.toHaveClass(/sn-sveglio/);
    await page.waitForTimeout(400);
    expect(await stileDelSegno(v, ASPETTO)).toEqual(primaRiga);
    const [x, b] = [await riquadroDelSegno(ocra(page, '14xx')), await v.boundingBox()];
    expect(b.y + b.height, 'sopra le x').toBeLessThanOrEqual(x.y + 2);
    await page.screenshot({ path: `tests/.shots/1448-11-valore-seconda-riga-${tema}.png`, clip: { x: 0, y: 40, width: 820, height: 200 } }).catch(() => {});
  }
}

test('sulla seconda riga il valore copre la parola sopra e si legge come sulla prima, subito (tema chiaro)', async ({ app, openTab, testServer }) => {
  await valoreSullaSecondaRiga({ app, openTab, testServer }, 'light');
});

test('sulla seconda riga il valore copre la parola sopra e si legge come sulla prima, subito (tema scuro)', async ({ app, openTab, testServer }) => {
  await valoreSullaSecondaRiga({ app, openTab, testServer }, 'dark');
});

test('sopra le parole della riga prima il valore lascia il clic al testo; col puntatore sulle x si sveglia e si mette', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] } });
  const scritto = `${RIGA_1}l'America l'hanno scoperta nel 14xx, e allora abbiamo cominciato a discutere di chi ci fosse arrivato davvero per primo. `;
  await page.locator('#ta').click();
  await page.keyboard.type(scritto);
  const v = valore(page, '1492');
  await expect(v).toBeVisible({ timeout: 8000 });
  await expect(v).toHaveClass(/sn-sopra-testo/);
  const x = await riquadroDelSegno(ocra(page, '14xx'));
  const sopra = await v.boundingBox();
  expect(sopra.y + sopra.height).toBeLessThanOrEqual(x.y + 2);
  await page.mouse.move(sopra.x + sopra.width / 2, sopra.y - 30);
  await page.mouse.click(sopra.x + sopra.width / 2, sopra.y + sopra.height / 2);
  await page.waitForTimeout(300);
  const stato = await testoDi(page);
  expect(stato.testo).toBe(scritto);
  expect(stato.cursore).toBeLessThan(RIGA_1.length);
  // Dalle x il puntatore sale sul valore, che si è svegliato: un clic lo mette.
  await page.mouse.move(x.x + x.width / 2, x.y + x.height / 2);
  await expect(v).toHaveClass(/sn-sveglio/);
  await page.mouse.move(sopra.x + sopra.width / 2, sopra.y + sopra.height / 2, { steps: 4 });
  await expect(v).toHaveClass(/sn-sveglio/);
  await page.mouse.click(sopra.x + sopra.width / 2, sopra.y + sopra.height / 2);
  await expect(page.locator('#ta')).toHaveValue(scritto.replace('14xx', '1492'));
});

// #1448.12: un collegamento attaccato sopra campi senza margine, dove il valore sopra le x della prima riga cadrebbe.
const SENZA_MARGINE = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:60px 20px;font:14px sans-serif">
<a id="lnk" href="#cliccato" style="display:block;width:760px;height:30px">Rispondi a tutti</a>
<textarea id="ta" lang="it" style="display:block;width:760px;height:100px;font:16px sans-serif;padding:2px;margin:0"></textarea>
<a id="lnk2" href="#cliccato2" style="display:block;width:760px;height:30px;margin-top:20px">Inoltra</a>
<div id="ce" contenteditable="true" lang="it" style="width:760px;font:16px sans-serif;padding:2px;border:1px solid #999"></div></body>`;
const SCRITTO_1 = "l'America l'hanno scoperta nel 14xx, e allora abbiamo discusso. ";

test('sulla prima riga di un campo senza margine il valore sta dentro il campo, sotto le x, e il clic sopra il campo resta della pagina', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] }, html: SENZA_MARGINE });
  await page.locator('#ta').click();
  await page.keyboard.type(SCRITTO_1);
  const v = valore(page, '1492');
  await expect(v).toBeVisible({ timeout: 8000 });
  await expect(v).toHaveClass(/sn-sotto/);
  await expect(v).not.toHaveClass(/sn-sopra-testo/);
  const [x, b, ta] = [await riquadroDelSegno(ocra(page, '14xx')), await v.boundingBox(), await page.locator('#ta').boundingBox()];
  expect(b.y, 'sotto le x').toBeGreaterThanOrEqual(x.y + x.height - 2);
  expect(b.y + b.height, 'dentro il campo').toBeLessThanOrEqual(ta.y + ta.height);
  expect(Math.abs((b.x + b.width / 2) - (x.x + x.width / 2))).toBeLessThan(6);
  await expect.poll(() => v.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9);
  await page.screenshot({ path: 'tests/.shots/1448-12-valore-sotto.png', clip: { x: 0, y: 40, width: 820, height: 180 } }).catch(() => {});

  // Chi scrive clicca sul collegamento appena sopra le x: va al collegamento, e il testo resta com'era.
  await page.mouse.click(x.x + x.width / 2, ta.y - 6);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#cliccato');
  await expect(page.locator('#ta')).toHaveValue(SCRITTO_1);

  await page.locator('#ta').focus();
  await expect(v).toBeVisible();
  await v.click();
  await expect(page.locator('#ta')).toHaveValue(SCRITTO_1.replace('14xx', '1492'));
});

test('sulla prima riga con parole sotto il valore sta sotto e lascia il clic al testo; in un campo alto una riga accanto alle x: il clic resta al testo e alla pagina', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] }, html: SENZA_MARGINE });
  const scritto = "Scoperta nel 14xx dagli spagnoli.\nSotto ci sono altre parole lunghe abbastanza da stare sotto le x del segnaposto. ";
  await page.locator('#ta').click();
  await page.keyboard.type(scritto);
  const v = valore(page, '1492');
  await expect(v).toBeVisible({ timeout: 8000 });
  await expect(v).toHaveClass(/sn-sotto/);
  await expect(v).toHaveClass(/sn-sopra-testo/);
  const x = await riquadroDelSegno(ocra(page, '14xx'));
  const sotto = await v.boundingBox();
  await page.screenshot({ path: 'tests/.shots/1448-12-valore-sotto-velato.png', clip: { x: 0, y: 40, width: 820, height: 180 } }).catch(() => {});
  // Il clic sulla parola della seconda riga, dove sta il valore velato, mette lì il cursore e non scrive il valore.
  await page.mouse.move(sotto.x + sotto.width / 2, sotto.y + 60);
  await page.mouse.click(sotto.x + sotto.width / 2, sotto.y + sotto.height / 2);
  await page.waitForTimeout(300);
  const stato = await testoDi(page);
  expect(stato.testo).toBe(scritto);
  expect(stato.cursore).toBeGreaterThan(scritto.indexOf('\n'));
  // Dalle x il puntatore scende sul valore, che si è svegliato: un clic lo mette.
  await page.mouse.move(x.x + x.width / 2, x.y + x.height / 2);
  await expect(v).toHaveClass(/sn-sveglio/);
  await page.mouse.move(sotto.x + sotto.width / 2, sotto.y + sotto.height / 2, { steps: 4 });
  await expect(v).toHaveClass(/sn-sveglio/);
  await page.mouse.click(sotto.x + sotto.width / 2, sotto.y + sotto.height / 2);
  await expect(page.locator('#ta')).toHaveValue(scritto.replace('14xx', '1492'));

  // Un campo alto una riga non ha posto né sopra né sotto: il valore sta accanto alle x, dentro il campo, velato sulle
  // parole che copre. Dalle x il puntatore sale dritto al collegamento sopra il campo, e il clic è del collegamento (#1690).
  await page.locator('#ce').click();
  await page.keyboard.type(SCRITTO_1);
  const w = valore(page, '1492');
  await expect(w).toBeVisible({ timeout: 8000 });
  await expect(w).toHaveClass(/sn-accanto/);
  await expect(w).toHaveClass(/sn-sopra-testo/);
  await expect(w).not.toHaveClass(/sn-sotto/);
  const [xi, ce] = [await riquadroDelSegno(ocra(page, '14xx')), await page.locator('#ce').boundingBox()];
  const bw = await w.boundingBox();
  expect(bw.y, 'dentro il campo').toBeGreaterThanOrEqual(ce.y);
  expect(bw.y + bw.height, 'dentro il campo').toBeLessThanOrEqual(ce.y + ce.height);
  expect(bw.x, 'dopo le x').toBeGreaterThanOrEqual(xi.x + xi.width);
  await page.screenshot({ path: 'tests/.shots/1690-valore-accanto.png', clip: { x: 0, y: ce.y - 40, width: 820, height: 80 } }).catch(() => {});
  await page.mouse.move(xi.x + xi.width / 2, xi.y + xi.height / 2);
  await expect(w).toHaveClass(/sn-sveglio/);
  await page.mouse.move(xi.x + xi.width / 2, ce.y - 6, { steps: 6 });
  await page.mouse.click(xi.x + xi.width / 2, ce.y - 6);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#cliccato2');
  await expect(page.locator('#ce')).toHaveText(/scoperta nel 14xx, e allora abbiamo discusso\./);
  // Dalle x il puntatore va sul valore accanto, sveglio: un clic lo mette.
  await page.locator('#ce').focus();
  await page.mouse.move(xi.x + xi.width / 2, xi.y + xi.height / 2);
  await expect(w).toHaveClass(/sn-sveglio/);
  await page.mouse.move(bw.x + bw.width / 2, bw.y + bw.height / 2, { steps: 4 });
  await expect(w).toHaveClass(/sn-sveglio/);
  await page.mouse.click(bw.x + bw.width / 2, bw.y + bw.height / 2);
  await expect(page.locator('#ce')).toHaveText(/scoperta nel 1492, e allora abbiamo discusso\./);
});

test('«x te», «3x4» e i baci non hanno segni, e non arrivano al modello come segnaposti', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#ta').click();
  await page.keyboard.type('Lo prendo io x te, la stanza è 3x4 e domani gioco alla Xbox. A domani xx');
  await expect.poll(async () => (await globale(app, '__ragionate')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await expect(segniDi(page, '.sn-spell-overlay .sn-suggerimento')).toHaveCount(0);
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore')).toHaveCount(0);
  for (const r of await globale(app, '__ragionate')) expect(r.candidati).not.toContain('segnaposto');
});

test('un dato di adesso passa dalla ricerca: mentre cerca respirano i puntini, poi il valore, e il tasto destro cita fonte e data', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { 'p/e di soli xx': ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] },
    fontiWeb: [{ titolo: 'Alphabet PE ratio', sito: 'borsa.example', url: 'https://borsa.example/goog', data: '', testo: 'Alphabet (GOOG) P/E ratio: 27.1 as of October 20, 2026' }],
    estrai: '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]',
  });
  await app.evaluate(() => { globalThis.__trattieniWeb = true; });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando')).toBeVisible({ timeout: 8000 });
  const menuInAttesa = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menuInAttesa.locator('.sn-menu-correction-loading')).toHaveText(/Cerco il dato/);
  await app.evaluate(() => globalThis.__rilasciaWeb());
  // Il menu aperto si riempie quando la ricerca risponde.
  await expect(menuInAttesa.principale.locator('.sn-menu-correction').first()).toHaveText(/27/, { timeout: 5000 });
  await expect(menuInAttesa.locator('.sn-menu-segno')).toContainText('Fonte: borsa.example, 20 ottobre 2026');
  await page.keyboard.press('Escape');
  await expect(valore(page, '27')).toBeVisible({ timeout: 5000 });
  expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
  expect(await globale(app, '__wikiChieste')).toEqual([]);
  const [estrazione] = await globale(app, '__estrazioni');
  expect(estrazione).toContain('Alphabet (GOOG) P/E ratio: 27.1');
  expect(estrazione).toContain('Google ha un p/e di soli xx, davvero basso.');

  const menu = await tastoDestroSu(page, valore(page, '27'));
  // In cima ai testi, subito sotto la griglia delle icone (#2555).
  const prima = menu.primaCorrezione;
  await expect(prima).toHaveText(/27/);
  await expect(menu.locator('.sn-menu-segno')).toContainText('Rapporto prezzo/utili di Alphabet');
  await expect(menu.locator('.sn-menu-segno')).toContainText('Fonte: borsa.example, 20 ottobre 2026');
  await expect(menu.voce('Apri la fonte')).toBeVisible();
  await expect(menu.voce('Ignora')).toBeVisible();
  await prima.locator('.sn-menu-correction-main').click();
  await expect(page.locator('#ta')).toHaveValue('Google ha un p/e di soli 27, davvero basso. ');
  // I contatori (#1586): la ricerca partita da sola, trovata, e il valore messo, che è la proposta accettata.
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'da_solo'), { timeout: 5000 }).toEqual({ cercato: 1, trovato: 1, riempito: 1 });
  await expect.poll(() => suggerimentoOggi(app), { timeout: 5000 }).toEqual([1, 1, 0, 0]);
  const disco = await app.evaluate(async () => JSON.stringify(await globalThis.SN_CONTATORI_MAIN.letto()));
  for (const x of ['Alphabet', 'p/e', 'borsa']) expect(disco, 'la domanda, il valore e la fonte non escono').not.toContain(x);
});

// #3436 — il valore sta sopra il campo, fuori da lui: il suo menu offre Incolla come quello delle x, e scrive dove stava il cursore.
async function incollaDalMenuDelValore({ app, openTab, testServer }, campo) {
  const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] } });
  await page.locator(campo).click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  await expect(valore(page, '1492')).toBeVisible({ timeout: 8000 });
  await app.evaluate(({ clipboard }) => clipboard.writeText('Pare.'));
  const menu = await tastoDestroSu(page, valore(page, '1492'));
  await expect(menu.primaCorrezione).toHaveText(/1492/);
  await expect(menu.incolla).toBeVisible();
  await expect(menu.icona('dictate')).toHaveCount(1);
  await superficieDelMenu(page).screenshot({ path: `tests/.shots/3436-menu-del-valore-${campo.slice(1)}.png` }).catch(() => {});
  await menu.incolla.click();
  const testo = () => page.locator(campo).evaluate((el) => (el.tagName === 'TEXTAREA' ? el.value : el.textContent).replace(/\u00a0/g, ' '));
  await expect.poll(testo).toBe("l'America l'hanno scoperta nel 14xx. Pare.");
}

test('il tasto destro sul valore di un segnaposto offre Incolla, che scrive nella casella al cursore', async ({ app, openTab, testServer }) => {
  await incollaDalMenuDelValore({ app, openTab, testServer }, '#ta');
});

test('il tasto destro sul valore di un segnaposto offre Incolla, che scrive nel campo ricco al cursore', async ({ app, openTab, testServer }) => {
  await incollaDalMenuDelValore({ app, openTab, testServer }, '#ce');
});

// #1642 — il passaggio del mouse sul valore dice nel fumetto di Filo quello che dice il tasto destro: mentre cerca
// «Cerco il dato…», poi il valore col perché e la fonte. Niente title: il rettangolo del sistema non c'è più.
test('il passaggio del mouse sul valore mostra nel fumetto di Filo la spiegazione del tasto destro', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { 'p/e di soli xx': ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] },
    fontiWeb: [{ titolo: 'Alphabet PE ratio', sito: 'borsa.example', url: 'https://borsa.example/goog', data: '', testo: 'Alphabet (GOOG) P/E ratio: 27.1 as of October 20, 2026' }],
    estrai: '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]',
  });
  await app.evaluate(() => { globalThis.__trattieniWeb = true; });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  const cercando = segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando');
  await expect(cercando).toBeVisible({ timeout: 8000 });
  const tip = page.locator('[data-sn-fumetto] .tip');
  const sopra = async (loc) => {
    const b = await riquadroDelSegno(loc);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    return b;
  };
  await sopra(cercando);
  await expect(tip).toBeVisible({ timeout: 3000 });
  await expect(tip).toContainText('Cerco il dato…');
  // La ricerca risponde col puntatore ancora sopra: il fumetto aperto passa al valore.
  await app.evaluate(() => globalThis.__rilasciaWeb());
  await expect(tip).toContainText('Metti 27', { timeout: 5000 });
  await expect(tip).toContainText('Rapporto prezzo/utili di Alphabet');
  await expect(tip).toContainText('Fonte: borsa.example, 20 ottobre 2026');
  const v = valore(page, '27');
  const b = await riquadroDelSegno(v);
  const t = await tip.boundingBox();
  expect(t.y >= b.y + b.height || t.y + t.height <= b.y, 'il fumetto non copre il valore').toBe(true);
  await page.screenshot({ path: 'tests/.shots/correttore-segnaposto-fumetto.png' });

  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden({ timeout: 3000 });
  expect(await v.evaluate((el) => el.hasAttribute('title')), 'niente suggerimento del sistema sul valore').toBe(false);

  // Lo stesso testo del tasto destro, riga per riga.
  const menu = await tastoDestroSu(page, v);
  const righe = await menu.locator('.sn-menu-segno > div').allTextContents();
  expect(righe).toEqual(['Rapporto prezzo/utili di Alphabet', 'Fonte: borsa.example, 20 ottobre 2026']);
  await page.keyboard.press('Escape');
  await sopra(v);
  await expect(tip).toBeVisible({ timeout: 3000 });
  expect(await tip.evaluate((el) => el.textContent)).toBe(['Metti 27', ...righe].join('\n'));
  // Il clic sul valore continua a metterlo.
  await v.click();
  await expect(page.locator('#ta')).toHaveValue('Google ha un p/e di soli 27, davvero basso. ');
});

test('due «xx» da cercare nella stessa frase hanno ciascuno la sua ricerca e il suo valore', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { 'Nasdaq aveva': ['[di soli xx][][Alphabet P/E ratio][cerca][web]', '[media un p/e di xx][][Nasdaq dot-com average P/E][cerca][web]'] },
    fontiWeb: [{ titolo: 'P/E', sito: 'borsa.example', url: 'https://borsa.example/pe', data: '', testo: 'P/E ratios' }],
    estrai: '[27][P/E di Alphabet][1][20 ottobre 2026]',
  });
  await app.evaluate(() => {
    const prima = globalThis.SN_PROVIDERS.completeWithFallback;
    const nasdaq = async (a) => {
      const t = String(a.messages[a.messages.length - 1].content);
      if (t.includes('Chi scrive ha messo delle x') && t.includes('Nasdaq dot-com')) {
        return { text: '[175][P/E medio del Nasdaq nel 2000][1][marzo 2000]', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
      }
      return prima(a);
    };
    globalThis.SN_PROVIDERS.completeWithFallback = nasdaq;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = nasdaq;
  });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, mentre al picco delle dot-com il Nasdaq aveva in media un p/e di xx. ');
  await expect(valore(page, '27')).toBeVisible({ timeout: 10000 });
  await expect(valore(page, '175')).toBeVisible({ timeout: 5000 });
  expect((await globale(app, '__webChieste')).sort()).toEqual(['Alphabet P/E ratio', 'Nasdaq dot-com average P/E']);
  const menu = await tastoDestroSu(page, ocra(page, 'xx').last());
  await menu.voce('Correggi tutti gli errori (2)').click();
  await expect(page.locator('#ta')).toHaveValue('Google ha un p/e di soli 27, mentre al picco delle dot-com il Nasdaq aveva in media un p/e di 175. ');
});

// Una ricerca vera dura qualche secondo: qui due, così i puntini di una seconda ricerca si vedono.
async function webLento(app) {
  await app.evaluate(() => {
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    const w = F.web;
    F.web = async (q) => { const r = await w(q); await new Promise((ok) => setTimeout(ok, 2000)); return r; };
  });
}
async function restaIlValore(page, testo, ms) {
  for (const fine = Date.now() + ms; Date.now() < fine;) {
    expect(await segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando').count(), 'il valore è tornato ai puntini').toBe(0);
    await expect(valore(page, testo)).toHaveCount(1);
    await page.waitForTimeout(200);
  }
}
const P_E = {
  ragionato: { 'p/e di soli xx': ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] },
  fontiWeb: [{ titolo: 'Alphabet PE ratio', sito: 'borsa.example', url: 'https://borsa.example/goog', data: '', testo: 'Alphabet P/E ratio: 27.1' }],
  estrai: '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]',
};

test('lo stesso dato non si ricerca quando la frase cambia altrove: una pausa a metà frase, un refuso corretto', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, P_E);
  await webLento(app);
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, ');
  await expect(valore(page, '27')).toBeVisible({ timeout: 10000 });
  await page.keyboard.type('davero basso per una azienda così. ');
  await restaIlValore(page, '27', 4000);
  const i = (await page.locator('#ta').inputValue()).indexOf('davero') + 3;
  await page.locator('#ta').evaluate((e, i) => e.setSelectionRange(i, i), i);
  await page.keyboard.type('v');
  await page.keyboard.press('End');
  await restaIlValore(page, '27', 4000);
  expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
});

// Un modello vero, rileggendo la frase finita, scrive la ricerca con altre parole o nel dubbio tace: il valore resta.
for (const [come, riga] of [['con altre parole', '[di soli xx][][Google P/E ratio][cerca][web]'], ['tacendo', '[][][][nessuno]']]) {
  test(`la frase finita riletta ${come}: il dato trovato resta e non si ricerca`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, P_E);
    await webLento(app);
    await app.evaluate((_e, riga) => {
      globalThis.__riletture = 0;
      const prima = globalThis.SN_PROVIDERS.completeWithFallback;
      const f = async (a) => {
        const t = String(a.messages[a.messages.length - 1].content);
        // Le fonti di Alphabet non dicono il p/e di Apple.
        if (t.includes('Chi scrive ha messo delle x') && t.includes('Apple P/E')) return { text: '[][][][nessuno]', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
        if (!String(a.messages[0].content).includes('proponi SUGGERIMENTI') || !t.includes('davvero basso')) return prima(a);
        globalThis.__riletture++;
        return { text: t.includes('Apple ha') ? riga.replace('Google', 'Apple') : riga, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
      };
      globalThis.SN_PROVIDERS.completeWithFallback = f;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
    }, riga);
    await page.locator('#ta').click();
    await page.keyboard.type('Google ha un p/e di soli xx, ');
    await expect(valore(page, '27')).toBeVisible({ timeout: 10000 });
    await page.keyboard.type('davvero basso per una azienda così. ');
    await expect.poll(() => globale(app, '__riletture'), { timeout: 8000 }).toBeGreaterThan(0);
    await restaIlValore(page, '27', 3000);
    expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
    // Cambiato il soggetto prima delle x, il dato è un altro: il valore vecchio non resta.
    const i = (await page.locator('#ta').inputValue()).indexOf('Google');
    await page.locator('#ta').evaluate((e, i) => e.setSelectionRange(i, i + 6), i);
    await page.keyboard.type('Apple');
    await expect.poll(async () => (await valore(page, '27').count()) === 0 || (await globale(app, '__webChieste')).length === 2,
      { timeout: 6000 }).toBe(true);
  });
}

// Corretto un refuso prima delle x, che è proprio quello che il correttore segna: il dato è lo stesso.
for (const [come, riga] of [['con altre parole', '[di soli xx][][Google P/E ratio][cerca][web]'], ['tacendo', '[][][][nessuno]']]) {
  test(`un refuso prima delle x corretto, la frase riletta ${come}: il dato trovato resta e non si ricerca`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, { ...P_E, ragionato: { 'Gogle ha': P_E.ragionato['p/e di soli xx'], 'Google ha': [riga] } });
    await webLento(app);
    await page.locator('#ta').click();
    await page.keyboard.type('Gogle ha un p/e di soli xx, davvero basso. ');
    await expect(valore(page, '27')).toBeVisible({ timeout: 10000 });
    await page.locator('#ta').evaluate((e) => e.setSelectionRange(2, 2));
    await page.keyboard.type('o');
    await page.keyboard.press('End');
    await expect.poll(async () => (await globale(app, '__ragionate')).some((r) => r.nuovo.includes('Google ha')), { timeout: 8000 }).toBe(true);
    await restaIlValore(page, '27', 3000);
    expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
  });
}

// Quello che il dato descrive può stare dopo le x: due frasi che cominciano uguali hanno due dati, e cambiare il
// soggetto dopo le x cambia il dato.
test('«Ci sono xx abitanti a Roma.» e «… a Milano.» hanno ciascuna il suo dato, e Roma cambiata in Milano cambia il dato', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: {
      'abitanti a Roma': ['[xx abitanti a Roma][][Popolazione di Roma][cerca][web]'],
      'abitanti a Milano': ['[xx abitanti a Milano][][Popolazione di Milano][cerca][web]'],
    },
    fontiWeb: [{ titolo: 'Istat', sito: 'istat.example', url: 'https://istat.example/x', data: '', testo: 'popolazione dei comuni' }],
  });
  await app.evaluate(() => {
    const prima = globalThis.SN_PROVIDERS.completeWithFallback;
    const f = async (a) => {
      const t = String(a.messages[a.messages.length - 1].content);
      if (!t.includes('Chi scrive ha messo delle x')) return prima(a);
      const text = t.includes('Popolazione di Milano') ? '[1370000][Abitanti di Milano][1][2025]' : '[2750000][Abitanti di Roma][1][2025]';
      return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = f;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
  });
  const valori = segniDi(page, '.sn-spell-valori .sn-spell-valore:not(.sn-cercando)');
  const ta = page.locator('#ta');
  await ta.click();
  await page.keyboard.type('Ci sono xx abitanti a Roma. ');
  await expect(valori).toHaveText(['2750000'], { timeout: 10000 });
  await page.keyboard.type('Ci sono xx abitanti a Milano. ');
  await expect.poll(async () => (await valori.allTextContents()).sort(), { timeout: 10000 }).toEqual(['1370000', '2750000']);
  expect((await globale(app, '__webChieste')).sort()).toEqual(['Popolazione di Milano', 'Popolazione di Roma']);
  await ta.fill('');
  await page.keyboard.type('Ci sono xx abitanti a Roma. ');
  await expect(valori).toHaveText(['2750000'], { timeout: 10000 });
  const i = (await ta.inputValue()).indexOf('Roma');
  await ta.evaluate((e, i) => e.setSelectionRange(i, i + 4), i);
  await page.keyboard.type('Milano');
  await page.keyboard.press('End');
  await expect(valori).toHaveText(['1370000'], { timeout: 10000 });
});

// La rilettura che chiede un dato decide: un'altra domanda rilegge prima le fonti già lette, e ripaga la ricerca solo
// se lì il dato non c'è. Quando tace, un refuso corto corretto non toglie il valore.
async function rilettura(app, righe, valore) {
  await app.evaluate((_e, [righe, valore]) => {
    const prima = globalThis.SN_PROVIDERS.completeWithFallback;
    const righeDi = new Function('t', `return (${righe})(t);`);
    const valoreDi = new Function('t', `return (${valore})(t);`);
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const f = async (a) => {
      const t = String(a.messages[a.messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('Chi scrive ha messo delle x')) return fine(valoreDi(t));
      if (!String(a.messages[0].content).includes('proponi SUGGERIMENTI')) return prima(a);
      await prima(a);
      const i = t.indexOf(M.inizio, t.indexOf('TESTO DA RILEGGERE:\n')) + M.inizio.length + 1;
      return fine(righeDi(t.slice(i, t.indexOf(M.fine, i) - 1)).join('\n') || '[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = f;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
  }, [righe.toString(), valore.toString()]);
}
async function sostituisci(page, vecchio, nuovo) {
  const ta = page.locator('#ta');
  const i = (await ta.inputValue()).indexOf(vecchio);
  await ta.evaluate((e, [a, b]) => e.setSelectionRange(a, b), [i, i + vecchio.length]);
  await page.keyboard.type(nuovo);
  await page.keyboard.press('End');
}
const pronti = (page) => segniDi(page, '.sn-spell-valori .sn-spell-valore:not(.sn-cercando)');

for (const riga of ['[di soli xx][][Google P/E ratio][cerca][web]', '']) {
  test(`«a» corretto in «ha» dopo il valore, la frase riletta ${riga ? 'con altre parole' : 'tacendo'}: il 27 resta e non si ricerca`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, P_E);
    await webLento(app);
    await rilettura(app, new Function('t', `return t.includes('Google a un') ? ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] : (t.includes('Google ha un') ? ${JSON.stringify(riga ? [riga] : [])} : []);`),
      () => '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]');
    await page.locator('#ta').click();
    await page.keyboard.type('Google a un p/e di soli xx, davvero basso. ');
    await expect(pronti(page)).toHaveText(['27'], { timeout: 10000 });
    await sostituisci(page, ' a ', ' ha ');
    await expect.poll(async () => (await globale(app, '__ragionate')).some((r) => r.nuovo.includes('Google ha un')), { timeout: 8000 }).toBe(true);
    await restaIlValore(page, '27', 3000);
    expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
  });
}

test('un dato precisato dopo la pausa («al picco delle dot-com») o un nome cambiato (Iran → Iraq) prende il valore nuovo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, P_E);
  await rilettura(app, (t) => {
    if (t.includes('Iraq ha')) return ['[ha xx abitanti][][Popolazione dell\'Iraq][cerca][web]'];
    if (t.includes('Iran ha')) return ['[ha xx abitanti][][Popolazione dell\'Iran][cerca][web]'];
    if (t.includes('dot-com')) return ['[un p/e di xx][][Nasdaq average P/E at the 2000 dot-com peak][cerca][web]'];
    return t.includes('p/e di xx') ? ['[un p/e di xx][][Nasdaq average P/E ratio][cerca][web]'] : [];
  }, (t) => {
    // Le fonti lette per un dato non dicono l'altro: il primo dei due dati nuovi si ricerca, il secondo no.
    if (t.includes('Iraq')) return t.includes('risultati per Popolazione dell\'Iraq') ? '[46 milioni][Abitanti dell\'Iraq][1][2025]' : '[][][][nessuno]';
    if (t.includes('Iran')) return '[90 milioni][Abitanti dell\'Iran][1][2025]';
    return t.includes('dot-com peak') ? '[175][P/E medio del Nasdaq al picco del 2000][1][marzo 2000]' : '[31][P/E medio del Nasdaq oggi][1][20 ottobre 2026]';
  });
  await app.evaluate(() => {
    globalThis.SN_FONTI_SEGNAPOSTO.web = async (q) => {
      globalThis.__webChieste.push(q);
      return [{ titolo: 'Dati', sito: 'dati.example', url: 'https://dati.example/x', data: '', testo: `risultati per ${q}` }];
    };
  });
  const ta = page.locator('#ta');
  await ta.click();
  await page.keyboard.type('Il Nasdaq aveva in media un p/e di xx');
  await expect(pronti(page)).toHaveText(['31'], { timeout: 10000 });
  await page.keyboard.type(' al picco delle dot-com. ');
  await expect(pronti(page)).toHaveText(['175'], { timeout: 10000 });
  expect(await globale(app, '__webChieste')).toEqual(['Nasdaq average P/E ratio']);
  await ta.fill('');
  await page.keyboard.type("L'Iran ha xx abitanti. ");
  await expect(pronti(page)).toHaveText(['90 milioni'], { timeout: 10000 });
  await sostituisci(page, 'Iran', 'Iraq');
  await expect(pronti(page)).toHaveText(['46 milioni'], { timeout: 10000 });
  expect(await globale(app, '__webChieste')).toEqual(['Nasdaq average P/E ratio', 'Popolazione dell\'Iran', 'Popolazione dell\'Iraq']);
});

// #1589 — a «Chiedi sulle delicate» anche il controllo aspetta «Controlla»; la ricerca del dato, poi, aspetta il suo clic.
test('in un sito delicato (accesso fatto) il dato non si cerca da solo: lo dice, e «Cerca il dato» lo trova', async ({ app, openTab, testServer }) => {
  await livelloPrivacy(app, 'delicate');
  const page = await apri(app, openTab, testServer, P_E);
  await app.evaluate(async (_e, u) => { await globalThis.SN_DELICATE.segnaCampi(u); }, page.url());
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  await page.waitForTimeout(4500);
  expect(await globale(app, '__ragionate'), 'mentre si scrive non parte niente').toEqual([]);
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).scegli('Controlla');
  await expect.poll(async () => (await globale(app, '__ragionate')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await expect(ocra(page, 'xx')).toHaveCount(1, { timeout: 5000 });
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando')).toHaveCount(0, { timeout: 5000 });
  expect(await globale(app, '__webChieste')).toEqual([]);
  // Il livello di privacy (#1586): la ricerca che la pagina non lascia partire da sola, e poi il clic che la chiede.
  await expect.poll(() => voceOggi(app, 'anticipo_privacy', 'segnaposto'), { timeout: 5000 }).toEqual({ saltato: 1 });
  expect(await voceOggi(app, 'correttore_segnaposto', 'da_solo')).toEqual({ cercato: 1, delicata: 1 });
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Su questa pagina non cerco da solo.', { timeout: 3000 });
  await menu.scegli('Cerca il dato');
  await expect(valore(page, '27')).toBeVisible({ timeout: 8000 });
  expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
  await expect.poll(() => voceOggi(app, 'anticipo_privacy', 'segnaposto'), { timeout: 5000 }).toEqual({ saltato: 1, chiesto: 1 });
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'su_richiesta'), { timeout: 5000 }).toEqual({ cercato: 1, trovato: 1 });
  // Ignorato, il valore trovato col clic è un rifiuto di quella ricerca.
  const sulValore = await tastoDestroSu(page, valore(page, '27'));
  await sulValore.scegli('Ignora');
  await expect(valore(page, '27')).toHaveCount(0, { timeout: 5000 });
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'su_richiesta'), { timeout: 5000 }).toEqual({ cercato: 1, trovato: 1, rifiutato: 1 });
});

test('fonti che non rispondono: «La ricerca non è riuscita» e «Cerca di nuovo», che tornata la rete trova il valore', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, P_E);
  await app.evaluate(() => {
    globalThis.__reteGiu = true;
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    for (const k of ['web', 'wikipedia']) {
      const f = F[k];
      F[k] = async (...a) => { if (globalThis.__reteGiu) throw new Error('fetch failed: ENOTFOUND'); return f(...a); };
    }
  });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  // Senza puntini non basta: le x della regola ci sono già prima che la rilettura chieda la ricerca (#2936).
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'da_solo'), { timeout: 8000 }).toEqual({ cercato: 1, fallito: 1 });
  await expect(ocra(page, 'xx')).toHaveCount(1, { timeout: 8000 });
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando')).toHaveCount(0, { timeout: 8000 });
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toContainText('La ricerca non è riuscita', { timeout: 3000 });
  await app.evaluate(() => { globalThis.__reteGiu = false; });
  await menu.scegli('Cerca di nuovo');
  await expect(valore(page, '27')).toBeVisible({ timeout: 8000 });
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'su_richiesta'), { timeout: 5000 }).toEqual({ cercato: 1, trovato: 1 });
  expect(await voceOggi(app, 'correttore_segnaposto', 'da_solo')).toEqual({ cercato: 1, fallito: 1 });
  expect(await voceOggi(app, 'anticipo_privacy', 'segnaposto'), 'una rete giù non è il costo della privacy').toBeNull();
});

// #3008 — il menu aperto sulle x della regola mentre la rilettura è in volo segue il segno: i puntini della ricerca, poi
// il valore con la fonte e «Apri la fonte»; se la ricerca fallisce, «Cerca di nuovo». Senza riaprirlo.
async function menuSulleXDellaRegola(app, openTab, testServer, { trattieniWeb = false, reteGiu = false } = {}) {
  const page = await apri(app, openTab, testServer, P_E);
  await app.evaluate((_e, { w, giu }) => {
    globalThis.__trattieniRagionato = true;
    globalThis.__trattieniWeb = w;
    globalThis.__reteGiu = giu;
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    for (const k of ['web', 'wikipedia']) {
      const f = F[k];
      F[k] = async (...a) => { if (globalThis.__reteGiu) throw new Error('fetch failed: ENOTFOUND'); return f(...a); };
    }
  }, { w: trattieniWeb, giu: reteGiu });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  await expect(ocra(page, 'xx')).toHaveCount(1, { timeout: 8000 });
  await expect.poll(() => app.evaluate(() => globalThis.__inAttesaRagionato.length), { timeout: 8000 }).toBe(1);
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Forse un dato da trovare.');
  await expect(menu.voce('Apri la fonte')).toHaveCount(0);
  await expect(menu.voce('Cerca di nuovo')).toHaveCount(0);
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  return { page, menu };
}

async function ilMenuSegueLaRicerca({ app, openTab, testServer }, foto) {
  const { page, menu } = await menuSulleXDellaRegola(app, openTab, testServer, { trattieniWeb: true });
  await expect(menu.locator('.sn-menu-correction-loading')).toHaveText(/Cerco il dato/, { timeout: 8000 });
  await app.evaluate(() => globalThis.__rilasciaWeb());
  await expect(menu.primaCorrezione).toHaveText(/27/, { timeout: 8000 });
  await expect(menu.locator('.sn-menu-segno')).toContainText('Fonte: borsa.example, 20 ottobre 2026');
  await expect(menu.voce('Apri la fonte')).toBeVisible();
  // Il valore di questo segno è la riga in cima: «Correggi tutti» non lo ripete.
  await expect(menu.voce('Correggi tutti')).toHaveCount(0);
  await superficieDelMenu(page).screenshot({ path: `tests/.shots/${foto}.png` });
  await menu.primaCorrezione.locator('.sn-menu-correction-main').click();
  await expect(page.locator('#ta')).toHaveValue('Google ha un p/e di soli 27, davvero basso. ');
}

test('il menu aperto sulle x della regola prima della rilettura mostra la ricerca, poi il valore e «Apri la fonte»', async ({ app, openTab, testServer }) => {
  await ilMenuSegueLaRicerca({ app, openTab, testServer }, 'correttore-segnaposti-menu-segue');
});


test('il menu aperto sulle x della regola prima della rilettura, con la ricerca fallita, offre «Cerca di nuovo» che trova il valore', async ({ app, openTab, testServer }) => {
  const { page, menu } = await menuSulleXDellaRegola(app, openTab, testServer, { reteGiu: true });
  await expect(menu.locator('.sn-menu-segno')).toContainText('La ricerca non è riuscita', { timeout: 8000 });
  await expect(menu.voce('Cerca di nuovo')).toHaveCount(1);
  await app.evaluate(() => { globalThis.__reteGiu = false; });
  await menu.scegli('Cerca di nuovo');
  await expect(valore(page, '27')).toBeVisible({ timeout: 8000 });
});

test('col web spento un dato di adesso si cerca solo su Wikipedia, e se non c\'è lo dice', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { web: false, ragionato: { 'p/e di soli xx': ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] } });
  await page.locator('#ta').click();
  await page.keyboard.type('Google ha un p/e di soli xx, davvero basso. ');
  await expect.poll(async () => (await globale(app, '__wikiChieste')).length, { timeout: 8000 }).toBe(1);
  expect(await globale(app, '__webChieste')).toEqual([]);
  expect((await globale(app, '__wikiChieste'))[0]).toEqual({ q: 'Alphabet P/E ratio', l: 'en' });
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Non ho trovato questo dato.', { timeout: 5000 });
  await expect(menu.voce('Ignora')).toBeVisible();
  await menu.voce('Ignora').click();
  await expect(ocra(page, 'xx')).toHaveCount(0);
});

// #1448.9: il testo del rapido è misurato sul banco e non parla delle x; se il modello le segna, l'errore non si vede.
test('un controllo rapido che segna le x come errore non mette l\'onda sui segnaposti, né un errore da correggere', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { '14xx': [COLOMBO, '[nel 17xx][nel 1789][La presa della Bastiglia, 14 luglio 1789][segnaposto]'] },
    rapido: ['[14xx][1492][anno scritto a metà][errore]', '[17xx][1789][anno scritto a metà][errore]'],
  });
  await page.locator('#ta').click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx e la Bastiglia l'hanno presa nel 17xx. ");
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore')).toHaveCount(2, { timeout: 8000 });
  await expect.poll(async () => (await globale(app, '__rapide')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(600);
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveCount(0);
  await expect(ocra(page, '14xx')).toHaveCount(1);
  const menu = await tastoDestroSu(page, ocra(page, '17xx'));
  await expect(menu.voce('Correggi tutti gli errori (2)')).toBeVisible();
  await menu.voce('Correggi tutti gli errori (2)').click();
  await expect(page.locator('#ta')).toHaveValue("l'America l'hanno scoperta nel 1492 e la Bastiglia l'hanno presa nel 1789. ");
});

// Le X maiuscole senza cifre il codice non le prende: il segnaposto lo riconosce solo la rilettura, e vale lo stesso.
test('le x di un segnaposto riconosciuto solo dalla rilettura non prendono l\'errore del controllo rapido', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { XX: ['[vinot XX scudetti][vinot 36 scudetti][Scudetti vinti dalla Juventus][segnaposto]'] },
    rapido: ['[XX][20][numero scritto a metà][errore]', '[vinot][vinto][refuso][errore]'],
  });
  await page.locator('#ta').click();
  await page.keyboard.type('la Juve ha vinot XX scudetti. ');
  await expect(valore(page, '36')).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => (await globale(app, '__rapide')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(600);
  // Protette sono le sole x: il refuso accanto, dentro il pezzo della rilettura, resta un errore.
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveText(['vinot']);
  const menu = await tastoDestroSu(page, ocra(page, 'XX'));
  await expect(menu.pannelli.first()).toContainText('36');
  await expect(menu.pannelli.first()).not.toContainText('numero scritto a metà');
});

test('«Correggi tutti gli errori» riempie i segnaposti che hanno un valore', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { '14xx': [COLOMBO, '[nel 17xx][nel 1789][La presa della Bastiglia, 14 luglio 1789][segnaposto]'] },
  });
  await page.locator('#ta').click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx e la Bastiglia l'hanno presa nel 17xx. ");
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore')).toHaveCount(2, { timeout: 8000 });
  const menu = await tastoDestroSu(page, ocra(page, '17xx'));
  await expect(menu.voce('Correggi tutti gli errori (2)')).toBeVisible();
  await menu.voce('Correggi tutti gli errori (2)').click();
  await expect(page.locator('#ta')).toHaveValue("l'America l'hanno scoperta nel 1492 e la Bastiglia l'hanno presa nel 1789. ");
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore')).toHaveCount(0);
});

test('con «Segnaposto» spento le x non hanno segni e il modello non riceve la richiesta', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { segnaposti: false, ragionato: { '14xx': [COLOMBO] } });
  await page.locator('#ta').click();
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  await expect.poll(async () => (await globale(app, '__ragionate')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await expect(segniDi(page, '.sn-spell-overlay .sn-suggerimento')).toHaveCount(0);
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore')).toHaveCount(0);
  expect((await globale(app, '__ragionate'))[0].prompt).not.toContain('segnaposto:');
});

test('coi suggerimenti spenti i segnaposti restano: il controllo parte solo dove ci sono delle x, e chiede solo di loro', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    suggerimenti: false,
    ragionato: { '14xx': [COLOMBO, '[ci vediamo][][Frase poco chiara][suggerimento]'] },
  });
  await page.locator('#ta').click();
  await page.keyboard.type('Ciao, ci vediamo domani. ');
  await page.waitForTimeout(1800);
  expect(await globale(app, '__ragionate')).toEqual([]);
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  await expect(valore(page, '1492')).toBeVisible({ timeout: 8000 });
  const [r] = await globale(app, '__ragionate');
  expect(r.prompt).toContain('1. segnaposto:');
  expect(r.prompt).not.toContain('contraddizione: il testo dice');
  await expect(ocra(page, 'ci vediamo')).toHaveCount(0);
});
