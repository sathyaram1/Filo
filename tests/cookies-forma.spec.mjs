// Banner dei cookie costruito dal sito, con classi generate e nessun nome (#2800): Filo lo riconosce dalla forma e dal
// testo. Le barre che gli somigliano e non parlano di cookie restano. I banner con un nome stanno in cookies-banner.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STILE = '<style>body{margin:0} .page{height:2000px}</style><div class="page">contenuto</div>';

// Il banner di edhplay.com com'è fatto dal suo codice: Chakra UI, montato dall'app dopo il caricamento.
const MONTA = (stile) => `(() => {
  const b = document.createElement('div');
  b.className = 'css-1x9k2ab';
  b.style.cssText = ${JSON.stringify(stile)};
  b.innerHTML = '<div class="css-0"><div class="css-k3p0q1"></div><p class="chakra-text css-7qz1m">We use cookies to improve your experience and analyze site usage. Please accept or decline cookies to continue using EDHPlay.</p></div>'
    + '<div class="chakra-stack css-9d2"><button type="button" class="chakra-button css-aa1">Decline</button><button type="button" class="chakra-button css-bb2">Accept</button></div>';
  const [no, si] = b.querySelectorAll('button');
  no.onclick = () => { localStorage.setItem('analytics_consent', 'false'); b.remove(); };
  si.onclick = () => { localStorage.setItem('analytics_consent', 'true'); b.remove(); };
  document.body.appendChild(b);
  window.__montati = (window.__montati || 0) + 1;
})()`;
const FISSO = 'position:fixed;bottom:0;left:0;right:0;width:100%;z-index:51;border-top:1px solid #444;display:flex;background:#222;color:#fff';

const EDHPLAY = `<title>EDHPLAY</title>${STILE}<script>
  setTimeout(() => { if (localStorage.getItem('analytics_consent') === null) ${MONTA(FISSO)}; }, 300);
</script>`;

const scelta = (page) => page.evaluate(() => localStorage.getItem('analytics_consent'));
const inPagina = (page) => page.evaluate(() => !!document.querySelector('.css-1x9k2ab'));

async function mostraBanner(shell, show) {
  const { activeId } = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  return shell.evaluate(({ id, s }) => window.filoShell.tabs.cookieBanners(id, s), { id: activeId, s: show });
}

test('banner del sito con classi generate: Filo preme «Decline», e alla pagina dopo non torna', async ({ openTab, testServer, shell }) => {
  const page = await testServer.openReady(openTab, EDHPLAY);
  await page.waitForFunction(() => window.__montati === 1 && !document.querySelector('.css-1x9k2ab'), null, { timeout: 10_000 });
  expect(await scelta(page)).toBe('false');
  await expect.poll(async () => shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    return s.tabs.find((t) => t.id === s.activeId)?.cookies?.rejected;
  }), { timeout: 8_000 }).toBe(true);
  await page.reload();
  await sleep(1500);
  expect(await page.evaluate(() => window.__montati || 0)).toBe(0);
  expect(await scelta(page)).toBe('false');
});

test('«Mostra il banner» lo riporta; accettato a mano, «Rifiuta in automatico» torna a rifiutarlo', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, EDHPLAY);
  await expect.poll(() => scelta(page), { timeout: 10_000 }).toBe('false');
  await sleep(1500);
  await mostraBanner(shell, true);
  await expect.poll(() => inPagina(page).catch(() => false), { timeout: 10_000 }).toBe(true);
  await sleep(1500);
  expect(await inPagina(page), 'coi banner mostrati Filo non lo tocca').toBe(true);
  await page.click('.css-bb2');
  expect(await scelta(page)).toBe('true');
  await sleep(1500);
  await mostraBanner(shell, false);
  await expect.poll(() => scelta(page).catch(() => ''), { timeout: 12_000 }).toBe('false');
});

test('a caccia chiusa il banner senza nome arrivato tardi si rifiuta, anche se è solo appiccicato in fondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, `<title>TARDIVO</title>${STILE}`);
  await expect.poll(async () => (await nelMondoDiFilo(app, page, () => globalThis.SN_COOKIES_CS._state())).hunting, { timeout: 35_000, intervals: [1_000] }).toBe(false);
  await page.evaluate(MONTA('position:sticky;bottom:0;background:#222;color:#fff'));
  await expect.poll(() => scelta(page), { timeout: 8_000 }).toBe('false');
  expect(await inPagina(page)).toBe(false);
});

// Ognuna ha un pulsante che sembra un rifiuto e un motivo per non premerlo.
const barra = (nome, dentro, stile = 'position:fixed') =>
  `<div class="css-n" style="${stile};left:0;right:0;background:#eee"><div>${dentro.replace('<button', `<button data-nome="${nome}"`)}</div></div>`;
const NEGATIVE = [
  barra('invito', '<p>Mario invited you to a game.</p><button>Decline invitation</button><button>Join</button>'),
  barra('policy', '<p>Incoming call from Mario</p><button>Decline</button><nav><a href="/terms">Terms</a> · <a href="/cookies">Cookie policy</a></nav>'),
  barra('abbonati', '<p>We use cookies.</p><button>Reject and subscribe</button>'),
  barra('lungo', `<p>We use cookies. ${'Terms of the service, clause by clause. '.repeat(15)}</p><button>Decline</button>`),
  barra('flusso', '<p>A recipe for cookies.</p><button>Decline</button>', 'position:static'),
  // Un consenso chiesto da una persona (#2800.1): il rifiuto le arriva e non si riprende.
  barra('firma', '<p>Lease agreement from Mario Rossi. By signing you consent to use electronic signatures.</p><button>Decline to sign</button><button>Sign</button>'),
  barra('chiamata', '<p>Anna wants to record this call. Do you consent?</p><button>Decline</button><button>Allow</button>'),
  barra('visita', '<p>Consenso informato per la visita di domani</p><button>Rifiuta</button><button>Firma</button>'),
  // Un'app a tutto schermo col banner dei cookie dentro: la scheda della chiamata è un'altra cosa.
  `<div style="position:fixed;inset:0;pointer-events:none"><div><p>Call from Anna</p><button data-nome="app">Decline</button></div>
    <div style="position:fixed;top:0">We use cookies. <button data-nome="ok">OK</button></div></div>`,
  // Lo stesso, col «rifiuta» in un riquadro fisso suo.
  `<div style="position:sticky;top:0"><p>We use cookies.</p><div style="position:fixed;top:90px"><p>Delete the draft?</p><button data-nome="riquadro">Refuse</button></div></div>`,
];

test('le barre fisse che non chiedono dei cookie restano: Filo preme solo il banner vero', async ({ openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, `<title>NEGATIVE</title>${STILE}${NEGATIVE.join('\n')}
    <div style="position:fixed;bottom:0;background:#eee"><p>We use cookies.</p><a data-nome="porta-via" href="/altrove">Decline</a></div>
    <script>window.__premuti = [];
      document.addEventListener('click', (e) => { const b = e.target.closest('[data-nome]'); if (b) window.__premuti.push(b.dataset.nome); }, true);
    </script>`);
  await sleep(3000);
  expect(await page.evaluate(() => window.__premuti)).toEqual([]);
  // La controprova: sulla stessa pagina la caccia è viva, e il banner vero con la parola in un collegamento viene preso.
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;bottom:0;background:#eee">
    <p>This site uses <a href="/cookies">cookies</a> to work better.</p><button data-nome="vero" onclick="this.parentNode.remove()">Decline</button></div>`));
  await expect.poll(() => page.evaluate(() => window.__premuti), { timeout: 8_000 }).toEqual(['vero']);
  await sleep(1500);
  expect(await page.evaluate(() => window.__premuti)).toEqual(['vero']);
  expect(page.url()).not.toContain('altrove');
});
