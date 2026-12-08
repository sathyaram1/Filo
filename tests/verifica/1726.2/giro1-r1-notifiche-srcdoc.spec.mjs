// Verifica #1726.2: notifiche chieste dal riquadro srcdoc della pagina con accanto un annuncio d'altro sito che ha il suo srcdoc.

import { test, expect } from '../../fixtures/electron.mjs';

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

const pagina = (annuncio, sandbox) => `<title>Notizie</title><style>body{margin:0}</style>
${annuncio ? `<iframe id="annuncio" src="${annuncio}" style="width:320px;height:120px;border:0"></iframe>` : ''}
<script>
  window.__esiti = [];
  addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.startsWith('esito:')) window.__esiti.push(e.data.slice(6)); });
  window.__mio = () => {
    const f = document.createElement('iframe');
    f.id = 'mio';
    f.style.cssText = 'width:320px;height:120px;border:0';
    ${sandbox ? "f.setAttribute('sandbox', 'allow-scripts allow-same-origin');" : ''}
    f.srcdoc = ${js(bottone('mio'))};
    document.body.append(f);
  };
</script>`;

async function apri(openTab, testServer, { annuncio = true, sandbox = false } = {}) {
  const ad = annuncio ? testServer.html(ANNUNCIO, { pubblico: true }) : null;
  const p = await openTab(testServer.html(pagina(ad, sandbox)));
  if (annuncio) await expect(p.frameLocator('#annuncio').frameLocator('#dentro').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await p.evaluate(() => window.__mio());
  await expect(p.frameLocator('#mio').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  return p;
}
const esiti = (p) => p.evaluate(() => window.__esiti.slice());

test('con l\'annuncio accanto, Consenti dal riquadro srcdoc della pagina: il sito riceve il sì', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer);
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await expect(barra).toContainText('127.0.0.1');
  await barra.getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['mio:granted/granted']);
});

test('r1 con l\'annuncio accanto, Non consentire dal riquadro srcdoc della pagina: il sito riceve il no, come in Chrome', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer);
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['mio:denied/denied']);
  expect(await p.evaluate(() => Notification.permission)).toBe('denied');
});

test('r1 senza annuncio, Non consentire dal riquadro srcdoc della pagina: il sito riceve il no', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer, { annuncio: false });
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['mio:denied/denied']);
});

test('r1 riquadro con un indirizzo dello stesso sito, Non consentire: il sito riceve il no', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(`<body>${bottone('stesso')}`);
  const p = await openTab(testServer.html(`<title>Notizie</title><body><script>
    window.__esiti = [];
    addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.startsWith('esito:')) window.__esiti.push(e.data.slice(6)); });
  </script><iframe id="stesso" src="${dentro}" style="width:320px;height:120px;border:0"></iframe>`));
  await p.frameLocator('#stesso').locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['stesso:denied/denied']);
});

test('il srcdoc dell\'annuncio che chiede dopo un clic: nessuna domanda col nome della pagina', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer);
  await p.frameLocator('#annuncio').frameLocator('#dentro').locator('#chiedi').click();
  await expect.poll(async () => (await esiti(p)).length, { timeout: 10_000 }).toBe(1);
  await expect(barra).toBeHidden();
  expect((await esiti(p))[0]).toMatch(/^annuncio:(denied|default)\//);
});

test('a callback e dentro un srcdoc annidato nel srcdoc della pagina: la domanda arriva e il sì torna', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer);
  await p.frameLocator('#mio').locator('body').evaluate((b, html) => {
    const f = document.createElement('iframe');
    f.id = 'annidato';
    f.srcdoc = html;
    b.append(f);
  }, bottone('annidato'));
  const dentro = p.frameLocator('#mio').frameLocator('#annidato');
  await expect(dentro.locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await dentro.locator('body').evaluate(() => { window.__chiedi = () => new Promise((ok) => Notification.requestPermission(ok)); });
  await dentro.locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['annidato:granted/granted']);
});

test('riquadro srcdoc della pagina con sandbox che tiene l\'origine, annuncio accanto: la domanda arriva', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const p = await apri(openTab, testServer, { sandbox: true });
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['mio:granted/granted']);
});
