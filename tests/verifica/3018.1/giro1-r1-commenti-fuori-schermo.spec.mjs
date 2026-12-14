// Verifica #3018.1 giro 1: l'Aiuto su pagine senza commenti marcati (Instagram, Discourse) e sul Reddit vecchio servito
// da www.reddit.com riceve quello che sta sotto lo schermo. Pagine scritte qui, diverse da quelle della prova del lavoro.

import { test as base, expect } from '../../fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from '../../helpers/immagineFirmata.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

base.use({
  hostInPiu: ['www.reddit.com'],
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});

const VECCHIO = `<!doctype html><html><head><meta charset="utf-8"><title>Lievito madre o di birra? : Panificazione</title></head>
<body class="listing-page comments-page"><div id="header"><a href="/">reddit</a></div>
<div class="side"><div class="spacer"><div class="sidecontentbox"><h1>Panificazione</h1></div></div></div>
<div class="content" role="main"><div class="commentarea">
  <div class="menuarea"><span class="dropdown lightdrop">migliori</span></div>
  <div style="height:2500px"></div>
  <div class="sitetable nestedlisting">
    <div class="thing noncollapsed comment" data-type="comment" data-author="pina"><div class="entry">
      <p class="tagline"><a class="author">pina</a> <span class="score">5 points</span></p>
      <form class="usertext"><div class="usertext-body"><div class="md"><p>Il lievito di birra lascia un retrogusto amaro</p></div></div></form></div>
      <div class="child"><div class="sitetable listing"><div class="thing noncollapsed comment" data-type="comment"><div class="entry">
        <p class="tagline"><a class="author">teo</a></p>
        <form class="usertext"><div class="usertext-body"><div class="md"><p>Basta usarne meno</p></div></div></form></div></div></div></div>
    </div>
  </div>
</div></div></body></html>`;

const test = base.extend({
  reddit: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'www.reddit.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(VECCHIO);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: (p) => `https://www.reddit.com:${srv.address().port}${p}` });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

async function preparaAiuto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const risposta = ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const m = /(RISPOSTA-SOTTO-[A-Z]+)/.exec(tutto);
      return { ...base, text: JSON.stringify({ text: m ? `Sotto lo schermo rispondono: ${m[1]}.` : 'Vedo solo lo schermo.', status: 'done' }) };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  });
}

async function chiedi(app, shell, openTab, url, domanda) {
  const page = await openTab(url);
  await preparaAiuto(app);
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.tabs.find((x) => x.url === u) || {}).id;
  }, url);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 10_000 });
  await aiuto.fill('.sn-sidebar-input textarea', domanda);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  return aiuto;
}

const PAGINE = {
  // Il post aperto in un riquadro senza aria-modal, coi commenti in un contenitore che scorre per conto suo.
  Instagram: `<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title></head><body style="margin:0">
    <div id="mount_0_0_x1"><div class="x1qjc9v5 x78zum5"><main role="main"><div class="_aagv"><img alt="pane"></div></main></div></div>
    <div class="x1n2onr6 xzkaem6"><div role="dialog" class="x1cy8zhl x9f619" style="position:fixed;inset:10px;background:#fff">
      <div class="x5yr21d xw2csxc" style="height:300px;overflow-y:scroll">
        <ul class="_a9z6"><div role="button" class="x1i10hfl"><h2 class="_a9zc">fornaio</h2><h1 class="_ap3a">Pagnotta di oggi</h1></div>
          <div style="height:2500px"></div>
          <ul class="_a9ym"><div role="button" class="x1i10hfl"><li class="_a9zj"><h3>lucia</h3><span class="_ap3a" dir="auto">RISPOSTA-SOTTO-INSTAGRAM che crosta!</span></li></div></ul>
        </ul>
      </div></div></div></body></html>`,
  // Un argomento di Discourse: post-stream, cooked, nessun «comment» nel codice.
  Discourse: `<!doctype html><html><head><meta charset="utf-8"><title>Farina 0 o 00? - Cucina - Forum</title></head><body class="docked">
    <div id="main-outlet" class="wrap"><div class="container posts"><div class="row"><section class="topic-area" id="topic">
      <div class="post-stream">
        <div class="topic-post clearfix topic-owner regular" data-post-number="1"><article id="post_1" class="boxed onscreen-post" role="region">
          <div class="row"><div class="topic-avatar"></div><div class="topic-body clearfix"><div class="topic-meta-data"><span class="first username">gino</span></div>
          <div class="regular contents"><div class="cooked"><p>Che farina usate per la pizza?</p></div></div></div></div></article></div>
        <div style="height:2500px"></div>
        <div class="topic-post clearfix regular" data-post-number="2"><article id="post_2" class="boxed onscreen-post" role="region">
          <div class="row"><div class="topic-body clearfix"><div class="topic-meta-data"><span class="first username">rita</span></div>
          <div class="regular contents"><div class="cooked"><p>RISPOSTA-SOTTO-DISCOURSE la 0 per lunghe lievitazioni</p></div></div></div></div></article></div>
      </div>
    </section></div></div></div>
    <div id="reply-control" class="closed"><div class="reply-area"></div></div></body></html>`,
};

for (const [sito, html] of Object.entries(PAGINE)) {
  test(`su ${sito} l'Aiuto legge la risposta già caricata sotto lo schermo`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    const url = testServer.html(html);
    const inizio = Date.now();
    const aiuto = await chiedi(app, shell, openTab, url, 'cosa rispondono?');
    await expect(aiuto.locator('.sn-sidebar-msg-assistant').last())
      .toContainText(`Sotto lo schermo rispondono: RISPOSTA-SOTTO-${sito.toUpperCase()}.`, { timeout: 20_000 });
    console.log(`[misura] ${sito}: ${Date.now() - inizio} ms`);
  });
}

// Un solo commento in cima con una risposta: la lettura generica scende fino alla risposta e perde il commento.
test('r1 sul Reddit vecchio, con un solo commento e la sua risposta, l\'Aiuto li legge tutti e due', async ({ app, shell, openTab, reddit }) => {
  test.setTimeout(90_000);
  const aiuto = await chiedi(app, shell, openTab, reddit.url('/r/pane/comments/x1/lievito/'), 'cosa ne pensa la gente?');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toBeVisible({ timeout: 20_000 });
  const primo = JSON.stringify((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).toContain('Commenti della pagina: 2 (');
  expect(primo).toContain('Il lievito di birra lascia un retrogusto amaro');
  expect(primo).toContain('↳ teo Basta usarne meno');
});
