// #1821 — I riquadri e i rimandi: il link di un annuncio che passa da un contatore di clic, la pagina in lista che
// manda altrove da sé (script, meta refresh), e il «sospetto» in un riquadro solo dopo un clic. Le altre prove dei
// riquadri e dei passaggi: tests/safebrowse-link-prima-del-clic.spec.mjs, tests/safebrowse-salti-e-passaggi.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { vistaAvviso, copertura } from './helpers/avvisoSito.mjs';
import { sitoConNomi, scheda, fuocoAllaPagina, clicVero, finite, MODULO } from './helpers/sitiConNomi.mjs';

test.use({ hostInPiu: ['notizie1821.com', 'annunci1821.com', 'clic1821.com', 'paypa1.com', 'partenza1821.com', 'lista1821.com',
  'arrivo1821.com', 'paypal-conto1821.com'] });

const senzaRete = (app) => app.evaluate(() => {
  globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, llm: null, sandbox: null, destinazione: null });
  globalThis.SN_SAFEBROWSE.configure = () => {};
});

test('il link di un annuncio nel riquadro che passa da un contatore di clic verso un\'imitazione: avviso, niente password a schermo', async ({ app, openTab }) => {
  const s = await sitoConNomi((host, percorso, porta) => {
    if (host === 'notizie1821.com') {
      return { html: `<title>Notizie</title><p>Articolo</p><iframe id="annuncio" style="border:0;width:320px;height:120px" src="http://annunci1821.com:${porta}/banner"></iframe>` };
    }
    if (host === 'annunci1821.com') {
      return { html: `<body style="margin:0"><a id="vai" style="display:block;width:320px;height:120px;background:#eee" href="http://clic1821.com:${porta}/c?id=9">Accedi a PayPal</a></body>` };
    }
    if (host === 'clic1821.com') return { vai: `http://paypa1.com:${porta}/login` };
    if (host === 'paypa1.com') return { html: MODULO };
    return null;
  });
  try {
    await senzaRete(app);
    await openTab(`http://notizie1821.com:${s.porta}/`);
    await expect.poll(async () => (await scheda(app)).riquadri).toEqual([`http://annunci1821.com:${s.porta}/banner`]);
    const t0 = Date.now();
    await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const f = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.mainFrame.frames[0];
      for (let i = 0; i < 50 && !(await f.executeJavaScript('!!document.getElementById("vai")')); i++) await new Promise((ok) => setTimeout(ok, 100));
      await f.executeJavaScript('document.getElementById("vai").click(); true');
    });
    await expect.poll(async () => (await copertura(app)).coperta, { timeout: 8000 }).toBe(true);
    console.log(`[misura] avviso del riquadro dopo il rimando: ${Date.now() - t0} ms`);
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText('Attenzione: questo non è PayPal')).toBeVisible();
    expect((await scheda(app)).riquadri).toEqual([`http://annunci1821.com:${s.porta}/banner`]);

    // Confermato, il sito si carica nel riquadro.
    await avviso.getByPlaceholder('confermo').fill('confermo');
    await avviso.getByRole('button', { name: 'Procedi comunque' }).click();
    await expect.poll(async () => (await scheda(app)).riquadri).toEqual([`http://paypa1.com:${s.porta}/login`]);
  } finally { await s.chiudi(); }
});

for (const [nome, rimando] of [
  ['uno script', (dove) => `<title>Attendi</title><script>location.replace(${JSON.stringify(dove)})</script>`],
  ['un meta refresh', (dove) => `<title>Attendi</title><meta http-equiv="refresh" content="0;url=${dove}">`],
]) {
  test(`un collegamento in lista che manda altrove con ${nome}: la pagina d'arrivo avvisa nominando il passaggio`, async ({ app, openTab }) => {
    const s = await sitoConNomi((host, percorso, porta) => {
      if (host === 'partenza1821.com') return { html: `<title>Posta</title><a id="vai" href="http://lista1821.com:${porta}/x">Verifica il tuo conto</a>` };
      if (host === 'lista1821.com') return { html: rimando(`http://arrivo1821.com:${porta}/accesso`) };
      if (host === 'arrivo1821.com') return { html: MODULO };
      return null;
    });
    try {
      await app.evaluate(() => {
        globalThis.SN_SAFEBROWSE.setProviders({
          gsb: async (url) => {
            await new Promise((ok) => setTimeout(ok, 300));
            return url.includes('lista1821.com') ? { listed: true, category: 'phishing' } : { listed: false };
          },
          gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
          llm: async () => ({ suspicious: false, reason: null }),
        });
        globalThis.SN_SAFEBROWSE.configure = () => {};
      });
      await openTab(`http://partenza1821.com:${s.porta}/`);
      await fuocoAllaPagina(app);
      await clicVero(app, '#vai');
      await expect.poll(async () => (await scheda(app)).url).toBe(`http://arrivo1821.com:${s.porta}/accesso`);
      await expect.poll(async () => (await scheda(app)).level, { timeout: 8000 }).toBe('pericoloso');
      expect((await scheda(app)).titolo).toBe('Link segnalato come pericoloso');
      const avviso = await vistaAvviso(app);
      await expect(avviso.getByText(`Questo link passa da lista1821.com:${s.porta}/x`)).toBeVisible();
    } finally { await s.chiudi(); }
  });
}

test('un clic sulla pagina in lista che porta altrove è una scelta: l\'arrivo pulito non prende l\'avviso della pagina lasciata', async ({ app, openTab }) => {
  const s = await sitoConNomi((host, percorso, porta) => {
    if (host === 'lista1821.com') return { html: `<title>Lista</title><a id="vai" style="display:block;padding:20px" href="http://arrivo1821.com:${porta}/pulita">avanti</a>` };
    return null;
  });
  try {
    await app.evaluate(() => {
      globalThis.SN_SAFEBROWSE.setProviders({
        gsb: async (url) => (url.includes('lista1821.com') ? { listed: true, category: 'phishing' } : { listed: false }),
        gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null, llm: null,
      });
      globalThis.SN_SAFEBROWSE.configure = () => {};
    });
    await openTab(`http://lista1821.com:${s.porta}/`);
    await expect.poll(async () => (await scheda(app)).level, { timeout: 8000 }).toBe('pericoloso');
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      w._filoTabs._sbScelta(w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId), 'procedi', { testo: 'confermo' });
    });
    await fuocoAllaPagina(app);
    await clicVero(app, '#vai');
    await expect.poll(async () => (await scheda(app)).url).toBe(`http://arrivo1821.com:${s.porta}/pulita`);
    await finite(app);
    expect((await scheda(app)).level).toBe('safe');
  } finally { await s.chiudi(); }
});

// Il «sospetto» in un riquadro chiede un clic: un annuncio che carica da sé un sito appena sospetto non copre la pagina.
test('un riquadro che carica da sé un sito sospetto non copre la pagina; lo stesso sito aperto con un clic nel riquadro sì', async ({ app, openTab }) => {
  const dove = (porta) => `http://paypal-conto1821.com:${porta}/`;
  const s = await sitoConNomi((host, percorso, porta) => {
    if (host === 'notizie1821.com' && percorso === '/da-solo') {
      const dentro = `<script>setTimeout(function(){location.href=${JSON.stringify(dove(porta))}},300)<\/script>`;
      return { html: `<title>Da solo</title><p>Articolo</p><iframe id="annuncio" style="border:0;width:320px;height:120px" srcdoc='${dentro}'></iframe>` };
    }
    if (host === 'notizie1821.com') {
      const dentro = `<a id=vai style=display:block;width:280px;height:80px;background:#eee href=${dove(porta)}>Conto</a>`;
      return { html: `<title>Clic</title><p>Articolo</p><iframe id="annuncio" style="border:0;width:320px;height:120px" srcdoc='${dentro}'></iframe>` };
    }
    return { html: '<title>Conto</title><p>conto</p>' };
  });
  try {
    await senzaRete(app);
    expect(await app.evaluate((_e, u) => globalThis.SN_SAFEBROWSE.checkSync(u).level, dove(s.porta))).toBe('sospetto');
    await openTab(`http://notizie1821.com:${s.porta}/da-solo`);
    await expect.poll(async () => (await scheda(app)).riquadri, { timeout: 8000 }).toEqual([dove(s.porta)]);
    await finite(app);
    expect((await copertura(app)).coperta).toBe(false);

    await openTab(`http://notizie1821.com:${s.porta}/clic`);
    await expect.poll(async () => (await scheda(app)).riquadri).toEqual(['about:srcdoc']);
    await fuocoAllaPagina(app);
    await clicVero(app, '#annuncio', '#vai');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByRole('heading', { name: 'PayPal? Controlla l\'indirizzo' })).toBeVisible({ timeout: 8000 });
    expect((await scheda(app)).riquadri).toEqual(['about:srcdoc']);
  } finally { await s.chiudi(); }
});
