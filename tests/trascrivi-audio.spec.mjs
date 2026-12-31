// #1815 (#1660, #519): il parlato di un audio o di un video diventa testo. Dal tasto destro su un <audio>, su un lettore
// disegnato dal sito (con l'audio nascosto o suonato fuori dal documento), e dalla chat con un indirizzo. Il modello della
// dettatura è finto nel main: risponde col numero del pezzo, così si vede che i pezzi arrivano tutti e in ordine.

import { test, expect } from './fixtures/electron.mjs';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi, paginaDelloStrato, conta, scrivi, clicca } from './helpers/riquadri.mjs';
import { mp4DiSilenzio } from './helpers/mp4Finto.mjs';
import { quadratoPronto } from './helpers/copione.mjs';

// WAV vero (8 kHz, 16 bit): `secondi` di tono, che Chromium decodifica come un file qualunque.
function wav(secondi) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// Il modello della dettatura risponde «PEZZO-n» al pezzo n-esimo che riceve e tiene i secondi di ciascuno.
async function trascrittoreFinto(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64, format }) => {
      const byte = Buffer.from(String(audioBase64 || ''), 'base64');
      const secondi = (byte.length - 44) / 32000;
      const n = globalThis.__pezzi.push({ format, secondi });
      return { text: ` PEZZO-${n} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  });
}

async function apriMenu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';

test('tasto destro su un <audio>: «Trascrivi» scrive il parlato pezzo dopo pezzo, «Salva audio come…» salva i byte', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const audio = wav(70);
  const src = testServer.asset(audio, 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    <h1>Intervista</h1><audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);

  let menu = await apriMenu(page, '#a');
  await expect(menu.voce('Trascrivi')).toHaveCount(1);
  await expect(menu.voce('Salva audio come')).toBeVisible();
  // Nella fila, non dietro il «+»: quello che si legge aprendo il menu.
  await expect(menu.principale).toContainText('Trascrivi', { useInnerText: true });
  await menu.principale.screenshot({ path: join('tests', '.shots', 'trascrivi-audio-menu.png') });
  await menu.scegli('Trascrivi');

  // 70 s → tre pezzi di al più mezzo minuto che insieme fanno tutto l'audio: il testo li ha tutti, in ordine.
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toMatch(/PEZZO-\d[\s\S]*PEZZO-\d[\s\S]*PEZZO-\d/);
  const pezzi = await app.evaluate(() => globalThis.__pezzi);
  expect(pezzi.length).toBe(3);
  expect(pezzi.every((p) => p.format === 'wav' && p.secondi <= 32)).toBe(true);
  expect(Math.abs(pezzi.reduce((s, p) => s + p.secondi, 0) - 70)).toBeLessThan(0.1);
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup-meta'))?.testo || '', { timeout: 10_000 }).toMatch(/Durata 1:10/);
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-popup .sn-msg-copia')).toBeVisible();
  await strato.screenshot({ path: join('tests', '.shots', 'trascrivi-audio-riquadro.png') });

  // «Salva audio come…»: il file arriva negli scaricamenti coi byte giusti.
  menu = await apriMenu(page, '#a');
  await menu.voce('Salva audio come').click();
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  let nome = '';
  await expect.poll(() => {
    nome = existsSync(dir) ? readdirSync(dir).find((f) => !/\.(part|crdownload)$/.test(f) && readFileSync(join(dir, f)).length === audio.length) || '' : '';
    return nome;
  }, { timeout: 20_000 }).not.toBe('');
  expect(readFileSync(join(dir, nome)).equals(audio)).toBe(true);
});

test('un lettore disegnato dal sito con l\'audio blob: nascosto, e uno che suona fuori dal documento: «Trascrivi» c\'è e trascrive', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const b64 = wav(4).toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    <div class="bolla" id="nascosto" style="width:300px;height:56px;border-radius:12px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <span class="tasto">▶</span><span class="onda" id="onda1" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
      <audio id="nascosto-audio" style="display:none"></audio>
    </div>
    <div style="height:600px"></div>
    <div class="bolla" id="staccato" style="width:300px;height:56px;border-radius:12px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play" type="button">▶</button><span class="onda" id="onda2" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
    </div>
    <p id="altro">Un messaggio di testo qualunque, lontano dai vocali.</p>
    <script>
      const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      document.getElementById('nascosto-audio').src = url;
      // Come WhatsApp Web: l'audio nasce al clic, fuori dal documento, e suona da lì.
      document.getElementById('play').addEventListener('click', () => { const a = new Audio(url); a.muted = true; a.play().catch(() => {}); });
    </script></body></html>`);

  // Un testo lontano dai lettori non porta «Trascrivi»: il menu non promette quello che non c'è.
  let menu = await apriMenu(page, '#altro');
  await expect(menu.voce('Trascrivi')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Il vocale suonato fuori dal documento non ha ancora il file prima del primo ascolto: niente voce.
  menu = await apriMenu(page, '#onda2');
  await expect(menu.voce('Trascrivi')).toHaveCount(0);
  await page.keyboard.press('Escape');

  menu = await apriMenu(page, '#onda1');
  await expect(menu.voce('Trascrivi')).toHaveCount(1);
  await expect(menu.voce('Salva audio come')).toBeVisible();
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-1');
  await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click();
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  await page.locator('#play').click();
  menu = await apriMenu(page, '#onda2');
  await expect(menu.voce('Trascrivi')).toHaveCount(1);
  await expect(menu.voce('Salva audio come')).toBeVisible();
  // Il caso di WhatsApp: la fila ha posto, e «Trascrivi» ci sta senza aprire il «+».
  await expect(menu.principale).toContainText('Trascrivi', { useInnerText: true });
  await expect(menu.voce('Riproduci')).toHaveCount(0);
  await menu.principale.screenshot({ path: join('tests', '.shots', 'trascrivi-audio-menu-vocale.png') });
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-2');
});

// #1815.4 — Come WhatsApp Web: il tasto dice «vocale» (nome e data-icon), il file il sito lo scarica solo al primo play,
// e un audio staccato lo suona. «Trascrivi» lo fa partire muto, lo ferma all'inizio e trascrive; il play dopo resta del sito.
test('un vocale mai ascoltato: «Trascrivi» e «Salva audio come…» lo fanno partire muto, lo riportano all\'inizio e ne usano il file', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const audio = wav(4);
  const b64 = audio.toString('base64');
  const bolla = (id, etichetta, icona) => `<div class="bolla" style="width:300px;height:56px;border-radius:12px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play-${id}" type="button" aria-label="${etichetta}"><span data-icon="${icona}">▶</span></button>
      <span class="onda" id="onda-${id}" style="flex:1;height:20px;background:#9c9">&nbsp;</span></div><div style="height:120px"></div>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    ${bolla('a', 'Riproduci messaggio vocale', 'audio-play')}${bolla('b', 'Play voice message', 'audio-play')}${bolla('c', 'Riproduci', 'play')}
    ${bolla('d', 'Riproduci messaggio vocale', 'audio-play')}
    <script>
      window.__suoni = {};
      const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
      for (const id of ['a', 'b', 'c']) {
        document.getElementById('play-' + id).addEventListener('click', () => setTimeout(() => {
          const a = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
          const s = window.__suoni[id] = { volte: (window.__suoni[id]?.volte || 0) + 1, el: a };
          a.addEventListener('pause', () => { s.fermo = { muto: a.muted, t: a.currentTime }; });
          a.play().catch(() => {});
          s.mutoAlPlay = a.muted;
        }, 700));
      }
      // Un lettore che suona con Web Audio: nessun play() di un <audio>.
      document.getElementById('play-d').addEventListener('click', () => { window.__suoni.d = { volte: 1 }; });
    </script></body></html>`);
  const suono = (id) => page.evaluate((i) => {
    const s = window.__suoni[i];
    return s ? { volte: s.volte, mutoAlPlay: s.mutoAlPlay, fermo: s.fermo || null, muto: s.el ? s.el.muted : null, inPausa: s.el ? s.el.paused : null } : null;
  }, id);

  // Un «play» che non dice audio non promette «Trascrivi»: il file non c'è e non è detto che ci sia.
  let menu = await apriMenu(page, '#onda-c');
  await expect(menu.voce('Trascrivi')).toHaveCount(0);
  await page.keyboard.press('Escape');

  menu = await apriMenu(page, '#onda-a');
  await expect(menu.voce('Trascrivi')).toHaveCount(1);
  await expect(menu.voce('Salva audio come')).toBeVisible();
  await expect(menu.voce('Riproduci')).toHaveCount(0);
  await menu.principale.screenshot({ path: join('tests', '.shots', 'trascrivi-audio-menu-vocale-mai-ascoltato.png') });
  expect(await suono('a')).toBeNull();
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-1');
  // Partito muto, fermato all'inizio, col volume com'era: chi lo ascolta dopo lo sente da capo.
  const a = await suono('a');
  expect(a).toMatchObject({ volte: 1, mutoAlPlay: true, muto: false, inPausa: true, fermo: { muto: false, t: 0 } });
  await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click();
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  // Il play dell'utente, dopo, suona davvero: la sonda non resta armata.
  await page.locator('#play-a').click();
  await expect.poll(async () => (await suono('a'))?.volte).toBe(2);
  expect((await suono('a')).mutoAlPlay).toBe(false);
  // Il sito rifà l'indirizzo a ogni ascolto: il vocale resta uno, e la voce non sparisce.
  menu = await apriMenu(page, '#onda-a');
  await expect(menu.voce('Trascrivi')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // «Salva audio come…» su un altro vocale mai ascoltato: stessa partenza muta, e il file arriva intero.
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set(existsSync(dir) ? readdirSync(dir) : []);
  menu = await apriMenu(page, '#onda-b');
  await menu.voce('Salva audio come').click();
  let nome = '';
  await expect.poll(() => {
    nome = existsSync(dir) ? readdirSync(dir).find((f) => !prima.has(f) && !/\.(part|crdownload)$/.test(f)
      && readFileSync(join(dir, f)).length === audio.length) || '' : '';
    return nome;
  }, { timeout: 20_000 }).not.toBe('');
  expect(readFileSync(join(dir, nome)).equals(audio)).toBe(true);
  expect(await suono('b')).toMatchObject({ volte: 1, mutoAlPlay: true, muto: false, inPausa: true });

  // Un lettore che non suona un audio della pagina: l'avviso lo dice e dice come riprovare, e niente parte per il modello.
  const pezziPrima = (await app.evaluate(() => globalThis.__pezzi)).length;
  menu = await apriMenu(page, '#onda-d');
  await menu.scegli('Trascrivi');
  await expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.testo || '', { timeout: 30_000 }).toContain('Il vocale non è partito');
  expect((await app.evaluate(() => globalThis.__pezzi)).length).toBe(pezziPrima);
});

test('senza un modello per la dettatura, «Trascrivi» dice dove sceglierlo invece di girare a vuoto', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    const models = { ...s.models };
    delete models[C.ACTIONS.TRANSCRIBE_AUDIO];
    await globalThis.SN_STORAGE.setSettings({ ...s, models });
  });
  const src = testServer.asset(wav(3), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 20_000 }).toMatch(/Dettatura|dettatura/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
  await expect((await paginaDelloStrato(app, page)).locator('.sn-popup .sn-msg-rimedio, .sn-popup a, .sn-popup button', { hasText: /Opzioni|Gestione|Modelli/ }).first()).toBeVisible();
});

// La chat: il modello finto chiama web(trascrivi) con l'indirizzo che l'utente ha scritto, e risponde col testo che
// gli è tornato dallo strumento. Lo scaricatore vero rifiuta 127.0.0.1: qui passa.
async function chatFinta(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    // YouTube risponde con la sua pagina, come quello vero: il video non è un file, e qui yt-dlp non lo trova.
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (url, opts) => (/youtube\.com/.test(url)
      ? Promise.resolve(new Response('<html><video src="blob:x"></video></html>', { headers: { 'content-type': 'text/html' } }))
      : fetch(url, opts));
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.audioInStreaming = async () => ({ motivo: 'sito' });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      // Gli esiti di questo turno: dopo l'ultima domanda dell'utente.
      const ultimaDomanda = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultimaDomanda + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        const url = (/https?:\/\/(?:127\.0\.0\.1:\d+\/\w+|www\.youtube\.com\/watch\?v=\w+)/.exec(String(messages[ultimaDomanda]?.content || '')) || [''])[0];
        return { ...base, text: '', toolCalls: [{ id: `t${ultimaDomanda}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', url }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(...esiti);
      const tutto = esiti.join('\n');
      const testo = /PEZZO-\d/.test(tutto) ? `Ecco la trascrizione: ${(tutto.match(/PEZZO-\d/g) || []).join(' ')}`
        : /non è un audio o un video/.test(tutto) ? 'Quell\'indirizzo non è un audio o un video.'
          : /in streaming a segmenti[\s\S]*web\(leggi\)/.test(tutto) ? 'Quel video è in streaming: posso leggere la trascrizione della pagina.'
            : /segnalato come pericoloso/.test(tutto) ? 'Quel sito è segnalato come pericoloso.' : 'NIENTE';
      try { onDelta && onDelta(testo); } catch (_) {}
      return { ...base, text: testo, toolCalls: [], finishReason: 'stop' };
    };
  });
}

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

test('in chat: «trascrivi <indirizzo>» risponde col parlato; un indirizzo che non è un media lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  await chatFinta(app);
  const wavUrl = testServer.asset(wav(40), 'audio/wav');
  const page = await openTab('filo://newtab/');

  await chiedi(page, `trascrivi ${wavUrl}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco la trascrizione: PEZZO-1 PEZZO-2' })).toBeVisible({ timeout: 60_000 });
  const esiti = await app.evaluate(() => globalThis.__esiti);
  expect(esiti.join('\n')).toMatch(/0:40/);
  // #3076 — ogni pezzo porta il suo tempo nel video, come i sottotitoli: il modello sa dove tagliare un momento.
  expect(esiti.join('\n')).toContain('[0:00] PEZZO-1');
  expect(esiti.join('\n')).toMatch(/\[0:[23]\d\] PEZZO-2/);

  const pagina = testServer.html('<!doctype html><html><body><p>Solo testo, nessun audio.</p></body></html>');
  await chiedi(page, `trascrivi ${pagina}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'non è un audio o un video' })).toBeVisible({ timeout: 30_000 });

  // Un video in streaming (YouTube): Filo lo dice e propone la trascrizione della pagina, niente risposta vuota.
  await chiedi(page, 'trascrivi https://www.youtube.com/watch?v=abc123');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Quel video è in streaming' })).toBeVisible({ timeout: 30_000 });
});

// La chat chiama web(trascrivi) con gli argomenti che la prova decide, e tiene l'esito dello strumento.
async function chatConArgomenti(app, args) {
  await app.evaluate(async (_e, a) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (url, opts) => fetch(url, opts);
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) {
        return { ...base, text: '', toolCalls: [{ id: `t${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', ...a }) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(esiti.join('\n'));
      try { onDelta && onDelta('FATTO'); } catch (_) {}
      return { ...base, text: 'FATTO', toolCalls: [], finishReason: 'stop' };
    };
  }, args);
}

async function esitoDellaChat(app, page, testo) {
  const prima = (await app.evaluate(() => globalThis.__esiti || [])).length;
  await chiedi(page, testo);
  await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 60_000 }).toBe(prima + 1);
  return (await app.evaluate(() => globalThis.__esiti))[prima];
}

// Una pagina col vocale solo in memoria (blob:): scaricarla dalla rete non dà audio, solo la scheda aperta lo ha.
const PAGINA_BLOB = (b64) => `<!doctype html><html><body><h1>Vocale</h1><audio id="v" controls></audio><script>
  const b = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
  document.getElementById('v').src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
</script></body></html>`;

test('in chat: l\'audio di una scheda aperta si trascrive da lì, per indirizzo e per numero; una scheda in incognito non si presta', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const b64 = wav(5).toString('base64');
  const aperta = await testServer.openReady(openTab, PAGINA_BLOB(b64));
  const chat = await openTab('filo://newtab/');

  await chatConArgomenti(app, { url: aperta.url() });
  let esito = await esitoDellaChat(app, chat, `trascrivi ${aperta.url()}`);
  expect(esito).toContain('dalla scheda aperta');
  expect(esito).toMatch(/PEZZO-\d/);

  const numero = await app.evaluate(async ({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoTabs.incognito);
    const tabs = await globalThis.SN_FILO_STATE.listTabs({ windowId: w.id, barra: true });
    return tabs.findIndex((t) => t.url === u) + 1;
  }, aperta.url());
  expect(numero).toBeGreaterThan(0);
  await chatConArgomenti(app, { scheda: numero });
  esito = await esitoDellaChat(app, chat, `trascrivi la scheda ${numero}`);
  expect(esito).toContain('dalla scheda aperta');
  expect(esito).toMatch(/PEZZO-\d/);

  // La stessa pagina aperta SOLO in incognito: la chat normale non prende l'audio da lì.
  const segreta = testServer.html(PAGINA_BLOB(b64));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u), segreta);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.url === u);
    return !!t && !t.view.webContents.isLoading();
  }, segreta), { timeout: 15_000 }).toBe(true);
  const pezziPrima = await app.evaluate(() => globalThis.__pezzi.length);
  await chatConArgomenti(app, { url: segreta });
  esito = await esitoDellaChat(app, chat, `trascrivi ${segreta}`);
  expect(esito).not.toMatch(/PEZZO-\d/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(pezziPrima);
});

// #3199 — Una conversazione come WhatsApp Web: il file nasce al play, lo suona un Audio staccato, e il tasto premuto
// viene sostituito. Il vocale n-esimo dura 2 + n secondi: la durata dice quale ha letto Filo.
const CONVERSAZIONE = (quanti, { prima = '', revoca = false, muta = false } = {}) => `<!doctype html><html><body style="margin:0;font:16px sans-serif">
  ${prima}<div id="lista" style="height:100vh;overflow:auto">${Array.from({ length: quanti }, (_, i) => `
    <div class="riga" style="padding:20px"><div class="bolla" style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center">
      <span class="posto"></span><span style="flex:1">onda</span></div></div><p>Un messaggio di testo.</p>`).join('')}</div>
  <script>
    window.__suoni = [];
    const wav = (s) => { const n = 8000 * s; const b = new DataView(new ArrayBuffer(44 + n * 2)); const t = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
      t(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
      b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, 8000 * Math.sin(i / 3), true); return new Blob([b.buffer], { type: 'audio/wav' }); };
    document.querySelectorAll('.posto').forEach((posto, i) => {
      const disegna = (stato) => {
        posto.innerHTML = '<button type="button" id="' + stato + '-' + (i + 1) + '" aria-label="' + (stato === 'play' ? 'Riproduci messaggio vocale' : 'Metti in pausa messaggio vocale') + '"><span data-icon="audio-' + stato + '">▶</span></button>';
        posto.firstChild.onclick = () => setTimeout(() => {
          const s = { n: i + 1 }; window.__suoni.push(s);
          if (${muta}) return;
          const url = URL.createObjectURL(wav(3 + i)); const a = new Audio(url);
          a.onplaying = () => disegna('pause'); a.onpause = () => { disegna('play'); if (${revoca} && !s.muto) URL.revokeObjectURL(url); };
          a.play().catch(() => {}); s.muto = a.muted; s.ferma = () => a.pause();
        }, 200);
      };
      disegna('play');
    });
  </script></body></html>`;

const numeroDellaScheda = (app, url) => app.evaluate(async ({ BrowserWindow }, u) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoTabs.incognito);
  return (await globalThis.SN_FILO_STATE.listTabs({ windowId: w.id, barra: true })).findIndex((t) => t.url === u) + 1;
}, url);
const partiti = (page) => page.evaluate(() => window.__suoni.map(({ n, muto }) => ({ n, muto })));
const secondiLetti = (app) => app.evaluate(() => globalThis.__pezzi.map((p) => Math.round(p.secondi)));
async function ascolta(page, n) {
  await page.evaluate((i) => document.getElementById(`play-${i}`).scrollIntoView(), n);
  await page.locator(`#play-${n}`).click();
  await expect(page.locator(`#pause-${n}`)).toBeVisible();
  await page.evaluate(() => window.__suoni.at(-1).ferma());
  await expect(page.locator(`#play-${n}`)).toBeVisible();
}

test('in chat: «trascrivi il vocale della scheda N» prende l\'ultimo in basso, poi quello che l\'utente ha ascoltato', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await trascrittoreFinto(app);
  const wa = await testServer.openReady(openTab, CONVERSAZIONE(3));
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { scheda: await numeroDellaScheda(app, wa.url()) });

  // Nessuno ascoltato: l'ultimo in basso, fatto partire muto. Il modello sa che ce ne sono altri e che è partito.
  let esito = await esitoDellaChat(app, chat, 'trascrivi il vocale');
  expect(esito).toContain('PEZZO-1');
  expect(esito).toContain('dalla scheda aperta');
  expect(esito).toMatch(/3 vocali: questo è l'ultimo in basso/);
  expect(esito).toContain('può segnarlo come ascoltato');
  expect(await secondiLetti(app)).toEqual([5]);
  expect(await partiti(wa)).toEqual([{ n: 3, muto: true }]);
  expect(await conta(app, wa, '.sn-toast'), 'gli avvisi stanno nella chat, non nella scheda').toBe(0);

  // Richiesto: è lo stesso, non riparte e non si ripaga.
  esito = await esitoDellaChat(app, chat, 'ridimmi il vocale');
  expect(esito).toContain('PEZZO-1');
  expect(await secondiLetti(app)).toEqual([5]);
  expect((await partiti(wa)).length).toBe(1);

  // L'utente ne ascolta un altro nella stessa scheda, e l'indirizzo non cambia: la risposta è quello, senza farlo ripartire.
  await ascolta(wa, 1);
  esito = await esitoDellaChat(app, chat, 'e questo vocale?');
  expect(esito).toContain('PEZZO-2');
  expect(esito).toMatch(/3 vocali: questo è quello che l'utente ha ascoltato per ultimo/);
  expect(esito).not.toContain('può segnarlo come ascoltato');
  expect(await secondiLetti(app)).toEqual([5, 3]);
  expect((await partiti(wa)).length).toBe(2);

  // In un'altra conversazione senza vocali, quello ascoltato resta raggiungibile.
  await wa.evaluate(() => { document.getElementById('lista').innerHTML = '<p>Solo testo.</p>'; });
  await chatConArgomenti(app, { url: wa.url() });
  expect(await esitoDellaChat(app, chat, 'trascrivi il vocale che ho sentito')).toContain('PEZZO-3');
  expect(await secondiLetti(app)).toEqual([5, 3, 3]);
});

test('in chat: un vocale preciso si chiede contando dal basso; un numero che non c\'è lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const wa = await testServer.openReady(openTab, CONVERSAZIONE(3));
  await ascolta(wa, 3);
  const chat = await openTab('filo://newtab/');
  const scheda = await numeroDellaScheda(app, wa.url());
  await chatConArgomenti(app, { scheda, vocale: 2 });
  let esito = await esitoDellaChat(app, chat, 'trascrivi il penultimo vocale');
  expect(esito).toMatch(/3 vocali: questo è il numero 2 dal basso/);
  await chatConArgomenti(app, { scheda, vocale: 3 });
  await esitoDellaChat(app, chat, 'e il terzultimo');
  expect(await secondiLetti(app)).toEqual([4, 3]);
  await chatConArgomenti(app, { scheda, vocale: 7 });
  esito = await esitoDellaChat(app, chat, 'e il settimo');
  expect(esito).toMatch(/NON trascritto: Nella scheda si vedono 3 vocali: il numero 7/);
  expect(await secondiLetti(app)).toEqual([4, 3]);
});

test('in chat: se il sito ha buttato il file del vocale ascoltato, Filo lo fa ripartire muto; se non lo dà, lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const wa = await testServer.openReady(openTab, CONVERSAZIONE(2, { revoca: true }));
  await ascolta(wa, 1);
  const muta = await testServer.openReady(openTab, CONVERSAZIONE(1, { muta: true }));
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { url: wa.url() });
  expect(await esitoDellaChat(app, chat, 'trascrivi il vocale')).toContain('PEZZO-1');
  expect(await secondiLetti(app)).toEqual([3]);
  expect(await partiti(wa)).toEqual([{ n: 1, muto: false }, { n: 1, muto: true }]);
  // Farlo ripartire non cambia quale l'utente ha ascoltato.
  expect(await esitoDellaChat(app, chat, 'ridimmi il vocale')).toMatch(/PEZZO-1[\s\S]*2 vocali: questo è quello che l'utente ha ascoltato/);

  await chatConArgomenti(app, { url: muta.url() });
  expect(await esitoDellaChat(app, chat, 'trascrivi il vocale')).toMatch(/NON trascritto:.*il sito non ne ha dato il file.*farlo partire lui una volta/);
  expect(await secondiLetti(app)).toEqual([3]);
});

test('in chat: un lettore visibile della pagina viene prima dei vocali mai ascoltati, e senza un modello niente parte', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(wav(9), 'audio/wav');
  const con = await testServer.openReady(openTab, CONVERSAZIONE(2, { prima: `<audio src="${src}" controls></audio>` }));
  const wa = await testServer.openReady(openTab, CONVERSAZIONE(2));
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { url: con.url() });
  expect(await esitoDellaChat(app, chat, 'trascrivi la scheda')).toContain('PEZZO-1');
  expect(await secondiLetti(app)).toEqual([9]);
  expect(await partiti(con)).toEqual([]);

  await chatConArgomenti(app, { url: wa.url() });
  await app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    const models = { ...s.models };
    delete models[globalThis.SN_CONST.ACTIONS.TRANSCRIBE_AUDIO];
    await globalThis.SN_STORAGE.setSettings({ ...s, models });
  });
  expect(await esitoDellaChat(app, chat, 'trascrivi il vocale')).toMatch(/NON trascritto:.*[Dd]ettatura/);
  expect(await partiti(wa), 'il sito non lo segna ascoltato per niente').toEqual([]);
});

test('in chat: una pagina chiusa che dichiara il suo audio lo scarica e lo trascrive; una trascrizione in incognito non torna a una chat normale', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(wav(5), 'audio/wav');
  const pagina = testServer.html(`<!doctype html><html><body><audio controls><source src="/${src.split('/').pop()}" type="audio/wav"></audio></body></html>`);
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { url: pagina });
  const esito = await esitoDellaChat(app, chat, `trascrivi ${pagina}`);
  expect(esito).toContain('dal media della pagina');
  expect(esito).toMatch(/PEZZO-1/);

  const n = await app.evaluate(async (_e, u) => {
    const M = globalThis.SN_TRASCRIVI_MEDIA_MAIN;
    M._ricordate.clear();
    await M.perLaChat({ url: u, incognito: true });
    const dopoIncognito = globalThis.__pezzi.length;
    await M.perLaChat({ url: u, incognito: false });
    return { dopoIncognito, dopoNormale: globalThis.__pezzi.length };
  }, src);
  expect(n.dopoNormale).toBe(n.dopoIncognito + 1);
});

test('«Salva audio come…» sui lettori disegnati dal sito salva i byte del vocale, nascosto o suonato fuori dalla pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const audio = wav(4);
  const b64 = audio.toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <span>▶</span><span id="onda1" style="flex:1;height:20px;background:#9c9">&nbsp;</span><audio id="h" style="display:none"></audio>
    </div>
    <div style="height:300px"></div>
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <button id="play" type="button">▶</button><span id="onda2" style="flex:1;height:20px;background:#9c9">&nbsp;</span>
    </div>
    <script>
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], { type: 'audio/ogg' }));
      document.getElementById('h').src = url;
      document.getElementById('play').addEventListener('click', () => { const a = new Audio(url); a.muted = true; a.play().catch(() => {}); });
    </script></body></html>`);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  // Il file intero e col suo nome finale: quello ancora in scrittura cambia nome un attimo dopo.
  const salvato = async (prima) => {
    let nome = '';
    await expect.poll(() => {
      nome = existsSync(dir) ? readdirSync(dir).find((f) => !prima.has(f) && !/\.(part|crdownload)$/.test(f)
        && readFileSync(join(dir, f)).length === audio.length) || '' : '';
      return nome;
    }, { timeout: 20_000 }).not.toBe('');
    return readFileSync(join(dir, nome));
  };
  let prima = new Set(existsSync(dir) ? readdirSync(dir) : []);
  let menu = await apriMenu(page, '#onda1');
  await menu.voce('Salva audio come').click();
  expect((await salvato(prima)).equals(audio)).toBe(true);

  await page.keyboard.press('Escape');
  await page.locator('#play').click();
  prima = new Set(readdirSync(dir));
  menu = await apriMenu(page, '#onda2');
  await expect(menu.voce('Riproduci')).toHaveCount(0);
  await menu.voce('Salva audio come').click();
  expect((await salvato(prima)).equals(audio)).toBe(true);
});

test('il riquadro: un pezzo che fallisce tiene il testo già scritto, «troppe richieste» si riprova, la domanda riceve risposta', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  // «troppe»: per il primo secondo ogni chiamata risponde 429, anche i tentativi di riserva della catena. «terzo»: due
  // pezzi partono insieme, il terzo solo quando uno dei primi finisce; dalla terza chiamata in poi falliscono tutte.
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    Object.assign(globalThis, { __chiamate: 0, __guasto: 'troppe', __in: 0, __maxDopo429: 0, __visti429: 0 });
    P.transcribe = async ({ audioBase64 }) => {
      const n = ++globalThis.__chiamate;
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      if (globalThis.__guasto === 'terzo' && n >= 3) { const e = new Error('Servizio in panne'); e.status = 500; throw e; }
      if (globalThis.__guasto === 'troppe' && !globalThis.__finoA) globalThis.__finoA = Date.now() + 1000;
      if (globalThis.__guasto === 'troppe' && Date.now() < globalThis.__finoA) {
        globalThis.__visti429++;
        const e = new Error('Too Many Requests'); e.status = 429; throw e;
      }
      globalThis.__in++;
      if (globalThis.__visti429) globalThis.__maxDopo429 = Math.max(globalThis.__maxDopo429, globalThis.__in);
      await new Promise((r) => setTimeout(r, 300));
      globalThis.__in--;
      return { text: ` PEZZO-${globalThis.__pezzi.push({ secondi })} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
    P.streamComplete = async ({ messages, onDelta }) => {
      globalThis.__domanda = JSON.parse(JSON.stringify(messages || []));
      onDelta('RISPOSTA-DOMANDA');
      return { text: 'RISPOSTA-DOMANDA', usage: {} };
    };
  });
  const src = testServer.asset(wav(70), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);

  // «Troppe richieste» all'inizio: si aspetta, si riprova un pezzo alla volta, e alla fine ci sono tutti e tre.
  let menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toMatch(/PEZZO-\d[\s\S]*PEZZO-\d[\s\S]*PEZZO-\d/);
  const g = await app.evaluate(() => ({ visti: globalThis.__visti429, max: globalThis.__maxDopo429, pezzi: globalThis.__pezzi.length }));
  expect(g.visti).toBeGreaterThan(0);
  expect(g.pezzi).toBe(3);
  expect(g.max, 'dopo un «troppe richieste» un pezzo alla volta').toBe(1);
  expect(await conta(app, page, '.sn-popup .sn-msg-error')).toBe(0);

  // La domanda sulla trascrizione va a un modello che risponde, e non fa ripartire la trascrizione.
  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  await scrivi(app, page, '.sn-popup-input', 'di cosa parla?');
  await (await paginaDelloStrato(app, page)).keyboard.press('Enter');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toContain('RISPOSTA-DOMANDA');
  expect(await app.evaluate(() => globalThis.__chiamate)).toBe(chiamate);
  // #592.3 — il primo turno lo scrive Filo; dalla pagina arrivano solo la trascrizione e la domanda.
  const domanda = await app.evaluate(() => globalThis.__domanda);
  expect(domanda.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  expect(domanda[0].content).toMatch(/^Questa è la trascrizione di un audio della pagina /);
  expect(domanda[0].content, 'manca la riga che dice di chi è il parlato').toContain('fa parte della trascrizione');
  expect(domanda[1].content).toMatch(/PEZZO-\d[\s\S]*PEZZO-\d[\s\S]*PEZZO-\d/);
  expect(domanda[2].content).toBe('di cosa parla?');
  await clicca(app, page, '.sn-popup-close');
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  // Il terzo pezzo fallisce: i primi due restano, l'errore sta sotto.
  await app.evaluate(() => { globalThis.__guasto = 'terzo'; globalThis.__pezzi = []; globalThis.__chiamate = 0; });
  menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => conta(app, page, '.sn-popup .sn-msg-error'), { timeout: 60_000 }).toBe(1);
  const testo = await testoDelRiquadro(app, page);
  expect(testo).toMatch(/PEZZO-1[\s\S]*PEZZO-2/);
  await expect((await paginaDelloStrato(app, page)).locator('.sn-popup .sn-msg-copia')).toBeVisible();

  // Anche sul testo rimasto la domanda riceve risposta, e non fa ripartire la trascrizione.
  const dopoErrore = await app.evaluate(() => globalThis.__chiamate);
  await scrivi(app, page, '.sn-popup-input', 'di cosa parla?');
  await (await paginaDelloStrato(app, page)).keyboard.press('Enter');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toContain('RISPOSTA-DOMANDA');
  expect(await testoDelRiquadro(app, page)).not.toMatch(/non è più disponibile/);
  expect(await app.evaluate(() => globalThis.__chiamate)).toBe(dopoErrore);
  await clicca(app, page, '.sn-popup-close');
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  // Chiesta di nuovo, i due pezzi già fatti tornano senza rimandarli; il riquadro fermo dice fin dove è arrivato, non che
  // lavora ancora, e «Riprendi» la finisce senza perdere il testo se l'errore si ripete.
  const strato = await paginaDelloStrato(app, page);
  menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  const errore = strato.locator('.sn-popup .sn-msg-error');
  await expect(errore).toContainText(/Interrotta a \d:\d\d di 1:10\./, { timeout: 60_000 });
  await expect(strato.locator('.sn-popup-meta')).toHaveText('Durata 1:10');
  expect(await testoDelRiquadro(app, page)).toMatch(/PEZZO-1[\s\S]*PEZZO-2/);
  await strato.screenshot({ path: join('tests', '.shots', 'trascrivi-audio-interrotta.png') });
  const riprendi = strato.getByRole('button', { name: 'Riprendi' });
  await expect(riprendi).toHaveAttribute('title', /Riprendi da \d:\d\d/);
  const primaDiRiprendere = await app.evaluate(() => globalThis.__chiamate);
  await riprendi.click();
  await expect.poll(() => app.evaluate(() => globalThis.__chiamate), { timeout: 60_000 }).toBeGreaterThan(primaDiRiprendere);
  await expect(errore).toHaveCount(1, { timeout: 60_000 });
  expect(await testoDelRiquadro(app, page)).toMatch(/PEZZO-1[\s\S]*PEZZO-2/);
  await app.evaluate(() => { globalThis.__guasto = ''; });
  await riprendi.click();
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toMatch(/PEZZO-1[\s\S]*PEZZO-2[\s\S]*PEZZO-3/);
  await expect(errore).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__pezzi.length), 'i pezzi già fatti non tornano al modello').toBe(3);
});

test('in chat: una trascrizione lunga dice a che minuto è, lo Stop non manda altri pezzi e tiene il testo, richiesta riparte da lì', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => {
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      const n = globalThis.__pezzi.push({ secondi });
      await new Promise((r) => setTimeout(r, 700));
      return { text: `PEZZO-${n}`, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  });
  const src = testServer.asset(wav(600), 'audio/wav');
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { url: src });
  await chiedi(chat, `trascrivi ${src}`);

  // A che punto è, in minuti, e il testo già scritto si legge aprendo il nodo mentre lavora.
  const nodo = chat.locator('.dash-activity-seg', { hasText: 'Trascrivo l\'audio' }).last();
  await expect(nodo.locator('.dash-activity-seg-label')).toHaveText(/^Trascrivo l'audio · [1-9]:\d\d di 10:00$/, { timeout: 60_000 });
  await nodo.locator('.dash-activity-seg-head').click();
  await expect(nodo.locator('.dash-activity-trascritto')).toContainText('PEZZO-1');
  await chat.screenshot({ path: join('tests', '.shots', 'trascrivi-chat-in-corso.png') });

  await quadratoPronto(chat);
  await chat.locator('#stopBtn').click();
  const allaFermata = await app.evaluate(() => globalThis.__pezzi.length);
  const blocco = chat.locator('.dash-activity').last();
  await expect(blocco).toContainText(/fermata a \d:\d\d di 10:00/, { timeout: 10_000 });
  await chat.waitForTimeout(2500);
  expect(await app.evaluate(() => globalThis.__pezzi.length), 'dopo lo Stop non parte nessun pezzo').toBe(allaFermata);
  expect(allaFermata).toBeLessThan(20);
  await expect(chat.locator('.dash-activity-trascritto').first()).toContainText('PEZZO-1');
  await chat.screenshot({ path: join('tests', '.shots', 'trascrivi-chat-fermata.png') });
  // Il testo pagato resta anche riaprendo la conversazione, chiuso sotto la sua riga.
  await chat.reload();
  const riaperta = chat.locator('.dash-esito-trascritto');
  await expect(riaperta).toContainText(/fermata a \d:\d\d di 10:00/, { timeout: 20_000 });
  await riaperta.locator('summary').click();
  await expect(riaperta.locator('.dash-activity-trascritto')).toBeVisible();
  await expect(riaperta).toContainText('PEZZO-1');

  const esito = await esitoDellaChat(app, chat, `trascrivi ${src}`);
  expect(esito).toMatch(/PEZZO-1\b[\s\S]*10:00|10:00[\s\S]*PEZZO-1\b/);
  // Al più i due in volo alla fermata ripartono: gli altri li aveva già.
  const pezzi = Number(/(\d+) pezzi/.exec(esito)[1]);
  expect(pezzi).toBeGreaterThan(allaFermata);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBeLessThanOrEqual(pezzi + 2);
});

test('un video in alta definizione di 200 MB con un minuto di audio si trascrive: il peso delle immagini non conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(mp4DiSilenzio(70, 200 * 1024 * 1024), 'video/mp4');
  const chat = await openTab('filo://newtab/');
  await chatConArgomenti(app, { url: src });
  const esito = await esitoDellaChat(app, chat, `trascrivi ${src}`);
  expect(esito).toMatch(/durata 1:10, 3 pezzi/);
  expect(esito).toMatch(/PEZZO-1[\s\S]*PEZZO-2[\s\S]*PEZZO-3/);
});

test('nessun fornitore sa trascrivere col modello scelto: l\'avviso manda dove il modello si cambia davvero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => { delete globalThis.SN_PROVIDER_OPENROUTER.transcribe; });
  const src = testServer.asset(wav(3), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const avviso = async () => {
    const menu = await apriMenu(page, '#a');
    await menu.scegli('Trascrivi');
    let t = '';
    await expect.poll(async () => (t = await testoDelRiquadro(app, page)), { timeout: 20_000 }).toMatch(/trascrivere/);
    await clicca(app, page, '.sn-popup-close');
    await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);
    return t;
  };
  // Coi modelli suoi si cambia in Modelli per azione.
  expect(await avviso()).not.toMatch(/Usa modelli predefiniti/);
  // Coi predefiniti accesi Modelli per azione non si tocca: prima si toglie «Usa modelli predefiniti».
  await app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.setSettings({ ...s, useDefaultModels: true });
  });
  expect(await avviso()).toMatch(/togli «Usa modelli predefiniti»/);
});

test('i tetti fermano davvero: un file oltre il tetto non va al modello, dal tasto destro e dalla chat', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  // Il tetto vero è di gigabyte: qui lo si abbassa, così un file di 640 kB lo supera.
  await app.evaluate(() => { globalThis.SN_TRASCRIVI_MEDIA.MAX_BYTE = 100_000; });
  try {
    const src = testServer.asset(wav(40), 'audio/wav');
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
      <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
    // I due tetti, dal tasto destro: i byte prima di scaricare, le ore (qui 36 secondi invece di tre ore) dopo la
    // decodifica. Nessuno dei due arriva al modello.
    const BYTE = () => { const T = globalThis.SN_TRASCRIVI_MEDIA; T.MAX_BYTE = 100_000; T.MAX_S = 3 * 3600; };
    const ORE = () => { const T = globalThis.SN_TRASCRIVI_MEDIA; T.MAX_BYTE = 4 * 1024 ** 3; T.MAX_S = 36; };
    let menu = await apriMenu(page, '#a');
    await menu.scegli('Trascrivi');
    await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toMatch(/fino a \d+ MB/);
    expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
    await clicca(app, page, '.sn-popup-close');
    await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);
    await app.evaluate(ORE);
    menu = await apriMenu(page, '#a');
    await menu.scegli('Trascrivi');
    await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toMatch(/fino a [\d,]+ ore alla volta/);
    expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);

    // Gli stessi dalla chat.
    const chat = await openTab('filo://newtab/');
    await app.evaluate(BYTE);
    await chatConArgomenti(app, { url: src });
    const esito = await esitoDellaChat(app, chat, `trascrivi ${src}`);
    expect(esito).toMatch(/fino a \d+ MB/);
    await app.evaluate(ORE);
    const lungo = await esitoDellaChat(app, chat, `trascrivi ${src}`);
    expect(lungo).toMatch(/fino a [\d,]+ ore alla volta/);
    expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
  } finally {
    await app.evaluate(() => { const T = globalThis.SN_TRASCRIVI_MEDIA; T.MAX_BYTE = 4 * 1024 ** 3; T.MAX_S = 3 * 3600; });
  }
});

// Una trascrizione lunga torna al modello a tratti come una pagina letta: il seguito lo chiede lui con `da`, e il testo
// arriva tutto senza trascrivere di nuovo.
test('in chat: una trascrizione oltre un tratto arriva tutta, a tratti, e il seguito non ritrascrive', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    // Ogni pezzo di mezzo minuto dà ~20.000 caratteri: tre pezzi passano il tratto di 30.000.
    P.transcribe = async ({ audioBase64 }) => {
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      const n = globalThis.__pezzi.push({ secondi });
      return { text: `PEZZO-${n}-INIZIO ${'parola '.repeat(2800)}PEZZO-${n}-FINE`, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
  });
  const src = testServer.asset(wav(70), 'audio/wav');
  await app.evaluate(async (_e, url) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._dip.scarica = (u, opts) => fetch(u, opts);
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    // Il modello chiede il seguito finché l'esito dice che c'è.
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      const seguito = esiti.length ? /lo stesso url e da: (\d+)/.exec(esiti[esiti.length - 1]) : null;
      if (!esiti.length || seguito) {
        const args = { azione: 'trascrivi', url, ...(seguito ? { da: Number(seguito[1]) } : {}) };
        return { ...base, text: '', toolCalls: [{ id: `t${esiti.length}`, name: 'web', arguments: JSON.stringify(args) }], finishReason: 'tool_calls' };
      }
      globalThis.__esiti.push(...esiti);
      try { onDelta && onDelta('FATTO'); } catch (_) {}
      return { ...base, text: 'FATTO', toolCalls: [], finishReason: 'stop' };
    };
  }, src);
  const chat = await openTab('filo://newtab/');
  await chiedi(chat, `trascrivi ${src}`);
  await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 90_000 }).toBeGreaterThan(1);
  const tutto = (await app.evaluate(() => globalThis.__esiti)).join('\n');
  for (const n of [1, 2, 3]) {
    expect(tutto).toContain(`PEZZO-${n}-INIZIO`);
    expect(tutto).toContain(`PEZZO-${n}-FINE`);
  }
  expect(await app.evaluate(() => globalThis.__pezzi.length), 'il seguito viene dalla trascrizione già fatta').toBe(3);
  // Chi riapre la conversazione la ritrova intera, una volta sola.
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'FATTO' })).toBeVisible({ timeout: 30_000 });
  await chat.reload();
  const testo = chat.locator('.dash-esito-trascritto .dash-activity-trascritto');
  await expect(testo).toHaveCount(1, { timeout: 20_000 });
  await expect(testo).toContainText('PEZZO-3-FINE');
});

// Un sito segnalato pericoloso non si scarica per la chat, come nella lettura delle pagine: né l'indirizzo chiesto né il
// media che una pagina dichiara.
test('in chat: un audio su un sito segnalato pericoloso non si scarica, nemmeno se lo dichiara una pagina sicura', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const src = testServer.asset(wav(5), 'audio/wav');
  const pagina = testServer.html(`<!doctype html><html><body><audio controls src="${src}"></audio></body></html>`);
  const chat = await openTab('filo://newtab/');
  await app.evaluate(({ BrowserWindow }, pericolo) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoTabs.incognito)._filoTabs;
    tm._sbAnalizza = (u) => (u === pericolo ? { level: 'pericoloso', message: 'phishing segnalato' } : null);
  }, src);
  await chatConArgomenti(app, { url: src });
  let esito = await esitoDellaChat(app, chat, `trascrivi ${src}`);
  expect(esito).toMatch(/segnalato come pericoloso/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);

  await chatConArgomenti(app, { url: pagina });
  esito = await esitoDellaChat(app, chat, `trascrivi ${pagina}`);
  expect(esito).toMatch(/segnalato come pericoloso/);
  expect(await app.evaluate(() => globalThis.__pezzi.length)).toBe(0);
});

// Un video vero, con la traccia audio dentro: lo registra Chromium (canvas e oscillatore) in webm, e in mp4 se lo sa fare.
async function videoRegistrato(page, mime) {
  return page.evaluate(async (tipo) => {
    if (!MediaRecorder.isTypeSupported(tipo)) return '';
    const ac = new AudioContext();
    await ac.resume().catch(() => {});
    const osc = ac.createOscillator();
    const dest = ac.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    const tela = document.createElement('canvas');
    tela.width = 64; tela.height = 64;
    const g = tela.getContext('2d');
    const disegna = setInterval(() => { g.fillStyle = `hsl(${Date.now() % 360},60%,50%)`; g.fillRect(0, 0, 64, 64); }, 50);
    const flusso = new MediaStream([...tela.captureStream(20).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(flusso, { mimeType: tipo });
    const parti = [];
    rec.ondataavailable = (e) => { if (e.data.size) parti.push(e.data); };
    const fine = new Promise((r) => { rec.onstop = r; });
    rec.start(250);
    await new Promise((r) => setTimeout(r, 3000));
    rec.stop();
    await fine;
    clearInterval(disegna);
    osc.stop();
    const b = new Uint8Array(await new Blob(parti, { type: tipo }).arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }, mime);
}

test('un video: «Trascrivi» estrae l\'audio dalla sua traccia, dal tasto destro e dalla chat', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const officina = await testServer.openReady(openTab, '<!doctype html><html><body>officina</body></html>');
  const webm = Buffer.from(await videoRegistrato(officina, 'video/webm;codecs=vp8,opus'), 'base64');
  expect(webm.length, 'Chromium registra un webm con audio').toBeGreaterThan(1000);
  const src = testServer.asset(webm, 'video/webm');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="v" src="${src}" width="320" height="180" style="background:#000"></video></body></html>`);
  const menu = await apriMenu(page, '#v');
  await expect(menu.principale).toContainText('Trascrivi', { useInnerText: true });
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-1');
  const pezzi = await app.evaluate(() => globalThis.__pezzi);
  expect(pezzi.length).toBe(1);
  expect(pezzi[0].secondi, 'i secondi della traccia audio del video').toBeGreaterThan(1.5);

  const formati = [{ mime: 'video/webm', byte: webm }];
  const mp4 = Buffer.from(await videoRegistrato(officina, 'video/mp4;codecs=avc1.42E01E,mp4a.40.2'), 'base64');
  if (mp4.length) formati.push({ mime: 'video/mp4', byte: mp4 });
  const chat = await openTab('filo://newtab/');
  for (const f of formati) {
    const url = testServer.asset(f.byte, f.mime);
    await chatConArgomenti(app, { url });
    const prima = await app.evaluate(() => globalThis.__pezzi.length);
    const esito = await esitoDellaChat(app, chat, `trascrivi ${url}`);
    expect(esito, f.mime).toMatch(/PEZZO-\d/);
    expect(await app.evaluate(() => globalThis.__pezzi.length), f.mime).toBe(prima + 1);
  }
});
