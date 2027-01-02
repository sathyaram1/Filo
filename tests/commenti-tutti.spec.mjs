// #3063 — tutti i commenti di una pagina, anche quelli che il sito non ha ancora caricato: su YouTube chiesti a pagine,
// altrove da una copia nascosta che scorre e apre i «mostra altri». YouTube è finto, in https sotto www.youtube.com
// (host-resolver-rules), e il modello pure: la forma delle risposte vere non si prova da qui.

import { test as base, expect } from './fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from './helpers/immagineFirmata.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';
import { quadratoPronto } from './helpers/copione.mjs';
import { youtubeCoiCommenti, tantiCommenti } from './helpers/youtubeCommenti.mjs';

base.use({ hostInPiu: ['www.youtube.com'], argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'] });

const SHORT = 'shortVideo1';
const CRITICA = 'Troppo sale: con venti grammi non lievita';
// 1.442 commenti e 289 risposte: i 1.731 della segnalazione. La critica sta in fondo, dove la pagina non arriva da sola.
const COMMENTI = tantiCommenti(1442, (i) => (i === 1400 ? CRITICA
  : `Commento numero ${i}: il pane fatto in casa mi è venuto bene, ho seguito la ricetta passo passo e la crosta era croccante come quella del forno`));

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'www.youtube.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const finto = youtubeCoiCommenti(COMMENTI, { id: SHORT });
    const next = [];
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const u = new URL(req.url, 'https://www.youtube.com');
      if (u.pathname === '/watch' || u.pathname === `/shorts/${SHORT}`) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'SID=utente; Secure; SameSite=None' });
        return res.end(finto.html);
      }
      if (u.pathname === '/youtubei/v1/next' && req.method === 'POST') {
        let corpo = '';
        req.on('data', (d) => { corpo += d; });
        req.on('end', () => {
          next.push({ quando: Date.now(), cookie: req.headers.cookie || '' });
          // Il tempo di una risposta vera: senza, l'attesa misurata qui non direbbe niente.
          setTimeout(() => {
            const dati = finto.rispondi(JSON.parse(corpo));
            res.writeHead(dati ? 200 : 400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(dati || {}));
          }, 100);
        });
        return undefined;
      }
      res.writeHead(404);
      return res.end();
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: `https://www.youtube.com:${srv.address().port}/shorts/${SHORT}`, next });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

// Un modello finto che si comporta da chat, da Aiuto e da chi riassume: chiede la raccolta, poi risponde con quello che
// ha ricevuto. `cerca`: la regex con cui trova la risposta nei commenti. `insiste`: li richiede finché Filo non dice basta.
async function modelli(app, { url = '', cerca, insiste = false }) {
  await app.evaluate(async (_e, { url, cerca, insiste }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const visti = { riassunti: [], turni: [] };
    globalThis.__visti = visti;
    const DOMANDA = 'cosa obiettano?';
    const trovato = (t) => { const m = new RegExp(cerca).exec(t); return m ? m[0] : 'NON TROVATO'; };
    const risposta = ({ attempts, messages, onDelta, onToolCall }) => {
      const testi = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')));
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (testi[0].startsWith('Riassumi i commenti')) {
        visti.riassunti.push(testi[1]);
        return { ...base, text: `OBIEZIONI: ${trovato(testi[1])}` };
      }
      const aiuto = testi[0].includes('# Protocollo di risposta');
      const tool = messages.filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!aiuto && !onDelta) return { ...base, text: JSON.stringify({ text: '', actions: [], message: '', suggestions: [] }) };
      visti.turni.push(testi);
      const ultimo = aiuto ? testi[testi.length - 1] : tool[tool.length - 1] || '';
      const arrivati = insiste ? ultimo.includes('limite di raccolte') : ultimo.includes('Commenti raccolti') || ultimo.includes('non è riuscita');
      if (aiuto) {
        return { ...base, text: JSON.stringify(arrivati ? { text: `I critici: ${trovato(ultimo)}.`, status: 'done' } : { action: 'commenti', domanda: DOMANDA }) };
      }
      if (tool.length) {
        const text = `I critici: ${trovato(ultimo)}.`;
        onDelta(text);
        return { ...base, text };
      }
      const c = { id: 'c1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url, commenti: true }) };
      if (onToolCall) onToolCall({ id: c.id, name: c.name });
      return { ...base, text: '', toolCalls: [c], finishReason: 'tool_calls' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => risposta(o);
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => risposta(o);
  }, { url, cerca, insiste });
}

// La pagina di prova sta sul mini server locale, che la lettura delle pagine di norma non apre.
const aprePagineLocali = (app) => app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {}; });

const visti = (app) => app.evaluate(() => globalThis.__visti);
const visteAperte = (app) => app.evaluate(({ webContents }) => webContents.getAllWebContents()
  .filter((w) => w._filoLetturaResa && !w.isDestroyed()).length);

const idScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return (tm.tabs.find((x) => x.url === u) || {}).id;
}, url);

async function chiediAllAiuto(app, shell, page, id, testo) {
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 10_000 });
  await aiuto.fill('.sn-sidebar-input textarea', testo);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  return aiuto;
}

test('l\'Aiuto su uno Short da 1.731 commenti li raccoglie tutti dalla pagina e risponde con quello che sta in fondo', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(120_000);
  const page = await openTab(youtube.url);
  await modelli(app, { cerca: 'Troppo sale[^\\n"\\\\]*lievita' });
  const inizio = Date.now();
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, youtube.url), 'cosa obiettano nei commenti?');
  // Mentre aspetta, l'utente vede a quanti è arrivato.
  await expect(aiuto.locator('.sn-sidebar')).toContainText(/Raccolgo i commenti: [\d.]+ di 1\.731/, { timeout: 20_000 });
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText(`I critici: ${CRITICA}.`, { timeout: 60_000 });
  console.log(`[misura] 1.731 commenti raccolti, riassunti e risposta dell'Aiuto: ${Date.now() - inizio} ms, ${youtube.next.length} richieste`);
  await expect(aiuto.locator('.sn-sidebar')).toContainText('letti 1.731 commenti');

  const v = await visti(app);
  const letti = v.riassunti.join('\n');
  expect(v.riassunti.length, 'più pezzi, letti insieme').toBeGreaterThan(1);
  for (const n of [0, 700, 1441]) expect(letti).toContain(`Commento numero ${n}:`);
  expect(letti).toContain('Risposta al numero 1440');
  expect(letti).toContain('cosa obiettano?');
  const turno = v.turni[v.turni.length - 1].join('\n');
  expect(turno).toContain('Commenti raccolti, risposte comprese: 1731 (il sito ne dichiara 1731)');
  expect(turno.length, 'al modello non arrivano 250.000 caratteri').toBeLessThan(90_000);
  expect(youtube.next.every((r) => r.cookie.includes('SID=utente')), 'coi suoi accessi, dalla pagina').toBe(true);
});

test('dalla chat della home: stessi commenti, senza una scheda aperta sul video', async ({ app, youtube }) => {
  test.setTimeout(120_000);
  await modelli(app, { url: youtube.url, cerca: 'Troppo sale[^\\n"\\\\]*lievita' });
  // Dalla rete del main: il finto risponde solo al suo indirizzo, e il controllo della rete di casa non c'entra qui.
  await app.evaluate(({ net }, porta) => {
    globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => {
      const x = new URL(u);
      x.port = porta;
      return net.fetch(x.href, { ...o, credentials: 'omit' });
    };
  }, new URL(youtube.url).port);
  const page = await home(app);
  await chiedi(page, `cosa obiettano nei commenti di ${youtube.url} ?`);
  await expect(page.locator('.dash-bubble-filo', { hasText: `I critici: ${CRITICA}.` })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('body'), 'il conto scritto come nell\'Aiuto').toContainText('1.731 commenti');
  const v = await visti(app);
  expect(v.riassunti.join('\n')).toContain('Commento numero 1441:');
  expect(v.riassunti[0], 'chi riassume sa cosa ha chiesto l\'utente').toContain('Domanda dell\'utente: cosa obiettano nei commenti di');
  expect(youtube.next.every((r) => !r.cookie), 'senza scheda, senza accessi').toBe(true);
});

// Tre modi di tenere indietro i commenti: scorrendo (la sentinella si accorge solo di quello che è a vista), un tasto, e le
// risposte chiuse. I tasti e i link che non si toccano li prova tests/commenti-altri-siti.spec.mjs.
const PAGINA = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Il blog del pane</title></head><body>
<article><h1>Ricetta</h1><p>${'Una ricetta lunga, raccontata con calma. '.repeat(20)}</p></article><div style="height:2500px"></div>
<section id="comments"><h2>62 commenti</h2><ol class="comment-list" id="l"></ol><div id="s" style="height:10px"></div></section>
<script>
const l = document.getElementById('l'); let n = 0;
function metti(q, prefisso) { for (let i = 0; i < q; i++) { n++; const li = document.createElement('li'); li.className = 'comment';
  li.innerHTML = '<div class="comment-content" style="height:120px"><p>' + prefisso + ' ' + n + ' sul lievito</p></div>'; l.append(li); } }
metti(10, 'caricato subito');
const o = new IntersectionObserver((v) => { if (!v.some((x) => x.isIntersecting) || n >= 40) return;
  setTimeout(() => { metti(10, 'arrivato scorrendo'); if (n >= 40) tasto(); else { o.unobserve(document.getElementById('s')); o.observe(document.getElementById('s')); } }, 150); });
o.observe(document.getElementById('s'));
function tasto() { const b = document.createElement('button'); b.textContent = 'Carica altri commenti';
  b.onclick = () => { setTimeout(() => { metti(10, 'arrivato col tasto'); if (n >= 60) { b.remove(); risposte(); } }, 150); };
  document.getElementById('comments').append(b); }
function risposte() { const b = document.createElement('button'); b.textContent = 'Mostra 2 risposte';
  b.onclick = () => { b.remove(); const u = document.createElement('ol');
    u.innerHTML = '<li class="comment"><div class="comment-content"><p>Io dico che manca il sale</p></div></li><li class="comment"><div class="comment-content"><p>Concordo con te</p></div></li>';
    l.lastElementChild.append(u); };
  l.lastElementChild.append(b); }
</script></body></html>`;

test('su un sito qualunque una copia che non si vede scorre, apre i «mostra altri» e raccoglie i commenti', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(PAGINA);
  await aprePagineLocali(app);
  await modelli(app, { url, cerca: 'manca il sale' });
  const page = await home(app);
  const inizio = Date.now();
  await chiedi(page, `cosa obiettano nei commenti di ${url} ?`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'I critici: manca il sale.' })).toBeVisible({ timeout: 80_000 });
  console.log(`[misura] 62 commenti da una copia nascosta: ${Date.now() - inizio} ms`);
  const v = await visti(app);
  const turno = v.turni[v.turni.length - 1].join('\n');
  expect(turno).toContain('Commenti raccolti, risposte comprese: 62');
  expect(turno).toContain('caricato subito 1 sul lievito');
  expect(turno).toContain('arrivato scorrendo 40 sul lievito');
  expect(turno).toContain('arrivato col tasto 60 sul lievito');
  expect(v.riassunti, 'sono pochi: arrivano tutti, senza pagare un riassunto').toHaveLength(0);
  await expect.poll(() => visteAperte(app), { timeout: 10_000 }).toBe(0);
});

test('Ferma a metà della raccolta la ferma davvero: niente altre richieste al sito', async ({ app, openTab, youtube }) => {
  test.setTimeout(90_000);
  await openTab(youtube.url);
  await modelli(app, { url: youtube.url, cerca: 'Troppo sale' });
  await openTab('filo://newtab/');
  const page = await home(app);
  await chiedi(page, `cosa obiettano nei commenti di ${youtube.url} ?`);
  await expect.poll(() => youtube.next.length, { timeout: 20_000 }).toBeGreaterThan(5);
  await quadratoPronto(page);
  await page.locator('#stopBtn').click();
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 5000 });
  const fermato = Date.now();
  // Quelle già partite finiscono; dopo, un intervallo intero senza nessuna nuova.
  await expect.poll(() => Date.now() - Math.max(fermato, ...youtube.next.map((r) => r.quando)), { timeout: 10_000 }).toBeGreaterThan(1500);
  expect(youtube.next.length, 'la raccolta intera ne fa più di trecento').toBeLessThan(150);
  expect((await visti(app)).riassunti).toHaveLength(0);
});

test('nell\'Aiuto il quadrato ferma la raccolta come nella chat', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(90_000);
  const page = await openTab(youtube.url);
  await modelli(app, { cerca: 'Troppo sale' });
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, youtube.url), 'cosa obiettano nei commenti?');
  await expect.poll(() => youtube.next.length, { timeout: 20_000 }).toBeGreaterThan(5);
  // Il quadrato appena comparso non si lascia premere, come nella chat.
  await aiuto.waitForFunction(() => {
    const b = document.querySelector('.sn-sidebar-input button[type="submit"][data-modo="ferma"]');
    return !!b && Date.now() - Number(b.dataset.comparso || 0) >= 520;
  }, null, { timeout: 5000, polling: 100 });
  await aiuto.locator('.sn-sidebar-input button[type="submit"][data-modo="ferma"]').click();
  await expect(aiuto.locator('.sn-sidebar-log-fermato')).toBeVisible({ timeout: 5000 });
  const fermato = Date.now();
  await expect.poll(() => Date.now() - Math.max(fermato, ...youtube.next.map((r) => r.quando)), { timeout: 10_000 }).toBeGreaterThan(1500);
  expect(youtube.next.length).toBeLessThan(150);
  expect((await visti(app)).riassunti).toHaveLength(0);
});

test('un modello che li richiede da capo si ferma alla quinta raccolta, e la riga lo dice: alla domanda dopo si riparte', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(180_000);
  const page = await openTab(youtube.url);
  await modelli(app, { cerca: 'Troppo sale', insiste: true });
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, youtube.url), 'cosa obiettano nei commenti?');
  const quante = (testo) => aiuto.locator('.sn-sidebar').evaluate((e, t) => e.textContent.split(t).length - 1, testo);
  const LIMITE = 'tutti i commenti: già chiesti 5 volte per questa domanda';
  const LETTI = 'letti 1.731 commenti';
  await expect(aiuto.locator('.sn-sidebar')).toContainText(LIMITE, { timeout: 90_000 });
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('I critici:', { timeout: 20_000 });
  expect(await quante(LETTI)).toBe(5);
  expect((await visti(app)).turni, 'cinque raccolte, il rifiuto e la risposta').toHaveLength(7);

  await aiuto.fill('.sn-sidebar-input textarea', 'e adesso cosa obiettano?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect.poll(() => quante(LIMITE), { timeout: 90_000 }).toBe(2);
  expect(await quante(LETTI), 'la domanda nuova ha le sue cinque raccolte').toBe(10);
});

test('coi commenti spenti in Preferenze l\'Aiuto non li raccoglie nemmeno se il modello li chiede', async ({ app, shell, openTab, youtube }) => {
  test.setTimeout(60_000);
  const page = await openTab(youtube.url);
  await modelli(app, { cerca: 'Troppo sale' });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ aiutoCommenti: { enabled: false } }));
  const aiuto = await chiediAllAiuto(app, shell, page, await idScheda(app, youtube.url), 'cosa obiettano nei commenti?');
  await expect(aiuto.locator('.sn-sidebar')).toContainText('commenti non raccolti: la lettura dei commenti è spenta nelle Preferenze', { timeout: 20_000 });
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('I critici: NON TROVATO.', { timeout: 20_000 });
  expect(youtube.next).toHaveLength(0);
});

test('in Preferenze si sceglie fra riassunto, più votati e mai, ognuno con la sua stima, e la scelta si ricorda', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.locator('#sec-lettura-pagine').scrollIntoViewIfNeeded();
  await page.locator('#sec-lettura-pagine').screenshot({ path: 'tests/.shots/commenti-tutti-preferenze.png' });
  const tendina = page.locator('#commentiTutti');
  await expect(tendina).toHaveValue('riassunto');
  await expect(tendina.locator('option')).toHaveText([/riassunto.*\(circa [\d,]+ \$ al mese, \d+ s in più\)/i, /più votati \(circa [\d,]+ \$ al mese, .*attesa/i, /^Mai.*\(nessun costo/]);
  const salvata = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).commentiTutti?.modo);
  await tendina.selectOption('spento');
  await expect.poll(salvata).toBe('spento');
  // A parole: la stessa voce, dalla chat, e la pagina aperta si aggiorna.
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tutti i commenti', valore: 'solo i più votati' }));
  await expect.poll(salvata).toBe('votati');
  await expect(tendina).toHaveValue('votati', { timeout: 10_000 });
});
