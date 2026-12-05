// #1821 giro 1, r1: un annuncio in un riquadro il cui link passa da un contatore di clic (un rimando del server) e
// poi apre l'imitazione di PayPal nel riquadro stesso. L'utente deve vedere l'avviso, e la pagina finta non deve
// arrivare a chiedergli la password.

import { test, expect } from '../../fixtures/electron.mjs';
import { vistaAvviso } from '../../helpers/avvisoSito.mjs';
import { sitoConNomi, scheda, fuocoAllaPagina, clicVero, MODULO } from './aiuti.mjs';

test.use({ hostInPiu: ['notizie1821.com', 'annunci1821.com', 'clic1821.com', 'paypa1.com'] });

test('r1 link di un annuncio nel riquadro che passa da un contatore di clic verso un\'imitazione: avviso, niente password a schermo', async ({ app, openTab }) => {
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
    await app.evaluate(() => {
      globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, llm: null, sandbox: null, destinazione: null });
      globalThis.SN_SAFEBROWSE.configure = () => {};
    });
    await openTab(`http://notizie1821.com:${s.porta}/`);
    await expect.poll(async () => (await scheda(app)).riquadri).toEqual([`http://annunci1821.com:${s.porta}/banner`]);
    await fuocoAllaPagina(app);
    await clicVero(app, '#annuncio');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText('Attenzione: questo non è PayPal')).toBeVisible({ timeout: 8000 });
    expect((await scheda(app)).riquadri.some((u) => u.includes('paypa1.com'))).toBe(false);
  } finally { await s.chiudi(); }
});
