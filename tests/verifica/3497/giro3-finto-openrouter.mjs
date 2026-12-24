// Aiuto delle prove del giro 3 di #3497: OpenRouter e la configurazione condivisa su un HTTP locale, nessuna spesa.
// `stato.risposta(body)` = [codice, corpo] per una richiesta di disegno; null = l'immagine arriva.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const FLUX = 'black-forest-labs/flux-3-1-image';
export const FOTO = readFileSync(join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg')).toString('base64');
const PROPORZIONI = ['1:1', '2:1', '1:2', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', 'auto'];
export const stato = { azzera() { this.immagini = []; this.chat = []; this.risposta = null; this.doc = null; } };
stato.azzera();
let server;

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

// Il modello della chat, ubbidiente: chiede il disegno, poi mette l'immagine o ripete il motivo che gli è arrivato.
function giroDellaChat(messaggi) {
  const testo = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
  const ultimo = messaggi[messaggi.length - 1];
  if (ultimo.role === 'tool') {
    const creata = /Immagine creata \((g\d+)/.exec(testo(ultimo));
    const no = /Immagine NON creata: ([\s\S]+?)(?: Scrivi all'utente| Dillo all'utente|\]|$)/.exec(testo(ultimo));
    return { content: creata ? `Ecco il disegno.\n\n[[immagini: ${creata[1]}]]` : `Niente disegno: ${no ? no[1] : 'esito non letto'}` };
  }
  const rifai = /descrizione: ("(?:[^"\\]|\\.)*")/.exec(testo(ultimo));
  const chiesto = /disegnami ([\s\S]+)/.exec(testo(ultimo));
  const descrizione = rifai ? JSON.parse(rifai[1]) : (chiesto ? chiesto[1].trim() : '');
  if (!descrizione) return { content: 'Va bene.' };
  return { tool_calls: [{ index: 0, id: `c${Date.now()}`, type: 'function', function: { name: 'web', arguments: JSON.stringify({ azione: 'disegna', descrizione }) } }] };
}

export async function accendi() {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const json = (code, corpo, testate = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...testate }); res.end(JSON.stringify(corpo)); };
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) {}
      if (url === '/config/models') return stato.doc ? json(200, { fields: toFs(stato.doc).mapValue.fields }) : json(503, {});
      if (url === '/api/v1/key') return json(200, { data: { limit: 1, limit_remaining: 0.9, limit_reset: 'weekly', usage: 0.1 } });
      // La voce vettoriale come sta nel catalogo vero (24/12/2026): consegna solo SVG.
      if (url === '/api/v1/images/models') {
        const valori = (v) => ({ type: 'enum', values: v });
        const voce = (id, supported_parameters) => ({ id, architecture: { input_modalities: ['text'], output_modalities: ['image'] }, supported_parameters });
        return json(200, { data: [
          voce('recraft/recraft-v4.1-vector', { aspect_ratio: valori(PROPORZIONI), output_format: valori(['svg']) }),
          voce(FLUX, { resolution: valori(['1K', '2K']), aspect_ratio: valori(PROPORZIONI), output_format: valori(['jpeg', 'png']), quality: valori(['low', 'high']) }),
        ] });
      }
      if (/\/images\/models\/.+\/endpoints$/.test(url)) {
        const prezzo = (variant, cost_usd) => ({ billable: 'output_image', unit: 'image', ...(variant ? { variant } : {}), cost_usd });
        const recraft = url.includes('recraft');
        const pricing = url.includes('klein') ? [prezzo('1k', 0.009)] : recraft ? [prezzo('', 0.08)] : [prezzo('low_1k', 0.01125), prezzo('high_1k', 0.0225)];
        return json(200, { endpoints: [{ provider_name: recraft ? 'Recraft' : 'Black Forest Labs', pricing }] });
      }
      if (url === '/api/v1/images') {
        stato.immagini.push(body);
        const r = stato.risposta && stato.risposta(body);
        if (r) return json(...r);
        return json(200, { data: [{ b64_json: FOTO, media_type: 'image/jpeg' }], usage: { cost: 0.01125 } }, { 'X-Provider-Name': 'Black Forest Labs' });
      }
      const host = /\/api\/v1\/models\/(.+)\/endpoints$/.exec(url);
      if (host) {
        const nome = host[1].startsWith('google/') ? 'Google Vertex' : host[1].startsWith('recraft/') ? 'Recraft' : 'Black Forest Labs';
        return json(200, { data: { id: host[1], endpoints: [{ provider_name: nome, tag: nome.toLowerCase().replace(/\s/g, '-') }] } });
      }
      if (url === '/api/v1/chat/completions') {
        if (body.stream !== true) return json(200, { id: 'g', provider: 'Fake', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { cost: 0 } });
        stato.chat.push(body);
        const delta = giroDellaChat(body.messages || []);
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'g', provider: 'Fake', choices: [{ delta }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 } })}\n\n`);
        return res.end('data: [DONE]\n\n');
      }
      if (/^\/api\/v1\/models/.test(url)) return json(200, { data: [] });
      return json(404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}`;
}
export async function spegni() {
  delete process.env.FILO_FIRESTORE_BASE;
  await new Promise((r) => server.close(r));
}

export async function coiCrediti(app, impostazioni = {}) {
  stato.doc = await app.evaluate(() => {
    const A = globalThis.SN_CONST.ACTIONS;
    return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry };
  });
  await app.evaluate(async (_e, { base, impostazioni }) => {
    delete globalThis.SN_TEST_MODELS;
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, base), init);
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: 'sk-or-v1-test-personal', pseudonym: 'prova3497' });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: '' }, ...impostazioni });
    await globalThis.__filoDefaults.refresh();
  }, { base: `http://127.0.0.1:${server.address().port}`, impostazioni });
}
