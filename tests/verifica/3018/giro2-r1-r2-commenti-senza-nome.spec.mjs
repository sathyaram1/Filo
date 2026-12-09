// Verifica #3018 giro 2: i commenti già caricati, fuori schermo, nei siti che nel codice non li chiamano «comment»
// (X, Facebook, Instagram, un forum Discourse) e nella vecchia Reddit, che sta sotto un indirizzo di Reddit.

import { test as base, expect } from '../../fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from '../../helpers/immagineFirmata.mjs';
import { nelMondoDiFilo, paginaDellAiuto } from '../../helpers/riquadri.mjs';

base.use({
  hostInPiu: ['old.reddit.com'],
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});

const SOTTO = '<article><h1>Post</h1><p>Testo del post.</p></article><div style="height:3000px"></div>';
const pagina = (corpo) => `<!doctype html><html><head><meta charset="utf-8"><title>Post</title></head><body style="margin:0;font:16px sans-serif">${SOTTO}${corpo}</body></html>`;

const test = base.extend({
  vecchiaReddit: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'old.reddit.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const corpo = `<div class="commentarea"><div class="sitetable nestedlisting">
  <div class="thing id-t1_a1 comment" data-type="comment" data-author="mario"><div class="entry unvoted">
    <p class="tagline"><a class="author">mario</a> <span class="score unvoted">12 points</span></p>
    <form class="usertext"><div class="usertext-body"><div class="md"><p>Commento su old Reddit: la versione vecchia carica prima</p></div></div></form>
  </div><div class="child"></div></div>
  <div class="thing id-t1_a2 comment" data-type="comment" data-author="lia"><div class="entry unvoted">
    <p class="tagline"><a class="author">lia</a> <span class="score unvoted">3 points</span></p>
    <form class="usertext"><div class="usertext-body"><div class="md"><p>Da me no</p></div></div></form>
  </div><div class="child"></div></div>
</div></div>`;
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pagina(corpo));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: (p) => `https://old.reddit.com:${srv.address().port}${p}` });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: false, spellcheckContext: false },
    });
    globalThis.__chiamate = [];
    const finto = async ({ attempts, messages }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__chiamate.push(JSON.parse(JSON.stringify(messages)));
      return { ...base, text: JSON.stringify({ text: 'Vista.', status: 'done' }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
}

async function chiediSuiCommenti(app, page) {
  await prepara(app);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await A.fill('.sn-sidebar-input textarea', 'cosa dicono nei commenti?');
  await A.press('.sn-sidebar-input textarea', 'Enter');
  await expect(A.locator('.sn-sidebar-msg-assistant', { hasText: 'Vista.' })).toHaveCount(1, { timeout: 20_000 });
  const [prima] = await app.evaluate(() => globalThis.__chiamate);
  return JSON.stringify(prima);
}

// Markup come lo servono oggi i siti: classi generate o nomi loro («tweet», «post»), nessuna parola «comment».
const SITI = {
  'X, le risposte sotto un post': `<div aria-label="Cronologia: Conversazione">
  <div data-testid="cellInnerDiv"><article data-testid="tweet" role="article" tabindex="0" class="css-175oi2r r-18u37iz r-1ny4l3l">
    <div data-testid="User-Name"><span>Marco</span><span>@marco</span></div>
    <div data-testid="tweetText" lang="it" class="css-146c3p1 r-8akbws"><span class="css-1jxf684">Risposta su X: il grafico ha l'asse sbagliato</span></div>
    <div role="group"><button data-testid="reply" aria-label="Rispondi"></button><button data-testid="like"><span>34</span></button></div></article></div>
  <div data-testid="cellInnerDiv"><article data-testid="tweet" role="article" tabindex="0" class="css-175oi2r r-18u37iz r-1ny4l3l">
    <div data-testid="User-Name"><span>Ada</span><span>@ada</span></div>
    <div data-testid="tweetText" lang="it" class="css-146c3p1 r-8akbws"><span class="css-1jxf684">Concordo</span></div></article></div>
</div>`,
  'Facebook, i commenti sotto un post': `<div class="x1jx94hy x12nagc">
  <div role="article" aria-label="Commento di Sara Bianchi 3 giorni fa" class="x1n2onr6 x1ye3gou x1iorvi4 x78zum5"><div class="x1y1aw1k">
    <span class="x193iq5w" dir="auto"><a href="/sara">Sara Bianchi</a></span>
    <div class="xdj266r" dir="auto"><div dir="auto">Commento su Facebook: il ristorante ha chiuso a ottobre</div></div></div></div>
  <div role="article" aria-label="Commento di Piero 2 giorni fa" class="x1n2onr6 x1ye3gou x1iorvi4 x78zum5"><div class="x1y1aw1k">
    <span class="x193iq5w" dir="auto"><a href="/piero">Piero</a></span>
    <div class="xdj266r" dir="auto"><div dir="auto">Peccato</div></div></div></div>
</div>`,
  'Instagram, i commenti sotto un post': `<ul class="_a9z6 _a9za"><div class="x78zum5">
  <li class="_a9zj _a9zl"><div class="_a9zm"><h3 class="_a9zc"><a href="/luca/">luca</a></h3>
    <div class="_a9zs"><span class="_ap3a _aaco _aacu _aacx _aad7 _aade" dir="auto">Commento su Instagram: che spiaggia è?</span></div></div></li>
  <li class="_a9zj _a9zl"><div class="_a9zm"><h3 class="_a9zc"><a href="/eva/">eva</a></h3>
    <div class="_a9zs"><span class="_ap3a _aaco _aacu _aacx _aad7 _aade" dir="auto">Bellissima</span></div></div></li>
</div></ul>`,
  'un forum Discourse, le risposte a una discussione': `<div class="post-stream">
  <div class="topic-post clearfix regular"><article id="post_2" aria-label="post #2 by @gianni" role="region" class="boxed onscreen-post" data-post-id="22">
    <div class="row"><div class="topic-body clearfix"><div class="topic-meta-data"><div class="names"><span class="first username"><a>gianni</a></span></div></div>
    <div class="regular contents"><div class="cooked"><p>Risposta nel forum: aggiorna il driver della scheda video</p></div></div></div></div></article></div>
  <div class="topic-post clearfix regular"><article id="post_3" aria-label="post #3 by @rita" role="region" class="boxed onscreen-post" data-post-id="23">
    <div class="row"><div class="topic-body clearfix"><div class="regular contents"><div class="cooked"><p>Funziona, grazie</p></div></div></div></div></article></div>
</div>`,
};

for (const [sito, corpo] of Object.entries(SITI)) {
  test(`r1 ${sito}: il commento fuori schermo arriva all'Aiuto`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await testServer.openReady(openTab, pagina(corpo));
    const visto = await chiediSuiCommenti(app, page);
    expect(visto).toContain(/(?:Risposta|Commento) [^:<]+: [^<]+/.exec(corpo)[0]);
  });
}

test('r2 la vecchia Reddit: i commenti caricati arrivano all\'Aiuto', async ({ app, openTab, vecchiaReddit }) => {
  test.setTimeout(90_000);
  const page = await openTab(vecchiaReddit.url('/r/italy/comments/abc/titolo/'));
  await page.waitForLoadState('domcontentloaded');
  const visto = await chiediSuiCommenti(app, page);
  expect(visto).toContain('Commento su old Reddit: la versione vecchia carica prima');
});
