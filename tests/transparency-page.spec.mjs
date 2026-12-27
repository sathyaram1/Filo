// Pagina di trasparenza dentro Filo (filo://transparency/).
//
// Cosa deve reggere davvero, e che gli unit test non vedono perché lì non c'è
// un DOM vero:
//   1. la pagina carica e mostra il documento, con le fonti numerate in fondo;
//   2. il documento sta nella QUERY (?doc=), non in un pannello: è ciò che rende
//      linkabile un punto preciso, che è l'uso principale di queste pagine;
//   3. le glosse del glossario compaiono in corsivo e il riquadro si apre al
//      clic (il percorso che funziona anche al tocco, dove l'hover non esiste);
//   4. i link alle fonti NON portano via la pagina interna: aprono una scheda.
//
// Tolta la feature, ognuno di questi assert diventa rosso: senza il generatore
// non c'è nessun #fonte-1, senza il runtime non c'è nessun .sn-gloss.

import { test, expect } from './fixtures/electron.mjs';
import { serviSiti } from './helpers/reteChiusa.mjs';

const URL = 'filo://transparency/transparency.html';

test('mostra il documento con le fonti numerate in fondo', async ({ openTab }) => {
  const page = await openTab(URL);

  await expect(page.locator('h1')).toHaveText('Politica sui modelli');
  await expect(page.locator('#meta')).toContainText('Ultima revisione');

  // Il corpo del documento è arrivato (non una pagina vuota).
  await expect(page.locator('#doc-body h2').first()).toBeVisible();

  // Le fonti: elenco in fondo + riferimenti in apice nel testo che ci puntano.
  const fonti = page.locator('.sn-fonti-list li');
  expect(await fonti.count()).toBeGreaterThan(10);
  const refs = page.locator('.sn-ref a');
  expect(await refs.count()).toBeGreaterThan(10);

  // Ogni riferimento del testo punta a un'ancora che esiste davvero: un numero
  // che non porta alla sua fonte è peggio che non averlo.
  const hrefs = await refs.evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  for (const href of new Set(hrefs)) {
    await expect(page.locator(href)).toHaveCount(1);
  }
});

test('il documento sta nell\'indirizzo, e un\'ancora porta al punto giusto', async ({ app, openTab }) => {
  const nonScritte = await app.evaluate(() => globalThis.SN_TRANSPARENCY.NAV
    .filter((n) => !globalThis.SN_TRANSPARENCY.ids().includes(n.id)).length);
  const page = await openTab(URL + '?doc=models#i-punti-deboli');

  await expect(page.locator('h1')).toHaveText('Politica sui modelli');
  // L'ancora esiste e la vista ci è arrivata sopra: se il salto non avvenisse
  // (contenuto iniettato dopo il load) resteremmo in cima alla pagina.
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);

  // La voce attiva della navigazione è quella del documento aperto, e le aree
  // non ancora scritte restano visibili e spente.
  await expect(page.locator('.sn-nav-item.is-active')).toHaveText('Modelli');
  expect(await page.locator('.sn-nav-item.is-soon').count()).toBe(nonScritte);
});

// #951 — Privacy e Sicurezza erano «non ancora scritte»: dalla barra si arriva al documento vero, con le sue sezioni.
for (const { id, voce, sezione, frase } of [
  { id: 'privacy', voce: 'Privacy', sezione: 'Ai fornitori dei modelli', frase: 'hello@filo.red' },
  { id: 'privacy-completa', voce: 'Privacy, tutti i dettagli', sezione: 'Cosa resta sul tuo computer', frase: 'Safe Browsing' },
  { id: 'security', voce: 'Sicurezza', sezione: 'Da dove viene il file che hai scaricato', frase: 'SHA-256' },
]) {
  test(`la voce ${voce} della barra apre il suo documento, non il segnaposto`, async ({ openTab }) => {
    const page = await openTab(URL);
    await expect(page.locator('#title')).toHaveText('Politica sui modelli');
    const link = page.locator(`#nav a[href="?doc=${id}"]`);
    await expect(link).not.toHaveClass(/is-soon/);
    await link.click();

    await expect(page.locator('#title')).toHaveText(voce);
    await expect(page.locator('#subtitle')).not.toContainText('non è ancora scritta');
    await expect(page.locator('.sn-nav-item.is-active')).toHaveText(voce);
    await expect(page.locator('#doc-body h2', { hasText: sezione })).toHaveCount(1);
    await expect(page.locator('#doc-body h2', { hasText: 'I punti deboli' })).toHaveCount(1);
    await expect(page.locator('#doc-body')).toContainText(frase);
    // La Privacy breve è prosa: l'unico elenco è quello delle fonti.
    expect(await page.locator('#doc-body li').count()).toBeGreaterThan(id === 'privacy' ? 0 : 5);
    await page.screenshot({ path: `tests/.shots/trasparenza-${id}.png`, fullPage: false });
  });
}

// #3273 — Il classificatore della corsia veloce è di Perplexity, e la pagina ne prende il nome dal modello in uso.
const corsiaCon = (app, modello) => app.evaluate(async (_e, modello) => {
  const C = globalThis.SN_CONST;
  await globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
    models: { [C.ACTIONS.FILO_CHAT_CORSIA]: modello ? 'decisore' : '' },
    modelRegistry: modello ? { decisore: { label: 'Decisore', provider: 'openrouter', model: modello } } : {},
  });
}, modello);

test('Politica sui modelli e Privacy: il classificatore della chat è di Perplexity, non più Jev', async ({ app, openTab }) => {
  const modelli = await openTab(`${URL}?doc=models`);
  const voce = modelli.locator('#doc-body p', { hasText: 'Perplexity (pplx-decider), da dicembre 2026, in via provvisoria.' });
  await expect(voce).toHaveCount(1);
  await expect(voce).toContainText('Da rivedere a marzo 2027.');
  expect(await voce.locator('.sn-ref a').count(), 'le quattro fonti').toBe(4);
  const jev = modelli.locator('#doc-body p', { hasText: 'Jev (TypeSafe), da settembre 2026' });
  await expect(jev).toContainText('ricerca fra i feedback');
  await expect(jev).not.toContainText('corsia');
  await voce.scrollIntoViewIfNeeded();
  await modelli.screenshot({ path: 'tests/.shots/trasparenza-modelli-perplexity.png' });

  for (const modello of ['', 'perplexity/pplx-decider-v1.2']) {
    await corsiaCon(app, modello);
    const privacy = await openTab(`${URL}?doc=privacy-completa`);
    const punto = privacy.locator('#doc-body li', { has: privacy.locator('[data-corsia-nome]') });
    await expect(punto).toHaveCount(1);
    await expect(punto).toContainText('il modello di decisione di Perplexity');
    await expect(privacy.locator('#doc-body')).not.toContainText('Jev');
    await punto.scrollIntoViewIfNeeded();
    await privacy.screenshot({ path: 'tests/.shots/trasparenza-privacy-corsia.png' });
  }
});

test('Privacy: cambiato il classificatore, la pagina dice quello in uso, come testo', async ({ app, openTab }) => {
  await corsiaCon(app, 'typesafe/jev-1.14');
  const page = await openTab(`${URL}?doc=privacy-completa`);
  await expect(page.locator('[data-corsia-nome]')).toHaveText('il modello jev-1.14 di TypeSafe');
  await corsiaCon(app, 'acme/<img src=x onerror=window.__preso=1>');
  await page.reload();
  await expect(page.locator('[data-corsia-nome]')).toContainText('<img');
  expect(await page.locator('[data-corsia-nome] img').count()).toBe(0);
  expect(await page.evaluate(() => window.__preso)).toBeUndefined();
});

// #1483 — La Privacy breve rimanda alla completa e alla politica sui modelli con link fra documenti.
test('i link della Privacy breve aprono la pagina completa e la politica sui modelli', async ({ openTab }) => {
  const page = await openTab(URL + '?doc=privacy');
  await expect(page.locator('#title')).toHaveText('Privacy');
  await expect(page.locator('#nav a')).toContainText(['Privacy', 'Privacy, tutti i dettagli']);

  await page.locator('#doc-body a', { hasText: 'Tutti i dettagli' }).click();
  await expect(page.locator('#title')).toHaveText('Privacy, tutti i dettagli');
  await expect(page.locator('#subtitle')).toHaveText('Ogni funzione, cosa manda, quando e a chi.');
  await expect(page.locator('.sn-nav-item.is-active')).toHaveText('Privacy, tutti i dettagli');
  await expect(page.locator('#doc-body h2', { hasText: 'Quanto parte da solo' })).toHaveCount(1);
  expect(new globalThis.URL(page.url()).searchParams.get('doc')).toBe('privacy-completa');

  await page.goBack();
  await expect(page.locator('#title')).toHaveText('Privacy');
  await page.locator('#doc-body a', { hasText: 'politica sui modelli' }).click();
  await expect(page.locator('#title')).toHaveText('Politica sui modelli');
  await expect(page.locator('.sn-nav-item.is-active')).toHaveText('Modelli');
});

test('nella Privacy breve le parole difficili hanno la loro glossa, alla prima volta che compaiono', async ({ openTab }) => {
  const page = await openTab(URL + '?doc=privacy');
  const alpha = page.locator('#doc-body .sn-gloss', { hasText: 'alpha' });
  await expect(alpha).toHaveCount(1);
  await alpha.hover();
  await expect(page.locator('#gloss-pop')).toBeVisible();
  await expect(page.locator('#gloss-pop')).toContainText('La prima fase di prova');

  const glosse = await page.locator('#doc-body .sn-gloss').evaluateAll((els) => els.map((e) => ({
    parola: e.textContent, prima: (e.previousSibling && e.previousSibling.textContent || '').slice(-30),
  })));
  const di = (parola) => glosse.find((g) => g.parola.toLowerCase() === parola.toLowerCase());
  for (const parola of ['modelli di intelligenza artificiale', 'fornitori dei modelli', 'crediti di Filo', 'server', 'Aiuto', 'memorie', 'incognito', 'Tavily', 'link accorciato', 'OpenRouter']) {
    expect(di(parola), `manca la glossa di «${parola}»`).toBeTruthy();
  }
  // La prima occorrenza nell'ordine di lettura, anche quando nello stesso paragrafo c'è una chiave più lunga.
  expect(di('server').prima).toMatch(/Il primo è il $/);
  await page.screenshot({ path: 'tests/.shots/trasparenza-privacy-glossa.png', fullPage: false });
});

for (const tema of ['light', 'dark']) {
  test(`i comandi per controllare il file scaricato si leggono come codice sul tema ${tema}`, async ({ openTab }) => {
    const page = await openTab(`${URL}?doc=security#da-dove-viene-il-file-che-hai-scaricato`);
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    const codici = page.locator('#doc-body code');
    await expect(codici).toHaveCount(3);
    await expect(codici.first()).toHaveText('certutil -hashfile Filo-Setup.exe SHA256');
    expect(await page.locator('#doc-body code .sn-gloss').count()).toBe(0);
    const contrasto = await codici.first().evaluate((el) => {
      const rgb = (s) => (String(s).match(/rgba?\(([^)]+)\)/) || [0, '0,0,0'])[1].split(',').slice(0, 3).map(parseFloat);
      const lum = (c) => {
        const l = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
      };
      let sfondo = null;
      for (let n = el; n && !sfondo; n = n.parentElement) {
        const b = getComputedStyle(n).backgroundColor;
        if (b && !/rgba\([^)]*,\s*0\)|transparent/.test(b)) sfondo = rgb(b);
      }
      sfondo = sfondo || rgb(getComputedStyle(document.documentElement).backgroundColor);
      const [x, y] = [lum(rgb(getComputedStyle(el).color)), lum(sfondo)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    });
    expect(contrasto, `contrasto ${contrasto.toFixed(2)}:1 sul tema ${tema}`).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: `tests/.shots/trasparenza-security-comandi-${tema}.png`, fullPage: false });
  });
}

test('le glosse sono in corsivo e si aprono al clic (non solo al passaggio del mouse)', async ({ openTab }) => {
  const page = await openTab(URL);

  const gloss = page.locator('.sn-gloss').first();
  await expect(gloss).toBeVisible();
  await expect(gloss).toHaveCSS('font-style', 'italic');

  // Chiuso finché non lo si chiede.
  await expect(page.locator('#gloss-pop')).toBeHidden();

  await gloss.click();
  const pop = page.locator('#gloss-pop');
  await expect(pop).toBeVisible();
  const testo = (await pop.textContent()) || '';
  expect(testo.length).toBeGreaterThan(20);
  // Il testo mostrato è la glossa di QUEL termine, non di un altro.
  expect(testo).toBe(await gloss.getAttribute('data-gloss'));

  // Esc lo chiude.
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
});

test('un link a una fonte apre una scheda e non porta via la pagina interna', async ({ openTab, app }) => {
  const page = await openTab(URL);
  const before = page.url();

  const link = page.locator('.sn-fonti-list a').first();
  const href = await link.getAttribute('href');
  expect(href).toMatch(/^https?:\/\//);

  // La fonte è un sito vero: la risponde la prova, che non deve dipendere dalla rete di chi la lancia (#1461.5).
  // Col sito irraggiungibile la scheda passa alla pagina d'errore interna e il suo indirizzo non è più la fonte.
  const fonte = new globalThis.URL(href);
  await serviSiti(app, { [fonte.hostname]: '<!doctype html><meta charset="utf-8"><title>Fonte</title><h1>Fonte</h1>' },
    { schemi: [fonte.protocol.slice(0, -1)] });

  await link.click();

  // La scheda esterna è stata aperta dal processo main. Si attende la
  // condizione invece di un tempo fisso: l'apertura passa dal main e commettere
  // la navigazione richiede quel che richiede, sulla macchina di turno.
  await expect.poll(
    // `href` va passato: app.evaluate gira nel processo main, non cattura la
    // chiusura del test.
    () => app.evaluate(async ({ webContents }, url) =>
      webContents.getAllWebContents().some((wc) => wc.getURL().startsWith(url)), href),
    { timeout: 10000, message: `nessuna scheda aperta su ${href}` },
  ).toBe(true);

  // E la pagina di trasparenza è rimasta dov'era: il click è stato intercettato,
  // non ha navigato via la pagina interna.
  expect(page.url()).toBe(before);
});

// 5. una sezione chiesta nell'indirizzo ma non ancora scritta: la pagina lo
//    dice. Prima mostrava il documento sui modelli lasciando nell'indirizzo il
//    nome di quella chiesta, e chi arrivava da un link che prometteva la
//    privacy leggeva la politica sui modelli credendo fosse quella (#515).
test('una sezione non ancora scritta lo dice, invece di mostrarne un\'altra al suo posto', async ({ app, openTab }) => {
  const esistenti = await app.evaluate(() => globalThis.SN_TRANSPARENCY.ids());
  const previsti = await app.evaluate(() => globalThis.SN_TRANSPARENCY.NAV.filter((n) => !n.nota).map((n) => n.id));
  const mancante = previsti.find((i) => !esistenti.includes(i));
  test.skip(!mancante, 'nessuna sezione mancante senza nota: quelle con la nota le prova il test del #888');

  const page = await openTab(`${URL}?doc=${mancante}`);
  await expect(page.locator('#title')).not.toHaveText('Politica sui modelli');
  await expect(page.locator('#subtitle')).toContainText('non è ancora scritta');
  // E la via d'uscita: da qui si arriva a quello che invece c'è scritto.
  await expect(page.locator('#doc-body a[href*="doc=models"]')).toHaveCount(1);
  await expect(page.locator('.sn-nav-item.is-active')).toHaveCount(1);
});

// Le due strade per la stessa sezione devono rispondere allo stesso modo:
// prima, dall'indirizzo si otteneva la spiegazione e dalla barra niente.
test('una sezione non ancora scritta si spiega anche cliccandola nella barra', async ({ app, openTab }) => {
  const esistenti = await app.evaluate(() => globalThis.SN_TRANSPARENCY.ids());
  const previsti = await app.evaluate(() => globalThis.SN_TRANSPARENCY.NAV.filter((n) => !n.nota).map((n) => n.id));
  const mancante = previsti.find((i) => !esistenti.includes(i));
  test.skip(!mancante, 'nessuna sezione mancante senza nota: quelle con la nota le prova il test del #888');

  const page = await openTab(URL);
  await expect(page.locator('#title')).toHaveText('Politica sui modelli');
  await page.locator(`#nav a[href*="doc=${mancante}"]`).click();

  await expect(page.locator('#subtitle')).toContainText('non è ancora scritta');
  await expect(page.locator('#doc-body a[href*="doc=models"]')).toHaveCount(1);

  // Senza mouse quelle voci erano irraggiungibili, e "in arrivo" lo diceva solo
  // il suggerimento che compare fermandocisi sopra.
  const tab = await page.locator('#nav .is-soon').first().evaluate((el) => ({
    tab: el.tabIndex,
    nome: el.getAttribute('aria-label') || '',
  }));
  expect(tab.tab, 'la voce non si raggiunge con il tabulatore').toBeGreaterThanOrEqual(0);
  expect(tab.nome).toMatch(/non ancora scritta/);
});

// #888 — «Come si sostiene» resta in arrivo, ma aperta dice quando arriverà e
// com'è oggi, con le parole dell'owner. Dall'indirizzo e dalla barra uguale.
test('la sezione su come Filo si sostiene dice com\'è oggi, invece del solo «non ancora scritta»', async ({ app, openTab }) => {
  const nota = await app.evaluate(() => globalThis.SN_TRANSPARENCY.nota('business'));
  expect(nota).toContain('Fino ad allora è tutto offerto');

  const page = await openTab(URL);
  await expect(page.locator('#title')).toHaveText('Politica sui modelli');
  const voce = page.locator('#nav a[href*="doc=business"]');
  await expect(voce).toHaveClass(/is-soon/);
  await voce.click();

  await expect(page.locator('#title')).toHaveText('Come si sostiene');
  await expect(page.locator('#doc-body p').first()).toHaveText(nota);
  await expect(page.locator('#subtitle')).toHaveText('');
  await expect(page.locator('#doc-body')).not.toContainText('non è ancora scritta');
  await expect(page.locator('#doc-body a[href*="doc=models"]')).toHaveCount(1);
  await expect(page.locator('#nav a[href*="doc=business"]')).toHaveClass(/is-soon/);
  await expect(page.locator('#nav a[href*="doc=business"]')).toHaveClass(/is-active/);
  await page.screenshot({ path: 'tests/.shots/888-trasparenza-business.png' });

  // Dall'indirizzo, scritto come capita, la stessa pagina.
  const diretta = await openTab(`${URL}?doc=%20Business%20`);
  await expect(diretta.locator('#doc-body p').first()).toHaveText(nota);
  // Col nome che si legge nella barra, la stessa sezione; e così anche un documento scritto.
  const perNome = await openTab(`${URL}?doc=Come%20si%20sostiene`);
  await expect(perNome.locator('#doc-body p').first()).toHaveText(nota);
  await expect(perNome.locator('#nav a[href*="doc=business"]')).toHaveClass(/is-active/);
  const modelli = await openTab(`${URL}?doc=Modelli`);
  await expect(modelli.locator('#title')).toHaveText('Politica sui modelli');

  // In arrivo resta raggiungibile da tastiera e lo dice anche senza mouse (#515).
  const raggiungibile = await page.locator('#nav a[href*="doc=business"]').evaluate((el) => ({
    tab: el.tabIndex, nome: el.getAttribute('aria-label') || '',
  }));
  expect(raggiungibile.tab).toBeGreaterThanOrEqual(0);
  expect(raggiungibile.nome).toMatch(/non ancora scritta/);

  // Privacy ha il suo documento: la nota non ci finisce dentro.
  const privacy = await openTab(`${URL}?doc=privacy`);
  await expect(privacy.locator('#title')).toHaveText('Privacy');
  await expect(privacy.locator('#doc-body')).not.toContainText(nota);
});

test('lo stesso documento chiesto con le maiuscole resta lo stesso documento', async ({ openTab }) => {
  // In chat «MODELS» e «models» sono la stessa cosa. Un indirizzo lo si scrive
  // a mano o lo si ricopia da un messaggio: negare lì un documento che esiste
  // sarebbe la bugia opposta a quella che questa pagina esiste per evitare.
  const page = await openTab(`${URL}?doc=MODELS`);
  await expect(page.locator('h1')).toHaveText('Politica sui modelli');
  await expect(page.locator('#subtitle')).not.toContainText('non esiste');
});

test('un documento che non esiste per niente non diventa un altro documento', async ({ openTab }) => {
  const page = await openTab(`${URL}?doc=pippo`);
  await expect(page.locator('#title')).not.toHaveText('Politica sui modelli');
  await expect(page.locator('#subtitle')).toContainText('non esiste');
  await expect(page.locator('#doc-body a[href*="doc=models"]')).toHaveCount(1);
});

// #515 — Le sezioni non scritte si cliccano e sono l'unica strada per sapere
// che arriveranno: sbiadite a 1,8:1 non le vedeva nessuno. 3:1 è il minimo
// per un elemento d'interfaccia.
for (const tema of ['light', 'dark']) {
  test(`le sezioni non ancora scritte nella barra si leggono sul tema ${tema}`, async ({ app, openTab }) => {
    const mancanti = await app.evaluate(() => {
      const T = globalThis.SN_TRANSPARENCY;
      return T.NAV.filter((n) => !T.ids().includes(n.id)).length;
    });
    test.skip(!mancanti, 'tutte le sezioni sono scritte');
    const page = await openTab(URL);
    await expect(page.locator('#title')).toBeVisible({ timeout: 10_000 });
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    const contrasto = await page.evaluate(() => {
      const lum = (c) => {
        const l = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
      };
      const rgb = (str) => (String(str).match(/rgba?\(([^)]+)\)/) || [0, '0,0,0'])[1].split(',').slice(0, 3).map(parseFloat);
      const voce = document.querySelector('#nav .is-soon');
      const st = getComputedStyle(voce);
      const corpo = rgb(getComputedStyle(document.body).backgroundColor);
      const sfondo = corpo.some((v) => v > 0) ? corpo : rgb(getComputedStyle(document.documentElement).backgroundColor);
      const a = parseFloat(st.opacity);
      const visto = rgb(st.color).map((v, i) => sfondo[i] + a * (v - sfondo[i]));
      const [x, y] = [lum(visto), lum(sfondo)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    });
    expect(contrasto, `contrasto ${contrasto.toFixed(2)}:1 sul tema ${tema}`).toBeGreaterThanOrEqual(3);
  });
}
