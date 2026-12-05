// #1821 giro 1, r2: un collegamento in lista che rimanda alla pagina d'arrivo non con un rimando del server ma dalla
// pagina stessa (uno script o un meta refresh, come fanno molti kit di phishing). La pagina d'arrivo, pulita e con
// un campo password, deve avvisare nominando il passaggio in lista.

import { test, expect } from '../../fixtures/electron.mjs';
import { sitoConNomi, scheda, fuocoAllaPagina, clicVero, MODULO } from './aiuti.mjs';

test.use({ hostInPiu: ['partenza1821.com', 'lista1821.com', 'arrivo1821.com'] });

const fornitori = (app) => app.evaluate(() => {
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

for (const [nome, rimando] of [
  ['uno script', (dove) => `<title>Attendi</title><script>location.replace(${JSON.stringify(dove)})</script>`],
  ['un meta refresh', (dove) => `<title>Attendi</title><meta http-equiv="refresh" content="0;url=${dove}">`],
]) {
  test(`r2 collegamento in lista che rimanda con ${nome} a una pagina pulita con la password: avviso sulla pagina d'arrivo`, async ({ app, openTab }) => {
    const s = await sitoConNomi((host, percorso, porta) => {
      if (host === 'partenza1821.com') return { html: `<title>Posta</title><a id="vai" href="http://lista1821.com:${porta}/x">Verifica il tuo conto</a>` };
      if (host === 'lista1821.com') return { html: rimando(`http://arrivo1821.com:${porta}/accesso`) };
      if (host === 'arrivo1821.com') return { html: MODULO };
      return null;
    });
    try {
      await fornitori(app);
      await openTab(`http://partenza1821.com:${s.porta}/`);
      await fuocoAllaPagina(app);
      await clicVero(app, '#vai');
      await expect.poll(async () => (await scheda(app)).url).toBe(`http://arrivo1821.com:${s.porta}/accesso`);
      await expect.poll(async () => (await scheda(app)).level, { timeout: 8000 }).toBe('pericoloso');
      expect((await scheda(app)).titolo).toBe('Link segnalato come pericoloso');
    } finally { await s.chiudi(); }
  });
}
