// #1821 giro 1, r1: un annuncio in un riquadro il cui link passa da un contatore di clic (un rimando del server) e
// poi apre l'imitazione di PayPal nel riquadro stesso. L'utente deve vedere l'avviso, e la pagina finta non deve
// arrivare a chiedergli la password.

import { test, expect } from '../../fixtures/electron.mjs';
import { vistaAvviso, copertura } from '../../helpers/avvisoSito.mjs';
import { sitoConNomi, scheda, MODULO } from './aiuti.mjs';

test.use({ hostInPiu: ['notizie1821.com', 'annunci1821.com', 'clic1821.com', 'paypa1.com'] });

// Il link diretto all'imitazione nello stesso riquadro avvisa (provato in questo giro): manca solo il rimando.
for (const [come, link] of [
  ['passa da un contatore di clic', (porta) => `http://clic1821.com:${porta}/c?id=9`],
]) {
  test(`r1 link di un annuncio nel riquadro che ${come} verso un'imitazione: avviso, niente password a schermo`, async ({ app, openTab }) => {
    const s = await sitoConNomi((host, percorso, porta) => {
      if (host === 'notizie1821.com') {
        return { html: `<title>Notizie</title><p>Articolo</p><iframe id="annuncio" style="border:0;width:320px;height:120px" src="http://annunci1821.com:${porta}/banner"></iframe>` };
      }
      if (host === 'annunci1821.com') {
        return { html: `<body style="margin:0"><a id="vai" style="display:block;width:320px;height:120px;background:#eee" href="${link(porta)}">Accedi a PayPal</a></body>` };
      }
      if (host === 'clic1821.com') return { vai: `http://paypa1.com:${porta}/login` };
      if (host === 'paypa1.com') return { html: MODULO };
      return null;
    });
    try {
      await app.evaluate(() => {
        globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, llm: null, sandbox: null, destinazione: null });
        globalThis.SN_SAFEBROWSE.configure = () => {};
      });
      await openTab(`http://notizie1821.com:${s.porta}/`);
      await expect.poll(async () => (await scheda(app)).riquadri).toEqual([`http://annunci1821.com:${s.porta}/banner`]);
      // Il clic sul link dell'annuncio, dentro il riquadro: un'imitazione stretta avvisa anche senza un gesto.
      await app.evaluate(async ({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const f = wc.mainFrame.frames[0];
        for (let i = 0; i < 50 && !(await f.executeJavaScript('!!document.getElementById("vai")')); i++) await new Promise((ok) => setTimeout(ok, 100));
        await f.executeJavaScript('document.getElementById("vai").click(); true');
      });
      await expect.poll(async () => {
        const { riquadri } = await scheda(app);
        return { coperta: (await copertura(app)).coperta, riquadri };
      }, { timeout: 8000 }).toEqual({ coperta: true, riquadri: [expect.not.stringContaining('paypa1.com')] });
      const avviso = await vistaAvviso(app);
      await expect(avviso.getByText('Attenzione: questo non è PayPal')).toBeVisible();
    } finally { await s.chiudi(); }
  });
}
