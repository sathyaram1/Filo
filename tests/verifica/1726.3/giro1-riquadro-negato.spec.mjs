// Verifica #1726.3, giro 1: dopo Non consentire chiesto da un riquadro della pagina, il sito legge «negato».

import { test, expect } from '../../fixtures/electron.mjs';

const BOTTONE = `<button id="chiedi" style="width:200px;height:60px">Attiva le notifiche</button><script>
  const m = (x) => top.postMessage('esito:' + x, '*');
  document.getElementById('chiedi').addEventListener('click', () => {
    const fine = async (x) => {
      const q = (await navigator.permissions.query({ name: 'notifications' })).state;
      m(x + '/' + Notification.permission + '/' + q);
    };
    if (window.__callback) Notification.requestPermission((x) => fine('cb:' + x));
    else Notification.requestPermission().then(fine, (e) => m('errore ' + (e && e.name)));
  });
</script>`;

const ASCOLTO = `<script>
  window.__esiti = [];
  addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.startsWith('esito:')) window.__esiti.push(e.data.slice(6)); });
  window.__srcdoc = (cb) => {
    const f = document.createElement('iframe');
    f.id = 'mio';
    f.style.cssText = 'width:320px;height:120px;border:0';
    f.srcdoc = (cb ? '<script>window.__callback = true<\\/script>' : '') + ${JSON.stringify(BOTTONE).replace(/<\//g, '<\\/')};
    document.body.append(f);
  };
</script>`;

const esiti = (p) => p.evaluate(() => window.__esiti.slice());

async function nonConsentire(shell, p, riquadro) {
  const barra = shell.locator('#permesso-bar');
  await p.frameLocator(riquadro).locator('#chiedi').click();
  await expect(barra).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect(barra).toBeHidden({ timeout: 10_000 });
}

async function statoPagina(p) {
  return p.evaluate(async () => Notification.permission + '/' + (await navigator.permissions.query({ name: 'notifications' })).state);
}

test('srcdoc creato dalla pagina: Non consentire arriva al riquadro e alla pagina, e un secondo clic non torna a «da chiedere»', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await openTab(testServer.html(`<title>Notizie</title><body>${ASCOLTO}`));
  await p.evaluate(() => window.__srcdoc(false));
  await expect(p.frameLocator('#mio').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await nonConsentire(shell, p, '#mio');
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['denied/denied/denied']);
  expect(await statoPagina(p)).toBe('denied/denied');
  // Il sito riprova: la risposta resta il no, non «nessuno ha deciso».
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect.poll(() => esiti(p), { timeout: 15_000 }).toHaveLength(2);
  expect((await esiti(p))[1]).toBe('denied/denied/denied');
});

test('srcdoc con la forma a callback: il sito riceve «negato»', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await openTab(testServer.html(`<title>Notizie</title><body>${ASCOLTO}`));
  await p.evaluate(() => window.__srcdoc(true));
  await expect(p.frameLocator('#mio').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await nonConsentire(shell, p, '#mio');
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['cb:denied/denied/denied']);
});

test('riquadro con indirizzo dello stesso sito: il no arriva al riquadro, alla pagina e resta dopo il ricaricamento', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const dentro = testServer.html(`<body>${BOTTONE}`);
  const url = testServer.html(`<title>Notizie</title><body>${ASCOLTO}<iframe id="stesso" src="${dentro}" style="width:320px;height:120px;border:0"></iframe>`);
  const p = await openTab(url);
  await expect(p.frameLocator('#stesso').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await nonConsentire(shell, p, '#stesso');
  await expect.poll(() => esiti(p), { timeout: 10_000 }).toEqual(['denied/denied/denied']);
  expect(await statoPagina(p)).toBe('denied/denied');
  await p.reload();
  await expect(p.frameLocator('#stesso').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  expect(await statoPagina(p)).toBe('denied/denied');
});
