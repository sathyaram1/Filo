// #3018 — l'Aiuto su uno Short di YouTube: legge i commenti già caricati (anche fuori schermo, con le risposte aperte,
// solo quelli dello Short in vista) e la trascrizione che il lettore web non consegna; i commenti anche su blog, forum e
// social, marcati o no. YouTube è finto, in https sotto
// www.youtube.com (host-resolver-rules), come in tests/trascrizione-youtube.spec.mjs.

import { test as base, expect } from './fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from './helpers/immagineFirmata.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';

base.use({
  hostInPiu: ['www.youtube.com', 'old.reddit.com', 'www.reddit.com'],
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});

const SHORT = 'shortVideo1';

const commento = (autore, testo, voti = '', quando = '') => `<ytd-comment-view-model>
  <div id="header"><a id="author-text"><span>${autore}</span></a><a id="published-time-text">${quando}</a></div>
  <yt-attributed-string id="content-text"><span>${testo}</span></yt-attributed-string>
  <div id="toolbar"><span id="vote-count-middle">${voti}</span><button>Rispondi</button></div>
</ytd-comment-view-model>`;

// Lo Short di prima resta nel documento (YouTube li tiene mentre scorri): i suoi commenti non sono di questo video.
const PAGINA_SHORT = `<!doctype html><html><head><meta charset="utf-8"><title>Il pane in un minuto - YouTube</title></head>
<body style="font:14px sans-serif;margin:0">
<ytd-reel-video-renderer>
  <ytd-engagement-panel-section-list-renderer><ytd-comments-header-renderer><h2 id="count">9 commenti</h2></ytd-comments-header-renderer>
    <ytd-comment-thread-renderer>${commento('@vecchio', 'commento dello short di prima')}</ytd-comment-thread-renderer>
  </ytd-engagement-panel-section-list-renderer>
</ytd-reel-video-renderer>
<ytd-reel-video-renderer is-active>
  <div id="shorts-player" style="width:360px;height:640px;background:#222"><video></video></div>
  <ytd-engagement-panel-section-list-renderer style="display:block;height:4000px;position:relative">
    <ytd-comments-header-renderer><h2 id="count">1.731 commenti</h2></ytd-comments-header-renderer>
    <ytd-comment-thread-renderer>${commento('@anna', 'Il segreto è la biga, lo dico da anni', '12', '2 giorni fa')}
      <ytd-comment-replies-renderer><div id="expander-contents">${commento('@bruno', 'Io uso il lievito madre e viene meglio')}</div></ytd-comment-replies-renderer>
    </ytd-comment-thread-renderer>
    <ytd-comment-thread-renderer style="position:absolute;top:3500px">${commento('@carla', 'Troppo sale nella ricetta', '3', '1 ora fa')}</ytd-comment-thread-renderer>
  </ytd-engagement-panel-section-list-renderer>
</ytd-reel-video-renderer>
</body></html>`;

// La pagina /watch dello Short: il tasto CC c'è (una traccia), il pannello «Mostra trascrizione» no.
const LETTORE = {
  playabilityStatus: { status: 'OK' },
  videoDetails: { videoId: SHORT, title: 'Il pane in un minuto' },
  captions: { playerCaptionsTracklistRenderer: { captionTracks: [
    { baseUrl: `/api/timedtext?v=${SHORT}&lang=it&kind=asr&exp=xpe`, languageCode: 'it', kind: 'asr' },
  ] } },
};
const LETTORE_APP = { playabilityStatus: { status: 'OK' }, captions: { playerCaptionsTracklistRenderer: { captionTracks: [
  { baseUrl: `https://www.youtube.com/api/timedtext?v=${SHORT}&lang=it&kind=asr&app=1&fmt=srv3`, languageCode: 'it', kind: 'asr' },
] } } };

// #3018.1 — le pagine di Reddit, servite dallo stesso server https sotto old.reddit.com e www.reddit.com.
const PAGINE_HTTPS = {
  // Il Reddit vecchio: niente shreddit, i commenti sono «thing comment» annidati, il testo dentro un form.
  '/r/pane/comments/vecchio/': `<!doctype html><html><head><meta charset="utf-8"><title>Il pane in casa : pane</title></head>
<body class="listing-page comments-page" style="font:14px sans-serif">
<div id="header"><a href="/">reddit</a></div>
<div class="content" role="main">
  <div id="siteTable" class="sitetable linklisting"><div class="thing id-t3_abc link self"><p class="title"><a class="title" href="#">Il pane in casa</a></p>
    <ul class="flat-list buttons"><li class="first"><a class="bylink comments" href="#">3 comments</a></li></ul></div></div>
  <div class="commentarea">
    <div class="panestack-title"><span class="title">all 3 comments</span></div>
    <form class="usertext cloneable"><textarea name="text"></textarea><button type="submit">save</button></form>
    <div style="height:3000px"></div>
    <div id="siteTable_t3_abc" class="sitetable nestedlisting">
      <div class="thing id-t1_c1 noncollapsed comment"><div class="entry unvoted">
        <p class="tagline"><a class="author" href="#">mario</a> <span class="score unvoted">12 points</span> <time>3 hours ago</time></p>
        <form class="usertext"><div class="usertext-body md-container"><div class="md"><p>Troppo sale nella ricetta</p></div></div></form>
        <ul class="flat-list buttons"><li class="first"><a class="bylink" href="#">permalink</a></li></ul></div>
        <div class="child"><div class="sitetable listing"><div class="thing id-t1_c2 noncollapsed comment"><div class="entry unvoted">
          <p class="tagline"><a class="author" href="#">lia</a></p>
          <form class="usertext"><div class="usertext-body md-container"><div class="md"><p>Per me va bene così</p></div></div></form></div></div></div></div>
      </div>
      <div class="thing id-t1_c3 noncollapsed comment"><div class="entry unvoted"><p class="tagline"><a class="author" href="#">ugo</a></p>
        <form class="usertext"><div class="usertext-body md-container"><div class="md"><p>Ottima con la biga</p></div></div></form></div></div>
    </div>
  </div>
</div></body></html>`,
  // Il Reddit nuovo coi commenti non ancora caricati: niente lettura generica né testo della pagina al posto della forma.
  '/r/pane/comments/nuovo/': `<!doctype html><html><head><meta charset="utf-8"><title>Il pane in casa : r/pane</title></head><body>
<shreddit-app><shreddit-post><h1>Il pane in casa</h1><div class="comments-toggle">Vedi i commenti</div></shreddit-post>
<faceplate-partial id="comment-tree-loader"><div class="comment-tree-placeholder">Caricamento dei commenti nel riquadro</div></faceplate-partial>
</shreddit-app></body></html>`,
};

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'www.youtube.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const richieste = [];
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const u = new URL(req.url, 'https://www.youtube.com');
      richieste.push({ via: u.pathname + u.search, cookie: req.headers.cookie || '' });
      const html = (b) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'SID=utente; Secure; SameSite=None' }); res.end(b); };
      if (u.pathname === `/shorts/${SHORT}`) return html(PAGINA_SHORT);
      if (PAGINE_HTTPS[u.pathname]) return html(PAGINE_HTTPS[u.pathname]);
      if (u.pathname === '/watch') return html(`<!doctype html><html><body><script>var ytInitialPlayerResponse = ${JSON.stringify(LETTORE)};`
        + 'ytcfg.set({"INNERTUBE_API_KEY":"KEY123"});</script></body></html>');
      if (u.pathname === '/youtubei/v1/player' && req.method === 'POST') {
        let corpo = '';
        req.on('data', (d) => { corpo += d; });
        req.on('end', () => {
          const ok = (() => { try { return JSON.parse(corpo).context.client.clientName === 'ANDROID'; } catch (_) { return false; } })();
          res.writeHead(ok ? 200 : 400, { 'Content-Type': 'application/json' });
          res.end(ok ? JSON.stringify(LETTORE_APP) : '{}');
        });
        return undefined;
      }
      if (u.pathname === '/api/timedtext') {
        // Senza il gettone del lettore web la traccia arriva vuota; quella del lettore per app no.
        res.writeHead(200, { 'Content-Type': 'text/xml' });
        res.end(u.searchParams.get('app') === '1'
          ? '<transcript><text start="0.5">ciao, oggi il pane in un minuto</text><text start="30">la biga riposa una notte</text></transcript>' : '');
        return undefined;
      }
      res.writeHead(404); res.end();
      return undefined;
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: (p) => `https://www.youtube.com:${srv.address().port}${p}`, richieste });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

async function modelli(app, inPiu = {}) {
  await app.evaluate(async (_e, inPiu) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      ...inPiu,
    });
  }, inPiu);
}

// L'Aiuto finto risponde con quello che ha davanti: i commenti che vede e cosa dice il video.
async function aiutoFinto(app) {
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const risposta = ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const critici = /@carla[^\n]*: (Troppo sale[^\n"\\]*)/.exec(tutto);
      const video = /la biga riposa (una notte)/.exec(tutto);
      const text = `${critici ? `I critici dicono: ${critici[1]}.` : 'Non vedo commenti.'} ${video ? `Il video dice che la biga riposa ${video[1]}.` : 'Del video so solo il titolo.'}`;
      return { ...base, text: JSON.stringify({ text, status: 'done' }) };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  });
}

const idScheda = (app, pezzo) => app.evaluate(({ BrowserWindow }, p) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').includes(p));
  return t ? t.id : null;
}, pezzo);

async function chiediAllAiuto(app, shell, page, id, testo) {
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 10_000 });
  await aiuto.fill('.sn-sidebar-input textarea', testo);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  return aiuto;
}

test('l\'Aiuto su uno Short legge i commenti caricati e la trascrizione che il lettore web non dà', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(90_000);
  const page = await openTab(youtube.url(`/shorts/${SHORT}`));
  await modelli(app);
  await aiutoFinto(app);
  const inizio = Date.now();
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, SHORT), 'cosa obiettano i critici? e cosa dice il video?');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last())
    .toContainText('I critici dicono: Troppo sale nella ricetta. Il video dice che la biga riposa una notte.', { timeout: 20_000 });
  console.log(`[misura] risposta dell'Aiuto con commenti e trascrizione: ${Date.now() - inizio} ms`);

  const primo = JSON.stringify((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).toContain('Commenti della pagina: 3 (');
  expect(primo).toContain('Numero dichiarato dal sito: 1.731 commenti');
  expect(primo).toContain('- @anna · 12 mi piace · 2 giorni fa: Il segreto è la biga, lo dico da anni');
  expect(primo).toContain('↳ @bruno: Io uso il lievito madre e viene meglio');
  expect(primo, 'il commento fuori schermo c\'è').toContain('@carla · 3 mi piace · 1 ora fa: Troppo sale nella ricetta');
  expect(primo, 'lo Short di prima non c\'entra').not.toContain('commento dello short di prima');
  expect(primo).toContain('[0:00] ciao, oggi il pane in un minuto');

  const app_ = youtube.richieste.find((r) => r.via.startsWith('/youtubei/v1/player'));
  expect(app_, 'il lettore per app è stato chiesto').toBeTruthy();
  expect(app_.cookie, 'senza gli accessi del sito').toBe('');
});

test('con «L\'Aiuto legge i commenti» spento i commenti non partono', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(90_000);
  const page = await openTab(youtube.url(`/shorts/${SHORT}`));
  await modelli(app, { aiutoCommenti: { enabled: false } });
  await aiutoFinto(app);
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, SHORT), 'cosa obiettano i critici?');
  // Spento tocca solo i commenti: il video l'Aiuto continua a conoscerlo.
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last())
    .toContainText('Non vedo commenti. Il video dice che la biga riposa una notte.', { timeout: 20_000 });
  const primo = JSON.stringify((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).not.toContain('Troppo sale');
  expect(primo).not.toContain('Commenti della pagina');
});

test('l\'interruttore dei commenti sta in Preferenze con la sua stima, e spegnerlo si ricorda', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  // La foto prima delle attese: spec-su-main la scatta anche su main, dove la casella non c'è.
  await page.locator('#sec-funzioni').scrollIntoViewIfNeeded();
  await page.locator('#sec-funzioni').screenshot({ path: 'tests/.shots/aiuto-commenti-preferenze.png' });
  const casella = page.locator('#aiutoCommenti');
  await expect(casella).toBeChecked();
  const riga = page.locator('label', { has: casella });
  await expect(riga).toContainText('L\'Aiuto legge i commenti della pagina (circa 0,30 $ al mese, al più mezzo secondo in più)');
  await casella.click();
  await expect.poll(() => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    return s.aiutoCommenti && s.aiutoCommenti.enabled;
  }), { timeout: 10_000 }).toBe(false);
  // A parole: la stessa voce, dalla chat.
  const esito = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'leggi i commenti', valore: 'sì' }));
  expect(JSON.stringify(esito)).toMatch(/commenti/i);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).aiutoCommenti.enabled), { timeout: 10_000 }).toBe(true);
  await expect(casella).toBeChecked({ timeout: 10_000 });
});

test('su un sito qualunque l\'Aiuto legge i commenti scritti come tali (schema.org e role=comment)', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><title>Il blog del pane</title></head><body>
    <article><h1>Ricetta</h1><p>Testo dell'articolo.</p></article>
    <section id="commenti" style="margin-top:3000px">
      <div itemscope itemtype="https://schema.org/Comment"><span itemprop="author">Dario</span><time>ieri</time>
        <p itemprop="text">@carla Troppo sale anche per me</p>
        <div role="comment">Elena: concordo, meglio metà dose</div>
      </div>
    </section></body></html>`);
  const page = await openTab(url);
  await modelli(app);
  await aiutoFinto(app);
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.tabs.find((x) => x.url === u) || {}).id;
  }, url);
  const aiuto = await chiediAllAiuto(app, shell, page, id, 'cosa dicono nei commenti?');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toBeVisible({ timeout: 20_000 });
  const primo = JSON.stringify((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).toContain('Commenti della pagina: 2 (');
  expect(primo).toContain('- Dario · ieri: @carla Troppo sale anche per me');
  expect(primo).toContain('↳ anonimo: Elena: concordo, meglio metà dose');
});

// Quello che l'Aiuto riceve per una pagina del mini server, coi commenti a 3000 pixel sotto lo schermo.
async function primoPassoSu(app, shell, openTab, testServer, corpo) {
  const url = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><title>Post</title></head><body>
    <article><h1>Post</h1><p>Testo del post.</p></article><div style="height:3000px"></div>${corpo}</body></html>`);
  return (await chiediSu(app, shell, openTab, url)).primo;
}

async function chiediSu(app, shell, openTab, url, { impostazioni = {}, domanda = 'cosa dicono nei commenti?' } = {}) {
  const page = await openTab(url);
  await modelli(app, impostazioni);
  await aiutoFinto(app);
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.tabs.find((x) => x.url === u) || {}).id;
  }, url);
  const aiuto = await chiediAllAiuto(app, shell, page, id, domanda);
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toBeVisible({ timeout: 20_000 });
  return { aiuto, primo: JSON.stringify((await app.evaluate(() => globalThis.__visti))[0]) };
}

// Il pezzo del primo passo dentro una busta, fra la sua apertura e la sua chiusura.
function busta(primo, tipo) {
  const i = primo.indexOf(`<<<${tipo}>>>`);
  return i < 0 ? '' : primo.slice(i, primo.indexOf(`<<<FINE_${tipo}>>>`, i));
}

// r1 — i siti che non marcano i commenti: la forma generica li trova dai nomi, con le risposte e senza il modulo.
const SITI = {
  'un blog WordPress, col tema di serie': {
    corpo: `<div id="comments" class="comments-area"><h2 class="comments-title">2 commenti su “Post”</h2>
      <ol class="comment-list">
        <li id="comment-2" class="comment even thread-even depth-1"><article id="div-comment-2" class="comment-body">
          <footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Mario Rossi</b> <span class="says">ha detto:</span></div>
          <div class="comment-metadata"><a href="#c2"><time>9 dicembre</time></a></div></footer>
          <div class="comment-content"><p>La ricetta funziona anche senza burro</p></div>
          <div class="reply"><a class="comment-reply-link" href="#r">Rispondi</a></div></article>
          <ol class="children"><li id="comment-3" class="comment odd alt depth-2"><article id="div-comment-3" class="comment-body">
            <footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Lia</b> <span class="says">ha detto:</span></div></footer>
            <div class="comment-content"><p>Confermo, con l'olio</p></div></article></li></ol></li>
        <li id="comment-4" class="comment odd alt thread-odd depth-1"><article id="div-comment-4" class="comment-body">
          <footer class="comment-meta"><div class="comment-author vcard"><b class="fn">Ugo</b> <span class="says">ha detto:</span></div></footer>
          <div class="comment-content"><p>Troppo zucchero</p></div></article></li>
      </ol>
      <div id="respond" class="comment-respond"><h3 class="comment-reply-title">Lascia un commento</h3>
        <form class="comment-form"><textarea name="comment"></textarea><input name="author"><button>Invia commento</button></form></div>
    </div>`,
    righe: ['- Mario Rossi ha detto: 9 dicembre La ricetta funziona anche senza burro Rispondi', '↳ Lia ha detto: Confermo, con l\'olio', '- Ugo ha detto: Troppo zucchero'],
    conta: 3,
  },
  'Hacker News': {
    corpo: `<table class="comment-tree"><tbody>
      <tr class="athing comtr" id="1"><td><table><tbody><tr><td class="default"><span class="comhead"><a class="hnuser">pg</a></span>
        <div class="comment"><div class="commtext c00">The benchmark ignores warm caches</div></div></td></tr></tbody></table></td></tr>
      <tr class="athing comtr" id="2"><td><table><tbody><tr><td class="default"><span class="comhead"><a class="hnuser">dang</a></span>
        <div class="comment"><div class="commtext c00">Please keep it civil</div></div></td></tr></tbody></table></td></tr>
    </tbody></table>`,
    righe: ['- The benchmark ignores warm caches', '- Please keep it civil'],
    conta: 2,
  },
  'TikTok sul web': {
    corpo: `<div class="css-7whb78-DivCommentListContainer">
      <div class="css-1i7ohvi-DivCommentItemContainer"><div data-e2e="comment-level-1">
        <span data-e2e="comment-username-1">giulia</span><p data-e2e="comment-level-1"><span>dove hai comprato la giacca?</span></p></div></div>
    </div>`,
    righe: ['- giulia dove hai comprato la giacca?'],
    conta: 1,
  },
};

for (const [sito, { corpo, righe, conta }] of Object.entries(SITI)) {
  test(`su ${sito} l'Aiuto legge i commenti già caricati, anche fuori schermo`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    const primo = await primoPassoSu(app, shell, openTab, testServer, corpo);
    expect(primo).toContain(`Commenti della pagina: ${conta} (`);
    // Solo dentro la busta dei commenti: il modulo per scrivere sta anche nell'elenco degli elementi cliccabili.
    const i = primo.indexOf('COMMENTI_PAGINA');
    const busta = primo.slice(i, primo.indexOf('COMMENTI_PAGINA', i + 20));
    for (const r of righe) expect(busta).toContain(r);
    expect(busta, 'il modulo per scrivere non è un commento').not.toContain('Invia commento');
    expect(busta, 'il titolo della sezione nemmeno').not.toContain('2 commenti su');
    expect(busta, 'un autore che non si sa non si inventa').not.toContain('anonimo');
  });
}

// r5 — la forma di Reddit: autore e voti dagli attributi, la risposta dalla profondità.
test('su Reddit l\'Aiuto legge autore, voti e risposte dei commenti caricati', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const primo = await primoPassoSu(app, shell, openTab, testServer, `<shreddit-comment-tree>
    <shreddit-comment author="spez" score="42" depth="0"><div slot="comment"><p>Il nuovo layout è più lento</p></div>
      <shreddit-comment author="kn0thing" score="7" depth="1"><div slot="comment"><p>Da me no</p></div></shreddit-comment>
    </shreddit-comment></shreddit-comment-tree>`);
  expect(primo).toContain('Commenti della pagina: 2 (');
  expect(primo).toContain('- spez · 42 mi piace: Il nuovo layout è più lento');
  expect(primo).toContain('↳ kn0thing · 7 mi piace: Da me no');
  expect(primo, 'il testo della risposta non finisce in quello del commento').not.toContain('più lento Da me no');
});

// r6 — oltre il tetto la pagina conta quelli che lascia fuori, e il modello lo sa: mai un taglio muto.
test('una pagina con più commenti di quanti ne stanno: il modello sa quanti ne restano fuori', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const TANTI = 120;
  const commenti = Array.from({ length: TANTI }, (_, i) => `<div role="comment">c${i} ${'parola '.repeat(70)}</div>`).join('');
  const primo = await primoPassoSu(app, shell, openTab, testServer, commenti);
  const riga = primo.slice(primo.indexOf('Commenti della pagina'), primo.indexOf('Commenti della pagina') + 400);
  const CONTO = /Commenti della pagina: (\d+) \(.*?Altri (\d+) commenti caricati non ci stanno e restano fuori: se te ne chiedono, di' che hai letto solo i primi (\d+)/;
  expect(riga, 'il conto di quelli fuori c\'è').toMatch(CONTO);
  const m = CONTO.exec(riga);
  const [presi, fuori, primi] = [Number(m[1]), Number(m[2]), Number(m[3])];
  expect(presi).toBe(primi);
  expect(presi + fuori).toBe(TANTI);
  expect(fuori).toBeGreaterThan(0);
  expect(primo).toContain(`c${presi - 1} parola`);
  expect(primo).not.toContain(`c${presi} parola`);
});

// #3018.1 — X, Facebook, Instagram, Discourse: classi generate a caso e parole loro, nessun «comment» nel codice.
const POST_X = `<!doctype html><html><head><meta charset="utf-8"><title>Anna su X: "La biga va fatta il giorno prima"</title></head>
<body style="font:14px sans-serif;margin:0">
<div id="react-root"><div class="css-175oi2r r-13awgt0">
  <nav role="navigation" class="css-175oi2r r-1habvwh"><a href="#">Home</a> <a href="#">Esplora</a></nav>
  <main role="main" class="css-175oi2r r-1oszu61"><section aria-labelledby="titolo" class="css-175oi2r">
    <article data-testid="tweet" class="css-175oi2r r-18u37iz"><div data-testid="User-Name"><span>Anna</span> <span>@anna</span></div>
      <div data-testid="tweetText" lang="it"><span>La biga va fatta il giorno prima</span></div></article>
    <div style="height:3000px"></div>
    <div data-testid="cellInnerDiv"><article data-testid="tweet" class="css-175oi2r r-18u37iz">
      <div><span data-testid="User-Name">Carla @carla</span> <span data-testid="tweetText" lang="it">In risposta a @anna: Troppo sale nella ricetta</span></div></article></div>
    <div data-testid="cellInnerDiv"><article data-testid="tweet" class="css-175oi2r r-18u37iz">
      <div data-testid="User-Name"><span>Dario</span> <span>@dario</span></div>
      <div data-testid="tweetText" lang="it"><span>Io la lascio due giorni</span></div></article></div>
  </section></main>
</div></div>
<div style="display:none">testo nascosto della pagina</div>
</body></html>`;

test('su X l\'Aiuto legge le risposte già caricate fuori schermo, dal testo della pagina', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const inizio = Date.now();
  const { aiuto, primo } = await chiediSu(app, shell, openTab, testServer.html(POST_X), { domanda: 'cosa rispondono?' });
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('I critici dicono: Troppo sale nella ricetta.', { timeout: 20_000 });
  console.log(`[misura] risposta dell'Aiuto col testo della pagina: ${Date.now() - inizio} ms`);
  expect(primo).toContain('Testo della pagina: Filo non vi ha riconosciuto commenti');
  const testo = busta(primo, 'TESTO_IN_PAGINA');
  expect(testo, 'la risposta fuori schermo c\'è').toContain('In risposta a @anna: Troppo sale nella ricetta');
  expect(testo).toContain('Io la lascio due giorni');
  expect(testo).toContain('La biga va fatta il giorno prima');
  expect(testo, 'quello che la pagina nasconde no').not.toContain('testo nascosto della pagina');
  expect(primo).not.toContain('Commenti della pagina');
});

test('con «L\'Aiuto legge i commenti» spento nemmeno il testo della pagina parte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { primo } = await chiediSu(app, shell, openTab, testServer.html(POST_X), { impostazioni: { aiutoCommenti: { enabled: false } } });
  expect(primo).not.toContain('Testo della pagina');
  expect(primo).not.toContain('Io la lascio due giorni');
});

test('su Facebook coi commenti aperti in un dialogo, l\'Aiuto legge prima il dialogo e poi il feed dietro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><title>Facebook</title></head><body style="margin:0">
    <div class="x9f619 x1n2onr6"><div role="main" class="x78zum5"><div role="article" class="x1yztbdb">Post del feed dietro al dialogo</div></div></div>
    <div class="x1uvtmcs x4k7w5x"><div role="dialog" aria-modal="true" class="x1n2onr6 x1ja2u2z" style="position:fixed;inset:20px;overflow:auto;background:#fff">
      <div class="xdj266r"><span>Giulia</span><div dir="auto">Ho sfornato il primo pane!</div></div>
      <div style="height:3000px"></div>
      <div role="article" aria-label="Commento di Marco" class="x1n2onr6 x1iorvi4"><span>Marco</span><div dir="auto">Troppo sale nella ricetta</div></div>
    </div></div></body></html>`);
  const { primo } = await chiediSu(app, shell, openTab, url);
  const testo = busta(primo, 'TESTO_IN_PAGINA');
  expect(testo).toContain('Ho sfornato il primo pane!');
  expect(testo, 'il commento sotto nel dialogo c\'è').toContain('Troppo sale nella ricetta');
  // Il dialogo in testa resta dentro il tetto; il feed segue, perché un dialogo può essere solo l'avviso dei cookie.
  expect(testo.indexOf('Troppo sale nella ricetta')).toBeLessThan(testo.indexOf('Post del feed dietro al dialogo'));
  expect(testo.split('Ho sfornato il primo pane!').length, 'il dialogo una volta sola').toBe(2);
});

test('una pagina coi commenti riconosciuti non manda anche il testo della pagina', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const primo = await primoPassoSu(app, shell, openTab, testServer, '<div role="comment">Elena: concordo</div>');
  expect(primo).toContain('Commenti della pagina: 1 (');
  expect(primo).not.toContain('Testo della pagina');
});

test('su old.reddit.com l\'Aiuto legge i commenti, anche quelli sotto lo schermo e le risposte', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(90_000);
  const url = youtube.url('/r/pane/comments/vecchio/').replace('www.youtube.com', 'old.reddit.com');
  const { primo } = await chiediSu(app, shell, openTab, url);
  expect(primo).toContain('Commenti della pagina: 3 (');
  const commenti = busta(primo, 'COMMENTI_PAGINA');
  expect(commenti).toContain('Troppo sale nella ricetta');
  // Il primo passo è JSON: gli a capo della busta sono «\n» scritti.
  const righe = commenti.split('\\n');
  expect(righe).toContain('    ↳ lia Per me va bene così');
  expect(commenti).toContain('Ottima con la biga');
  expect(righe.filter((r) => r.includes('Troppo sale') && r.includes('Per me va bene')), 'il testo della risposta non finisce in quello del commento').toEqual([]);
});

test('sul Reddit nuovo senza commenti caricati non si legge rumore al posto dei commenti', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(90_000);
  const url = youtube.url('/r/pane/comments/nuovo/').replace('www.youtube.com', 'www.reddit.com');
  const { primo } = await chiediSu(app, shell, openTab, url);
  expect(primo).not.toContain('Commenti della pagina');
  expect(primo).not.toContain('Testo della pagina');
});
