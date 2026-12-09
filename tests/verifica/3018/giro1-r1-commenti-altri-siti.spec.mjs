// Verifica #3018 giro 1: i commenti già caricati arrivano all'Aiuto, anche fuori schermo, su YouTube e sugli altri siti
// coi commenti (blog, forum, social). La pagina sta sul mini server: conta la forma dei commenti, non l'indirizzo.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDellAiuto } from '../../helpers/riquadri.mjs';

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

const testoDi = (m) => (typeof m.content === 'string' ? m.content : m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n'));

async function richiestaDellAiuto(app, testServer, openTab, html) {
  await prepara(app);
  const page = await testServer.openReady(openTab, html);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await A.fill('.sn-sidebar-input textarea', 'cosa ne pensa la gente nei commenti?');
  await A.press('.sn-sidebar-input textarea', 'Enter');
  await expect(A.locator('.sn-sidebar-msg-assistant', { hasText: 'Vista.' })).toHaveCount(1, { timeout: 20_000 });
  const [prima] = await app.evaluate(() => globalThis.__chiamate);
  return testoDi(prima[prima.length - 1]);
}

const SOTTO = '<div style="height:3000px">Articolo lungo</div>';

test('YouTube: i commenti fuori schermo e le risposte aperte arrivano all\'Aiuto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const html = `<!doctype html><meta charset="utf-8"><title>Video</title><body style="margin:0;font:16px sans-serif">
${SOTTO}
<ytd-comments-header-renderer><span id="count">1.731 commenti</span></ytd-comments-header-renderer>
<ytd-comment-thread-renderer>
  <ytd-comment-view-model><a id="author-text">@luca</a><span id="published-time-text">2 giorni fa</span>
    <span id="content-text">Il montaggio è ottimo ma la musica copre la voce</span><span id="vote-count-middle">812</span></ytd-comment-view-model>
  <ytd-comment-replies-renderer><ytd-comment-view-model><a id="author-text">@anna</a>
    <span id="content-text">Sono d'accordo sulla musica 🎵</span></ytd-comment-view-model></ytd-comment-replies-renderer>
</ytd-comment-thread-renderer></body>`;
  const t = await richiestaDellAiuto(app, testServer, openTab, html);
  expect(t).toContain('Il montaggio è ottimo ma la musica copre la voce');
  expect(t).toContain('Sono d\'accordo sulla musica 🎵');
  expect(t).toContain('1.731 commenti');
});

// Le forme più comuni dei commenti fuori da YouTube e Reddit: un blog WordPress (il tema di serie), Hacker News e TikTok.
const ALTRI = {
  'blog WordPress': `<ol class="comment-list"><li id="comment-2" class="comment even thread-even depth-1">
  <article id="div-comment-2" class="comment-body"><footer class="comment-meta"><div class="comment-author vcard">
  <b class="fn">Mario Rossi</b> <span class="says">ha detto:</span></div></footer>
  <div class="comment-content"><p>Commento WordPress: la ricetta funziona anche senza burro</p></div></article></li></ol>`,
  'Hacker News': `<table class="comment-tree"><tr class="athing comtr" id="1"><td><table><tr><td class="default">
  <span class="comhead"><a class="hnuser">pg</a></span><div class="comment"><div class="commtext c00">Commento HN: the benchmark ignores warm caches</div></div>
  </td></tr></table></td></tr></table>`,
  TikTok: `<div class="DivCommentListContainer"><div class="DivCommentItemContainer"><div data-e2e="comment-level-1">
  <span data-e2e="comment-username-1">giulia</span><p data-e2e="comment-level-1"><span>Commento TikTok: dove hai comprato la giacca?</span></p>
  </div></div></div>`,
};

for (const [sito, commenti] of Object.entries(ALTRI)) {
  test(`r1 ${sito}: il commento fuori schermo arriva all'Aiuto`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const html = `<!doctype html><meta charset="utf-8"><title>Post</title><body style="margin:0;font:16px sans-serif">${SOTTO}${commenti}</body>`;
    const t = await richiestaDellAiuto(app, testServer, openTab, html);
    expect(t).toContain(/Commento [^:]+: [^<]+/.exec(commenti)[0].replace(/<.*$/, ''));
  });
}
