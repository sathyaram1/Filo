// #1726.3 — Non consentire alle notifiche chieste da un riquadro della pagina (srcdoc o indirizzo dello stesso sito): il
// no arriva al riquadro e alla pagina, come in Chrome. La domanda parte dalla pagina, il gesto è nel riquadro.

import { test, expect } from './fixtures/electron.mjs';

const bottone = (chi) => `<button id="chiedi" style="width:200px;height:60px">Chiedi</button><script>
  const m = (x) => top.postMessage('esito:' + x, '*');
  document.getElementById('chiedi').addEventListener('click', async () => {
    try {
      const x = await (window.__chiedi ? window.__chiedi() : Notification.requestPermission());
      m(${JSON.stringify(chi)} + ':' + x + '/' + Notification.permission);
    } catch (e) { m(${JSON.stringify(chi)} + ':errore ' + (e && e.name)); }
  });
</script>`;

const js = (s) => JSON.stringify(s).replace(/<\//g, '<\\/');

const ANNUNCIO = `<style>body{margin:0}</style><body><script>
  const f = document.createElement('iframe');
  f.id = 'dentro';
  f.style.cssText = 'width:300px;height:90px;border:0';
  f.srcdoc = ${js(bottone('annuncio'))};
  document.body.append(f);
</script>`;

const ASCOLTO = `<script>
  window.__esiti = [];
  addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.startsWith('esito:')) window.__esiti.push(e.data.slice(6)); });
</script>`;

const pagina = (annuncio) => `<title>Notizie</title><style>body{margin:0}</style>
${annuncio ? `<iframe id="annuncio" src="${annuncio}" style="width:320px;height:120px;border:0"></iframe>` : ''}
${ASCOLTO}<script>
  window.__mio = () => {
    const f = document.createElement('iframe');
    f.id = 'mio';
    f.style.cssText = 'width:320px;height:120px;border:0';
    f.srcdoc = ${js(bottone('mio'))};
    document.body.append(f);
  };
</script>`;

async function apriSrcdoc(openTab, testServer, { annuncio = true } = {}) {
  const ad = annuncio ? testServer.html(ANNUNCIO, { pubblico: true }) : null;
  const p = await openTab(testServer.html(pagina(ad)));
  if (annuncio) await expect(p.frameLocator('#annuncio').frameLocator('#dentro').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await p.evaluate(() => window.__mio());
  await expect(p.frameLocator('#mio').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  return p;
}
const esiti = (p) => p.evaluate(() => window.__esiti.slice());

async function nonConsentire(shell, p, riquadro) {
  const barra = shell.locator('#permesso-bar');
  await p.frameLocator(riquadro).locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
}

async function srcdocNegato(shell, openTab, testServer, annuncio) {
  test.setTimeout(60_000);
  const p = await apriSrcdoc(openTab, testServer, { annuncio });
  await nonConsentire(shell, p, '#mio');
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['mio:denied/denied']);
  expect(await p.evaluate(() => Notification.permission)).toBe('denied');
  expect(await p.evaluate(async () => (await navigator.permissions.query({ name: 'notifications' })).state)).toBe('denied');
}

test('riquadro srcdoc della pagina, con un annuncio accanto: dopo Non consentire riquadro e pagina leggono «negato»', async ({ shell, openTab, testServer }) => {
  await srcdocNegato(shell, openTab, testServer, true);
});

test('riquadro srcdoc della pagina, senza annuncio: dopo Non consentire riquadro e pagina leggono «negato»', async ({ shell, openTab, testServer }) => {
  await srcdocNegato(shell, openTab, testServer, false);
});

test('riquadro con un indirizzo dello stesso sito: dopo Non consentire riquadro e pagina leggono «negato»', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const dentro = testServer.html(`<body>${bottone('stesso')}`);
  const p = await openTab(testServer.html(`<title>Notizie</title><body>${ASCOLTO}<iframe id="stesso" src="${dentro}" style="width:320px;height:120px;border:0"></iframe>`));
  await expect(p.frameLocator('#stesso').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await nonConsentire(shell, p, '#stesso');
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['stesso:denied/denied']);
  expect(await p.evaluate(() => Notification.permission)).toBe('denied');
});

// Il gesto del riquadro vale solo per la sua domanda: la pagina che chiede da sé senza gesto non prende un no mai detto.
test('senza gesto la pagina che chiede resta «da chiedere», anche col riquadro accanto', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await apriSrcdoc(openTab, testServer, { annuncio: false });
  const x = await p.evaluate(() => Notification.requestPermission());
  expect(x).toBe('default');
  expect(await p.evaluate(() => Notification.permission)).toBe('default');
  await expect(shell.locator('#permesso-bar')).toBeHidden();
});
