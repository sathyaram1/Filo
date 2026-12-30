// Verifica #1307.5, giro 1: la richiesta rifatta coi passi dell'utente, con un sito che vede chi chiede e coi tempi
// di serie. Il modello finto va avanti come farebbe quello vero: legge, segue il «da:» che gli dice Filo, risponde.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';

async function sito(pagine) {
  const viste = [];
  const s = createServer((req, res) => {
    const conAccesso = /sessione=anna/.test(req.headers.cookie || '');
    viste.push({ url: req.url, conAccesso });
    const p = pagine[req.url.split('?')[0]];
    if (!p) { res.writeHead(404); res.end(); return; }
    const prima = viste.filter((v) => v.url === req.url).length === 1;
    // A chi torna senza accesso il sito dà una sessione da ospite: se la copia la salvasse, l'utente uscirebbe dal sito.
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `sessione=${prima || conAccesso ? 'anna' : 'ospite'}; Path=/` });
    res.end(p({ conAccesso, prima }));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { base: `http://127.0.0.1:${s.address().port}`, viste, chiudi: () => new Promise((ok) => { s.closeAllConnections(); s.close(ok); }) };
}

async function modelloCheLegge(app, url, cerca) {
  await app.evaluate(async (_e, { url, cerca }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__letti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const tool = messages.filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      const ultimo = tool.at(-1) || '';
      if (ultimo) globalThis.__letti.push(ultimo);
      const di = (text) => { try { onDelta && onDelta(text); } catch (_) {} return { ...base, text, toolCalls: [], finishReason: 'stop' }; };
      const m = new RegExp(cerca).exec(ultimo);
      if (m) return di(`RISPOSTA: ${m[1]}.`);
      const poi = /Letto fino al carattere (\d+) su (\d+)/.exec(ultimo);
      if (ultimo && !poi) return di('RISPOSTA: non trovato.');
      const args = { url };
      if (poi) {
        // Chi cerca la fine e sa quanto è lunga la pagina ci salta; se il seguito è ancora in arrivo va oltre la parte letta.
        const inArrivo = /Il seguito lo sta prendendo/.test(ultimo);
        args.da = inArrivo ? Number(poi[2]) : Math.max(Number(poi[1]), Number(poi[2]) - 5000);
      }
      const c = { id: `c${++n}`, name: 'LEGGI_PAGINA', arguments: JSON.stringify(args) };
      try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {}
      return { ...base, text: '', toolCalls: [c], finishReason: 'tool_calls' };
    };
  }, { url, cerca });
}

async function apri(app, url) {
  await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url, background: true }), url);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows()
    .some((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.view.webContents.getURL() === url && !t.view.webContents.isLoading())), url),
  { timeout: 200_000 }).toBe(true);
}

const CORNICE = (corpo) => `<!doctype html><html lang="it"><head><title>Registro spedizioni</title>
<style>.solo-stampa{display:none} td{padding:2px}</style></head><body>
<header><a href="/">Trasporti Verdi</a> <nav><a href="/a">Tariffe</a> <a href="/b">Filiali</a> <a href="/c">Contatti</a></nav></header>
<aside class="sidebar"><p>Offerta del mese: pacchi a metà prezzo fino a domenica sera, in tutte le filiali d'Italia.</p></aside>
<main><h1>Registro spedizioni</h1>${corpo}</main>
<footer><p>Trasporti Verdi srl, via Roma 1, Bologna</p></footer></body></html>`;
const tabella = (n) => `<table>${Array.from({ length: n }, (_, i) => `<tr><td>${i + 1}</td><td><a href="/s/${i + 1}">SP-${i + 1}</a></td><td>Bologna</td><td><b>Verona</b></td><td>${(i * 7) % 90 + 1} kg</td></tr>`).join('')}</table>`;
const FINE = '<p>Chiusura del registro: ultima consegna effettuata il 27 settembre alle 18:42.</p>';
const CERCA = 'ultima consegna effettuata il ([^.\\n]+)';

async function chiedi(app, page, url, risposta, tetto) {
  await page.locator('#input').fill('quando è stata fatta l\'ultima consegna del registro che ho aperto?');
  const t0 = Date.now();
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA:' })).toBeVisible({ timeout: tetto });
  const testo = await page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA:' }).innerText();
  console.log('risposta in', Date.now() - t0, 'ms:', testo.slice(0, 120));
  expect(testo).toContain(risposta);
  return app.evaluate(() => globalThis.__letti);
}

test('una tabella vera da 24 mila righe tutte visibili: la chat risponde con la data in fondo, coi tempi di serie', async ({ app, openTab }) => {
  test.setTimeout(400_000);
  const s = await sito({ '/registro': () => CORNICE(tabella(24000) + FINE) });
  try {
    const page = await openTab(NEWTAB);
    const url = `${s.base}/registro`;
    await apri(app, url);
    await modelloCheLegge(app, url, CERCA);
    const prima = s.viste.filter((v) => v.url === '/registro').length;
    const letti = await chiedi(app, page, url, '27 settembre alle 18:42', 150_000);
    expect(letti.join('\n')).toContain('una copia della pagina scaricata a parte');
    const dopo = s.viste.filter((v) => v.url === '/registro').slice(prima);
    console.log('letture', letti.length, 'richieste della copia', dopo);
    expect(dopo.length).toBeGreaterThan(0);
    expect(dopo.every((v) => !v.conAccesso), 'la copia parte senza i cookie dell\'utente').toBe(true);
  } finally { await s.chiudi(); }
});

test('una pagina normale su un computer lento: la lettura si ferma per tempo e la risposta arriva lo stesso', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const s = await sito({ '/registro': () => CORNICE(tabella(3000) + FINE) });
  try {
    const page = await openTab(NEWTAB);
    const url = `${s.base}/registro`;
    await apri(app, url);
    await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._tempi.scheda = -1; });
    await modelloCheLegge(app, url, CERCA);
    await chiedi(app, page, url, '27 settembre alle 18:42', 60_000);
    // Dalla prima all'ultima riga, pezzo per pezzo: nessuna riga manca o si ripete.
    const tutto = await app.evaluate(async (_e, url) => {
      let r = (await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url })).output;
      let t = r.testo;
      for (let i = 0; i < 40 && (r.troncata || r.seguitoInArrivo); i++) {
        r = (await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url, da: r.fino })).output;
        t += r.testo;
      }
      return t;
    }, url);
    const righe = [...tutto.matchAll(/\bSP-(\d+)\]/g)].map((x) => Number(x[1]));
    expect(righe).toEqual(Array.from({ length: 3000 }, (_, i) => i + 1));
    expect(s.viste.filter((v) => v.url === '/registro').slice(1).every((v) => !v.conAccesso)).toBe(true);
  } finally { await s.chiudi(); }
});

test('sul sito con accesso la copia è la pagina di ingresso: Filo non la spaccia per il seguito', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const s = await sito({
    '/registro': ({ conAccesso, prima }) => CORNICE(conAccesso || prima ? tabella(3000) + FINE
      : '<h2>Accedi al registro</h2><p>Inserisci email e password per vedere le spedizioni. PAGINA_DI_INGRESSO</p>'),
  });
  try {
    const page = await openTab(NEWTAB);
    const url = `${s.base}/registro`;
    await apri(app, url);
    await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._tempi.scheda = -1; });
    await modelloCheLegge(app, url, CERCA);
    const letti = (await chiedi(app, page, url, 'non trovato', 60_000)).join('\n');
    expect(letti).toContain('Filo ha solo la prima parte');
    expect(letti).toContain('la copia è un\'altra pagina');
    expect(letti).not.toContain('PAGINA_DI_INGRESSO');
    expect(s.viste.filter((v) => v.url === '/registro').slice(1).map((v) => v.conAccesso)).toEqual([false]);
    const cookie = await app.evaluate(async ({ BrowserWindow }, url) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs ? w._filoTabs.tabs : [])) {
          if (t.view.webContents.getURL() === url) return (await t.view.webContents.session.cookies.get({ url })).map((c) => c.value);
        }
      }
      return null;
    }, url);
    expect(cookie, 'l\'accesso dell\'utente resta il suo').toEqual(['anna']);
  } finally { await s.chiudi(); }
});
