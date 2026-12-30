// #1448 — i segnaposti del correttore con modello e ricerca finti: «nel 14xx» mostra 1492 sopra le x e un clic lo mette;
// un dato di adesso passa dalla ricerca finta, col tasto destro che ne cita la fonte e la data, e non si ripaga a ogni
// ritocco della frase; spenti, niente. Nessuna chiamata esce.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi, stileDelSegno } from './helpers/segniDelCorrettore.mjs';
import { voceOggi } from './helpers/riquadriOggi.mjs';
import { livelloPrivacy } from './helpers/privacy.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:60px 20px 20px;font:16px sans-serif">
<main>
  <textarea id="ta" lang="it" style="display:block;width:760px;height:140px;font:22px sans-serif;padding:24px 8px 8px"></textarea>
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px sans-serif;border:1px solid #999;margin-top:40px;padding:24px 8px 8px"></div>
</main>
</body>`;

// `ragionato`: pezzo del testo nuovo → righe che il controllo ragionato finto risponde; `rapido`: le righe del controllo
// rapido finto, che sennò non trova niente; `estrai`: la riga del modello che legge le fonti, o una mappa domanda → riga;
// `fontiWeb`: le fonti della ricerca finta. Con `__trattieniWeb` e `__trattieniRagionato` le risposte aspettano.
async function apri(app, openTab, testServer, opz = {}) {
  await app.evaluate(async (_e, opz) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: opz.suggerimenti !== false },
      correttore: { modelloErrori: true, ripetizioni: true, pausaRagionatoMs: 1000, segnaposti: opz.segnaposti !== false, segnapostiWeb: opz.web !== false },
    });
    Object.assign(globalThis, {
      __ragionate: [], __rapide: [], __estrazioni: [], __webChieste: [], __wikiChieste: [], __ragionato: opz.ragionato || {},
      __trattieniWeb: false, __inAttesaWeb: [], __trattieniRagionato: false, __inAttesaRagionato: [], __reteGiu: false,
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
    const NESSUNO = '[][][][nessuno]';
    const finto = async ({ messages }) => {
      // Le regole del ragionato stanno nel system, il testo nel messaggio dell'utente (#1580).
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('Chi scrive ha messo delle x')) {
        globalThis.__estrazioni.push(t);
        if (typeof opz.estrai !== 'object') return fine(opz.estrai || NESSUNO);
        return fine((Object.entries(opz.estrai).find(([domanda]) => t.includes(domanda)) || [])[1] || NESSUNO);
      }
      if (sistema.includes('Sei il controllo rapido')) {
        globalThis.__rapide.push(t);
        return fine((opz.rapido || []).join('\n') || 'NIENTE');
      }
      if (sistema.includes('proponi SUGGERIMENTI')) {
        const nuovo = busta(t, 'TESTO DA RILEGGERE:\n');
        globalThis.__ragionate.push({ nuovo, prompt: `${sistema}\n${t}` });
        if (globalThis.__trattieniRagionato) await new Promise((r) => globalThis.__inAttesaRagionato.push(r));
        const out = Object.entries(globalThis.__ragionato).filter(([p]) => nuovo.includes(p)).flatMap(([, righe]) => righe);
        return fine(out.join('\n') || NESSUNO);
      }
      return fine(NESSUNO);
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    const giu = () => { if (globalThis.__reteGiu) throw new Error('fetch failed: ENOTFOUND'); };
    F.wikipedia = async (q, l) => { giu(); globalThis.__wikiChieste.push({ q, l }); return []; };
    F.web = async (q) => {
      giu();
      globalThis.__webChieste.push(q);
      if (globalThis.__trattieniWeb) await new Promise((r) => globalThis.__inAttesaWeb.push(r));
      if (opz.webLento) await new Promise((ok) => setTimeout(ok, 2000));
      // Le fonti di una ricerca dicono solo il suo dato: `risultati per` è ciò che una mappa `estrai` riconosce.
      return opz.fontiWeb || [{ titolo: 'Dati', sito: 'dati.example', url: 'https://dati.example/x', data: '', testo: `risultati per ${q}.` }];
    };
  }, opz);
  const page = await testServer.openReady(openTab, opz.html || PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

const ocra = (page, testo) => segniDi(page, '.sn-spell-overlay .sn-suggerimento', { hasText: testo });
const valore = (page, testo) => segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: testo });
const valori = (page) => segniDi(page, '.sn-spell-valori .sn-spell-valore');
const cercando = (page) => segniDi(page, '.sn-spell-valori .sn-spell-valore.sn-cercando');
const pronti = (page) => segniDi(page, '.sn-spell-valori .sn-spell-valore:not(.sn-cercando)');
const globale = (app, nome) => app.evaluate((_e, n) => globalThis[n], nome);
// Un campo modificabile scrive lo spazio in fondo come spazio unificatore.
const testoDi = (page, campo) => page.locator(campo).evaluate((el) => (el.tagName === 'TEXTAREA' ? el.value : el.textContent).replace(/\u00a0/g, ' '));

async function tastoDestroSu(page, loc) {
  const b = await riquadroDelSegno(loc);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  await expect(menuDi(page).pannelli.first()).toBeVisible({ timeout: 5000 });
  return menuDi(page);
}
async function scrivi(page, testo, campo = '#ta') {
  await page.locator(campo).click();
  await page.keyboard.type(testo);
}
async function sostituisci(page, vecchio, nuovo) {
  const ta = page.locator('#ta');
  const i = (await ta.inputValue()).indexOf(vecchio);
  await ta.evaluate((e, [a, b]) => e.setSelectionRange(a, b), [i, i + vecchio.length]);
  await page.keyboard.type(nuovo);
  await page.keyboard.press('End');
}

const COLOMBO = '[nel 14xx][nel 1492][Cristoforo Colombo sbarcò in America il 12 ottobre 1492][segnaposto]';
const BASTIGLIA = '[nel 17xx][nel 1789][La presa della Bastiglia, 14 luglio 1789][segnaposto]';
const CHIEDI_PE = '[di soli xx][][Alphabet P/E ratio][cerca][web]';
const P_E = {
  ragionato: { 'p/e di soli xx': [CHIEDI_PE] },
  fontiWeb: [{ titolo: 'Alphabet PE ratio', sito: 'borsa.example', url: 'https://borsa.example/goog', data: '', testo: 'Alphabet (GOOG) P/E ratio: 27.1 as of October 20, 2026' }],
  estrai: '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]',
};
const FRASE_PE = 'Google ha un p/e di soli xx, davvero basso. ';

test('«nel 14xx»: 1492 compare sopra le x, il suo tasto destro incolla al cursore e un clic lo mette, in una casella e in un campo ricco', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  for (const campo of ['#ta', '#ce']) {
    const page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] } });
    await scrivi(page, "l'America l'hanno scoperta nel 14xx. ", campo);
    const v = valore(page, '1492');
    await expect(v, campo).toBeVisible({ timeout: 8000 });
    const [segno, sopra] = [await riquadroDelSegno(ocra(page, '14xx')), await v.boundingBox()];
    expect(sopra.y + sopra.height, `${campo}: sopra le x`).toBeLessThanOrEqual(segno.y + 2);
    // Su un sito il valore ha solo famiglie generiche: da quali pezzi di un font chiamato per nome carica il browser, il
    // sito saprebbe quali cifre ha disegnato Filo (#2299).
    expect((await stileDelSegno(v, ['font-family']))['font-family']).toBe('system-ui, sans-serif');

    // #3436 — il valore sta sopra il campo, fuori da lui: il suo menu offre Incolla e scrive dove stava il cursore.
    await app.evaluate(({ clipboard }) => clipboard.writeText('Pare.'));
    const menu = await tastoDestroSu(page, v);
    await expect(menu.primaCorrezione).toHaveText(/1492/);
    await menu.incolla.click();
    await expect.poll(() => testoDi(page, campo)).toBe("l'America l'hanno scoperta nel 14xx. Pare.");

    await v.click();
    await expect.poll(() => testoDi(page, campo)).toBe("l'America l'hanno scoperta nel 1492. Pare.");
    await expect(valori(page)).toHaveCount(0);
    await expect(ocra(page, '14xx')).toHaveCount(0);
    // Il campo ha ancora il fuoco: si continua a scrivere dove si era.
    await page.keyboard.type(' Bene');
    await expect.poll(() => testoDi(page, campo)).toBe("l'America l'hanno scoperta nel 1492. Pare. Bene");
    await page.close();
  }
});

// #1448.12: un collegamento attaccato sopra campi senza margine, dove il valore sopra le x della prima riga cadrebbe.
const SENZA_MARGINE = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:60px 20px;font:14px sans-serif">
<a id="lnk" href="#cliccato" style="display:block;width:760px;height:30px">Rispondi a tutti</a>
<textarea id="ta" lang="it" style="display:block;width:760px;height:100px;font:16px sans-serif;padding:2px;margin:0"></textarea>
<a id="lnk2" href="#cliccato2" style="display:block;width:760px;height:30px;margin-top:20px">Inoltra</a>
<div id="ce" contenteditable="true" lang="it" style="width:760px;font:16px sans-serif;padding:2px;border:1px solid #999"></div></body>`;

test('il valore non ruba il clic al testo che copre né al collegamento sopra il campo; dalle x il puntatore ci sale e lo mette', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const centro = (b) => [b.x + b.width / 2, b.y + b.height / 2];
  // Dalle x il puntatore va sul valore, che si è svegliato: un clic lo mette.
  const metti = async (page, v) => {
    await page.mouse.move(...centro(await riquadroDelSegno(ocra(page, '14xx'))));
    if (await v.evaluate((el) => el.classList.contains('sn-sopra-testo'))) await expect(v).toHaveClass(/sn-sveglio/);
    const b = await v.boundingBox();
    await page.mouse.move(...centro(b), { steps: 4 });
    await page.mouse.click(...centro(b));
  };

  // Sopra le parole della riga prima.
  const riga1 = 'Ieri sera a cena parlavamo di storia con gli amici di sempre, e ricordavo che ';
  const lungo = `${riga1}l'America l'hanno scoperta nel 14xx, e allora abbiamo cominciato a discutere di chi ci fosse arrivato davvero per primo. `;
  let page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] } });
  await scrivi(page, lungo);
  let v = valore(page, '1492');
  await expect(v).toBeVisible({ timeout: 8000 });
  const b = await v.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y - 30);
  await page.mouse.click(...centro(b));
  await expect.poll(() => page.locator('#ta').evaluate((el) => el.selectionStart), { message: 'il cursore va nella parola coperta' }).toBeLessThan(riga1.length);
  await expect(page.locator('#ta')).toHaveValue(lungo);
  await metti(page, v);
  await expect(page.locator('#ta')).toHaveValue(lungo.replace('14xx', '1492'));
  await page.close();

  // Sulla prima riga di un campo senza margine sta dentro il campo, e in un campo alto una riga accanto alle x (#1690).
  const corto = "l'America l'hanno scoperta nel 14xx, e allora abbiamo discusso. ";
  page = await apri(app, openTab, testServer, { ragionato: { '14xx': [COLOMBO] }, html: SENZA_MARGINE });
  for (const [campo, hash] of [['#ta', '#cliccato'], ['#ce', '#cliccato2']]) {
    await scrivi(page, corto, campo);
    v = valore(page, '1492');
    await expect(v, campo).toBeVisible({ timeout: 8000 });
    const [x, dentro, c] = [await riquadroDelSegno(ocra(page, '14xx')), await v.boundingBox(), await page.locator(campo).boundingBox()];
    expect(dentro.y, `${campo}: dentro il campo`).toBeGreaterThanOrEqual(c.y);
    expect(dentro.y + dentro.height, `${campo}: dentro il campo`).toBeLessThanOrEqual(c.y + c.height);
    await page.mouse.move(...centro(x));
    await page.mouse.move(x.x + x.width / 2, c.y - 6, { steps: 6 });
    await page.mouse.click(x.x + x.width / 2, c.y - 6);
    await expect.poll(() => page.evaluate(() => location.hash), { message: `${campo}: il clic è del collegamento` }).toBe(hash);
    expect(await testoDi(page, campo)).toBe(corto);
    await page.locator(campo).focus();
    await metti(page, v);
    await expect.poll(() => testoDi(page, campo)).toBe(corto.replace('14xx', '1492'));
  }
});

test('un dato di adesso passa dalla ricerca: il menu aperto sulle x la segue fino al valore con fonte e data, che si mette; la domanda non esce coi contatori', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, P_E);
  await app.evaluate(() => { globalThis.__trattieniRagionato = true; globalThis.__trattieniWeb = true; });
  await scrivi(page, FRASE_PE);
  await expect(ocra(page, 'xx')).toHaveCount(1, { timeout: 8000 });
  await expect.poll(() => app.evaluate(() => globalThis.__inAttesaRagionato.length), { timeout: 8000 }).toBe(1);
  // #3008 — aperto mentre la rilettura è in volo, il menu segue il segno senza riaprirlo.
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.voce('Apri la fonte')).toHaveCount(0);
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  await expect(menu.locator('.sn-menu-correction-loading')).toHaveText(/Cerco il dato/, { timeout: 8000 });
  await expect(cercando(page)).toBeVisible();
  await app.evaluate(() => globalThis.__rilasciaWeb());
  await expect(menu.primaCorrezione).toHaveText(/27/, { timeout: 8000 });
  await expect(menu.locator('.sn-menu-segno')).toContainText('Fonte: borsa.example, 20 ottobre 2026');
  await expect(menu.voce('Apri la fonte')).toBeVisible();
  await page.keyboard.press('Escape');

  expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
  const [estrazione] = await globale(app, '__estrazioni');
  expect(estrazione).toContain('Alphabet (GOOG) P/E ratio: 27.1');
  expect(estrazione).toContain(FRASE_PE.trim());

  // #1642 — il passaggio del mouse dice le stesse cose del tasto destro.
  await page.mouse.move(5, 5);
  const v = await riquadroDelSegno(valore(page, '27'));
  await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2, { steps: 3 });
  const tip = page.locator('[data-sn-fumetto] .tip');
  await expect(tip).toBeVisible({ timeout: 3000 });
  await expect(tip).toContainText('Rapporto prezzo/utili di Alphabet');
  await expect(tip).toContainText('Fonte: borsa.example, 20 ottobre 2026');

  const sulValore = await tastoDestroSu(page, valore(page, '27'));
  await sulValore.primaCorrezione.locator('.sn-menu-correction-main').click();
  await expect(page.locator('#ta')).toHaveValue(FRASE_PE.replace('xx', '27'));
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'da_solo'), { timeout: 5000 }).toEqual({ cercato: 1, trovato: 1, riempito: 1 });
  const disco = await app.evaluate(async () => JSON.stringify(await globalThis.SN_CONTATORI_MAIN.letto()));
  for (const x of ['Alphabet', 'p/e', 'borsa']) expect(disco, 'la domanda, il valore e la fonte non escono').not.toContain(x);
});

test('fonti che non rispondono: «Cerca di nuovo», che tornata la rete trova il valore; col web spento si cerca solo su Wikipedia', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  let page = await apri(app, openTab, testServer, P_E);
  await app.evaluate(() => { globalThis.__reteGiu = true; });
  await scrivi(page, FRASE_PE);
  // Senza puntini non basta: le x della regola ci sono già prima che la rilettura chieda la ricerca (#2936).
  await expect.poll(() => voceOggi(app, 'correttore_segnaposto', 'da_solo'), { timeout: 8000 }).toEqual({ cercato: 1, fallito: 1 });
  let menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toContainText('La ricerca non è riuscita', { timeout: 3000 });
  await app.evaluate(() => { globalThis.__reteGiu = false; });
  await menu.scegli('Cerca di nuovo');
  await expect(valore(page, '27')).toBeVisible({ timeout: 8000 });
  await page.close();

  page = await apri(app, openTab, testServer, { web: false, ragionato: P_E.ragionato });
  await scrivi(page, FRASE_PE);
  await expect.poll(() => globale(app, '__wikiChieste'), { timeout: 8000 }).toEqual([{ q: 'Alphabet P/E ratio', l: 'en' }]);
  expect(await globale(app, '__webChieste')).toEqual([]);
  menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Non ho trovato questo dato.', { timeout: 5000 });
  await menu.scegli('Ignora');
  await expect(ocra(page, 'xx')).toHaveCount(0);
});

// Ogni ricerca si paga. La frase cresce, un refuso si corregge, il modello la rilegge con altre parole o tace: il dato è
// lo stesso, il valore resta e non si ricerca. Una ricerca vera dura secondi: qui due, così i puntini di una seconda si vedono.
test('trovato un dato, la frase ritoccata altrove o riletta con altre parole non lo ricerca', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const ALTRE_PAROLE = '[di soli xx][][Google P/E ratio][cerca][web]';
  // [scritto, com'è chiesto il dato, il ritocco, la frase riletta, cosa ne dice il modello]. Frasi diverse: una già
  // riletta non torna al modello.
  const righe = [
    ['Google ha un p/e di soli xx, ', 'soli xx,', (p) => p.keyboard.type('davvero basso per una azienda così. '), 'davvero basso', ALTRE_PAROLE],
    ['Gogle ha un p/e di soli xx, davvero basso. ', 'Gogle ha', (p) => sostituisci(p, 'Gogle', 'Google'), 'Google ha', null],
    ['Google a un p/e di soli xx, molto basso oggi. ', 'Google a un', (p) => sostituisci(p, ' a ', ' ha '), 'Google ha un', ALTRE_PAROLE],
  ];
  for (const [scritto, prima, ritocco, dopo, riga] of righe) {
    const page = await apri(app, openTab, testServer, { ...P_E, ragionato: { [prima]: [CHIEDI_PE] }, webLento: true });
    await scrivi(page, scritto);
    await expect(pronti(page), scritto).toHaveText(['27'], { timeout: 10000 });
    await app.evaluate((_e, r) => { globalThis.__ragionato = r; }, riga ? { [dopo]: [riga] } : {});
    await ritocco(page);
    await expect.poll(async () => (await globale(app, '__ragionate')).some((r) => r.nuovo.includes(dopo)), { timeout: 8000 }).toBe(true);
    for (const fine = Date.now() + 3000; Date.now() < fine;) {
      expect(await cercando(page).count(), `${scritto}: il valore è tornato ai puntini`).toBe(0);
      await expect(valore(page, '27'), scritto).toHaveCount(1);
      await page.waitForTimeout(200);
    }
    expect(await globale(app, '__webChieste'), scritto).toEqual(['Alphabet P/E ratio']);
    await page.close();
  }
});

// Quello che il dato descrive può stare dopo le x: cambiarlo cambia il dato, e il valore vecchio non resta.
test('due dati nella stessa frase o in due frasi uguali hanno ciascuno il suo valore; cambiato il soggetto, il valore è quello nuovo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  let page = await apri(app, openTab, testServer, {
    ragionato: {
      'Nasdaq aveva': [CHIEDI_PE, '[media un p/e di xx][][Nasdaq dot-com average P/E][cerca][web]'],
      'abitanti a Roma': ['[xx abitanti a Roma][][Popolazione di Roma][cerca][web]'],
      'abitanti a Milano': ['[xx abitanti a Milano][][Popolazione di Milano][cerca][web]'],
    },
    estrai: {
      'risultati per Alphabet P/E ratio': '[27][P/E di Alphabet][1][20 ottobre 2026]',
      'risultati per Nasdaq dot-com': '[175][P/E medio del Nasdaq nel 2000][1][marzo 2000]',
      'risultati per Popolazione di Roma': '[2750000][Abitanti di Roma][1][2025]',
      'risultati per Popolazione di Milano': '[1370000][Abitanti di Milano][1][2025]',
    },
  });
  const ta = page.locator('#ta');
  await scrivi(page, 'Google ha un p/e di soli xx, mentre al picco delle dot-com il Nasdaq aveva in media un p/e di xx. ');
  await expect.poll(async () => (await pronti(page).allTextContents()).sort(), { timeout: 10000 }).toEqual(['175', '27']);
  await (await tastoDestroSu(page, ocra(page, 'xx').last())).voce('Correggi tutti gli errori (2)').click();
  await expect(ta).toHaveValue('Google ha un p/e di soli 27, mentre al picco delle dot-com il Nasdaq aveva in media un p/e di 175. ');

  await ta.fill('');
  await scrivi(page, 'Ci sono xx abitanti a Roma. ');
  await expect(pronti(page)).toHaveText(['2750000'], { timeout: 10000 });
  await page.keyboard.type('Ci sono xx abitanti a Milano. ');
  await expect.poll(async () => (await pronti(page).allTextContents()).sort(), { timeout: 10000 }).toEqual(['1370000', '2750000']);
  await ta.fill('');
  await scrivi(page, 'Ci sono xx abitanti a Roma. ');
  await expect(pronti(page)).toHaveText(['2750000'], { timeout: 10000 });
  await sostituisci(page, 'Roma', 'Milano');
  await expect(pronti(page)).toHaveText(['1370000'], { timeout: 10000 });
  await page.close();

  // Un dato precisato dopo la pausa rilegge prima le fonti già lette, e non ripaga la ricerca se il dato c'è.
  const PICCO = '[un p/e di xx][][Nasdaq average P/E at the 2000 dot-com peak][cerca][web]';
  page = await apri(app, openTab, testServer, {
    ragionato: { 'p/e di xx': ['[un p/e di xx][][Nasdaq average P/E ratio][cerca][web]'] },
    estrai: { 'dot-com peak': '[175][P/E medio del Nasdaq al picco del 2000][1][marzo 2000]', 'Nasdaq average P/E ratio': '[31][P/E medio del Nasdaq oggi][1][20 ottobre 2026]' },
  });
  await scrivi(page, 'Il Nasdaq aveva in media un p/e di xx');
  await expect(pronti(page)).toHaveText(['31'], { timeout: 10000 });
  await app.evaluate((_e, r) => { globalThis.__ragionato = { 'dot-com': [r] }; }, PICCO);
  await page.keyboard.type(' al picco delle dot-com. ');
  await expect(pronti(page)).toHaveText(['175'], { timeout: 10000 });
  expect(await globale(app, '__webChieste')).toEqual(['Nasdaq average P/E ratio']);
});

// #1589 — a «Chiedi sulle delicate» anche il controllo aspetta «Controlla»; la ricerca del dato, poi, aspetta il suo clic.
test('in un sito delicato (accesso fatto) il dato non si cerca da solo: lo dice, e «Cerca il dato» lo trova', async ({ app, openTab, testServer }) => {
  await livelloPrivacy(app, 'delicate');
  const page = await apri(app, openTab, testServer, P_E);
  await app.evaluate(async (_e, u) => { await globalThis.SN_DELICATE.segnaCampi(u); }, page.url());
  await scrivi(page, FRASE_PE);
  await page.waitForTimeout(4500);
  expect(await globale(app, '__ragionate'), 'mentre si scrive non parte niente').toEqual([]);
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).scegli('Controlla');
  // Il livello di privacy (#1586): la ricerca che la pagina non lascia partire da sola.
  await expect.poll(() => voceOggi(app, 'anticipo_privacy', 'segnaposto'), { timeout: 10000 }).toEqual({ saltato: 1 });
  await expect(cercando(page)).toHaveCount(0, { timeout: 5000 });
  expect(await globale(app, '__webChieste')).toEqual([]);
  const menu = await tastoDestroSu(page, ocra(page, 'xx'));
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Su questa pagina non cerco da solo.', { timeout: 3000 });
  await menu.scegli('Cerca il dato');
  await expect(valore(page, '27')).toBeVisible({ timeout: 8000 });
  expect(await globale(app, '__webChieste')).toEqual(['Alphabet P/E ratio']);
});

// #1448.9: il testo del rapido è misurato sul banco e non parla delle x; se il modello le segna, l'errore non si vede.
test('un controllo rapido che segna le x come errore non mette l\'onda sui segnaposti, nemmeno su quelli che riconosce solo la rilettura', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, {
    ragionato: { '14xx': [COLOMBO, BASTIGLIA], XX: ['[vinot XX scudetti][vinot 36 scudetti][Scudetti vinti dalla Juventus][segnaposto]'] },
    rapido: ['[14xx][1492][anno scritto a metà][errore]', '[17xx][1789][anno scritto a metà][errore]', '[XX][20][numero scritto a metà][errore]', '[vinot][vinto][refuso][errore]'],
  });
  const rapidoPassato = async () => {
    await expect.poll(async () => (await globale(app, '__rapide')).length, { timeout: 8000 }).toBeGreaterThan(0);
    await page.waitForTimeout(600);
  };
  await scrivi(page, "l'America l'hanno scoperta nel 14xx e la Bastiglia l'hanno presa nel 17xx. ");
  await expect(valori(page)).toHaveCount(2, { timeout: 8000 });
  await rapidoPassato();
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveCount(0);
  await expect(ocra(page, '14xx')).toHaveCount(1);
  await page.locator('#ta').fill('');
  await app.evaluate(() => { globalThis.__rapide = []; });

  await scrivi(page, 'la Juve ha vinot XX scudetti. ');
  await expect(valore(page, '36')).toBeVisible({ timeout: 8000 });
  await rapidoPassato();
  // Protette sono le sole x: il refuso accanto, dentro il pezzo della rilettura, resta un errore.
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveText(['vinot']);
});

test('con «Segnaposto» spento le x non hanno segni e il modello non riceve la richiesta; coi soli suggerimenti spenti il controllo parte solo dove ci sono delle x', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  let page = await apri(app, openTab, testServer, { segnaposti: false, ragionato: { '14xx': [COLOMBO] } });
  await scrivi(page, "l'America l'hanno scoperta nel 14xx. ");
  await expect.poll(async () => (await globale(app, '__ragionate')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await expect(segniDi(page, '.sn-spell-overlay .sn-suggerimento')).toHaveCount(0);
  await expect(valori(page)).toHaveCount(0);
  expect((await globale(app, '__ragionate'))[0].prompt).not.toContain('segnaposto:');
  await page.close();

  page = await apri(app, openTab, testServer, { suggerimenti: false, ragionato: { '14xx': [COLOMBO, '[ci vediamo][][Frase poco chiara][suggerimento]'] } });
  await scrivi(page, 'Ciao, ci vediamo domani. ');
  await page.waitForTimeout(1800);
  expect(await globale(app, '__ragionate')).toEqual([]);
  await page.keyboard.type("l'America l'hanno scoperta nel 14xx. ");
  await expect(valore(page, '1492')).toBeVisible({ timeout: 8000 });
  const [r] = await globale(app, '__ragionate');
  expect(r.prompt).toContain('1. segnaposto:');
  expect(r.prompt).not.toContain('contraddizione: il testo dice');
  await expect(ocra(page, 'ci vediamo')).toHaveCount(0);
});
