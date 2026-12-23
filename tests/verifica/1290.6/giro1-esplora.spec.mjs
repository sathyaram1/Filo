// #1290.6, giro 1: la richiesta rifatta con altri modi in cui i siti aprono una sezione.
import { test, expect } from '../../fixtures/electron.mjs';
import {
  blocksSent, clickTranslateIcon, iconaTraduci, soloQuandoApro, stubTranslationProvider, toasts, watchToasts,
} from '../../helpers/traduzione.mjs';

const PAGINA = (corpo, script = '') => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1>An article with parts the site writes when they are opened</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  ${corpo}<div id="sez"></div>
  <script>const metti = (html) => { document.getElementById('sez').innerHTML = html; };
  const T = '<p id="t">ZZNEW a paragraph that the site writes only when the section is opened.</p>';
  ${script}</script></body></html>`;

async function tradotta({ app, openTab, testServer }, html, { solo = false, delay = 0, attendi = true } = {}) {
  test.setTimeout(120000);
  await stubTranslationProvider(app, delay);
  if (solo) await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, html);
  await watchToasts(page);
  await clickTranslateIcon(app);
  if (attendi) await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  return page;
}
const TRAD = /^IT ZZNEW /;

test('Show more semplice, di serie', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b" onclick="metti(T)">Show more</button>'));
  await page.locator('#b').click();
  const t0 = Date.now();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
  console.log('MISURA ms', Date.now() - t0);
});

test('Show more semplice, solo quando apro', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b" onclick="metti(T)">Show more</button>'), { solo: true });
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
});

test('details che scrive il contenuto all\'apertura', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<details id="d" ontoggle="if (this.open) this.querySelector(\'div\').innerHTML = T"><summary id="b">More</summary><div></div></details>'));
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
});

test('aperta alla pressione (pointerdown)', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b">Menu</button>', 'document.getElementById("b").onpointerdown = () => metti(T);'));
  await page.locator('#b').click({ delay: 90 });
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
});

test('intestazione fatta di div, aperta con Invio (keydown)', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<div role="button" tabindex="0" id="b">Section</div>', 'document.getElementById("b").onkeydown = (e) => { if (e.key === "Enter") metti(T); };'));
  await page.locator('#b').press('Enter', { delay: 90 });
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
});

test('testo accorciato che il sito allunga nello stesso nodo di testo (React, un figlio solo)', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<p id="t">ZZSHORT a review that is cut...</p><button id="b">Read more</button>',
    'document.getElementById("b").onclick = () => { document.getElementById("t").firstChild.nodeValue = "ZZNEW the whole review, written by the site over the short one, at last."; };'));
  await expect(page.locator('#t')).toHaveText(/^IT ZZSHORT/);
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 6000 });
});

test('dentro un riquadro incorporato (blocco commenti)', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  test.setTimeout(120000);
  const src = f.testServer.html(PAGINA('<button id="b" onclick="metti(T)">Load comments</button>')).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta(f, PAGINA(`<iframe id="emb" src="${src}" style="width:620px;height:320px"></iframe>`));
  const r = page.frameLocator('#emb');
  await expect(r.locator('#p1')).toHaveText(/^IT /, { timeout: 15000 });
  await r.locator('#b').click();
  await page.waitForTimeout(5000);
  console.log('RIQUADRO', await r.locator('#t').textContent(), '| icona', await (await iconaTraduci(f.app)).getAttribute('aria-label'));
  await expect(r.locator('#t')).toHaveText(TRAD, { timeout: 1000 });
});

test('aperta mentre la traduzione è in corso', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b" onclick="metti(T)">Show more</button>'), { delay: 3000, attendi: false });
  await page.waitForTimeout(1200);
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 20000 });
  await page.waitForTimeout(1500);
  console.log('AVVISI', JSON.stringify(await toasts(page)));
});

test('aperta durante una richiesta che dura più di tre secondi, due sezioni di fila', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b" onclick="metti(T)">Show more</button><button id="c" onclick="document.getElementById(\'sez3\').innerHTML=\'<p id=u>ZZDUE the second section that is written by a click.</p>\'">More</button><div id="sez3"></div>'));
  await f.app.evaluate(() => { const P = globalThis.SN_PROVIDERS; const o = P.completeWithFallback; P.completeWithFallback = async (a) => { await new Promise((r) => setTimeout(r, 4000)); return o(a); }; });
  await page.locator('#b').click();
  await page.waitForTimeout(1500);
  await page.locator('#c').click();
  await expect(page.locator('#t')).toHaveText(TRAD, { timeout: 20000 });
  await expect(page.locator('#u')).toHaveText(/^IT ZZDUE/, { timeout: 20000 });
});

test('dopo «Mostra originale» un clic non traduce e non manda niente', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b" onclick="metti(T)">Show more</button>'));
  await clickTranslateIcon(f.app);
  await expect(page.locator('#p1')).toHaveText(/^First/);
  const n = await blocksSent(f.app);
  await page.locator('#b').click();
  await page.waitForTimeout(4000);
  await expect(page.locator('#t')).toHaveText(/^ZZNEW/);
  expect(await blocksSent(f.app)).toBe(n);
});

test('pagina mai tradotta: un clic non manda niente', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, PAGINA('<button id="b" onclick="metti(T)">Show more</button>'));
  await page.locator('#b').click();
  await page.waitForTimeout(4000);
  expect(await blocksSent(app)).toBe(0);
});

test('la bozza dell\'utente in un editor aperto dal clic non si tocca e non parte', async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
  const page = await tradotta(f, PAGINA('<button id="b">Reply</button><button id="g">Bold</button>',
    `document.getElementById('b').onclick = () => { metti('<div id="ed" contenteditable="true">ZZBOZZA my private draft, not for anyone</div><textarea id="ta">ZZAREA draft in a text area of mine</textarea>'); };
     document.getElementById('g').onclick = () => { document.getElementById('ed').innerHTML += '<b>ZZBOLD more words of my draft here</b>'; };`));
  const n = await blocksSent(f.app);
  await page.locator('#b').click();
  await page.waitForTimeout(3000);
  await page.locator('#g').click();
  await page.waitForTimeout(3000);
  await expect(page.locator('#ed')).toHaveText(/^ZZBOZZA/);
  await expect(page.locator('#ta')).toHaveValue(/^ZZAREA/);
  expect(await blocksSent(f.app)).toBe(n);
});

for (const [nome, url] of [['un parametro (?v=)', '?v=secondo'], ['una #ancora (posta)', '#inbox/FMfcg'], ['un percorso', '/altra']]) {
  test(`altra schermata del sito scritta in ${nome}: quanto parte da sola`, async ({ app, openTab, testServer }) => { const f = { app, openTab, testServer };
    const righe = Array.from({ length: 40 }, (_, i) => `<p class="r">ZZNEW line number ${i} of another screen of the same site, long enough.</p>`).join('');
    const page = await tradotta(f, PAGINA(`<a id="b" href="${url}">Another</a>`,
      `document.getElementById('b').onclick = (e) => { e.preventDefault(); history.pushState(null, '', ${JSON.stringify(url)}); metti(${JSON.stringify(righe)}); };`));
    const n = await blocksSent(f.app);
    await page.locator('#b').click();
    await page.waitForTimeout(5000);
    console.log('SCHERMATA', nome, (await blocksSent(f.app)) - n);
  });
}
