// Un OpenRouter finto per le prove del giro di #3497: catalogo, immagini, chat. Nessuna chiamata vera.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CHIAVE = 'sk-or-v1-test-personal';
const FOTO = readFileSync(join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg')).toString('base64');
const HOST = { google: ['Google Vertex', 'Google AI Studio'], openai: ['OpenAI'], recraft: ['Recraft'], krea: ['Krea'], 'black-forest-labs': ['Black Forest Labs'] };

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}
const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));

// La chat ubbidiente: disegna quello che segue «disegnami», poi mette l'immagine o scrive il motivo arrivato.
// «a + b» sono due immagini. Un messaggio che nomina lui il gatto o il cane vince sull'ultima richiesta dell'utente.
function giro(messaggi, stato) {
  const esiti = [];
  for (let i = messaggi.length - 1; i >= 0 && messaggi[i].role === 'tool'; i -= 1) esiti.unshift(testo(messaggi[i]));
  if (!esiti.length) esiti.push(testo(messaggi[messaggi.length - 1]));
  stato.esiti.push(...esiti);
  const righe = esiti.map((esito) => {
    const creata = /Immagine creata \((g\d+)/.exec(esito);
    if (creata) return `Ecco.\n\n[[immagini: ${creata[1]}]]`;
    const no = /Immagine NON creata: ([\s\S]+?)(?: Scrivi all'utente|\]|$)/.exec(esito);
    return no ? `Niente disegno: ${no[1]}` : '';
  }).filter(Boolean);
  if (righe.length) return { content: righe.join('\n\n') };
  const chieste = messaggi.filter((m) => m.role === 'user').map(testo).map((t) => /disegnami ([\s\S]+)/.exec(t)).filter(Boolean);
  const nominata = /un (?:gatto|cane)/.exec(esiti[0]);
  const descrizioni = /disegnami /.test(esiti[0]) || !nominata ? chieste[chieste.length - 1][1].split(' + ') : [nominata[0]];
  return {
    tool_calls: descrizioni.map((descrizione, index) => ({
      index, id: `c${index}${Date.now()}`, type: 'function', function: { name: 'web', arguments: JSON.stringify({ azione: 'disegna', descrizione, proporzioni: '16:9' }) },
    })),
  };
}

export async function accendi() {
  const f = { stato: null };
  f.nuovo = (x = {}) => { f.stato = { immagini: [], chatConImmagini: [], esiti: [], esito: 'ok', doc: null, ritardo: 300, servitoDa: 'Black Forest Labs', chiuse: 0, speso: 0, ...x }; };
  f.nuovo();
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const stato = f.stato;
      const url = req.url.split('?')[0];
      const json = (code, corpo, testate = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...testate }); res.end(JSON.stringify(corpo)); };
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) {}
      if (url === '/config/models') return stato.doc ? json(200, { fields: toFs(stato.doc).mapValue.fields }) : json(503, {});
      if (url === '/api/v1/key') return json(200, { data: { limit: 0.1, limit_remaining: 0.1 - stato.speso, limit_reset: 'weekly', usage: stato.speso } });
      if (url === '/api/v1/images/models') {
        const v = (id) => ({ id, architecture: { input_modalities: ['text'], output_modalities: ['image'] }, supported_parameters: { aspect_ratio: ['1:1', '16:9'] } });
        return json(200, { data: ['google/gemini-nano-banana-3', 'openai/gpt-image-2', 'recraft/recraft-v4.1-flash'].map(v) });
      }
      const ep = /^\/api\/v1\/(?:images\/)?models\/(.+)\/endpoints$/.exec(url);
      if (ep) {
        const chi = HOST[ep[1].split('/')[0]] || ['Altro'];
        const endpoints = chi.map((n) => ({ provider_name: n, tag: n.toLowerCase().replace(/ /g, '-'), pricing: [{ billable: 'output_image', unit: 'image', cost_usd: 0.01 }] }));
        return json(200, { data: { id: ep[1], endpoints }, endpoints });
      }
      if (url === '/api/v1/images') {
        stato.immagini.push(body);
        const esclusi = (body.provider && body.provider.ignore) || [];
        const chi = HOST[String(body.model).split('/')[0]] || [];
        if (chi.length && chi.every((n) => esclusi.some((x) => n.toLowerCase().startsWith(String(x).toLowerCase())))) {
          return json(404, { error: { code: 404, message: 'No allowed providers are available for the selected model.' } });
        }
        if (stato.esito === 'rotto' || (stato.rotte || []).includes(body.prompt)) return json(502, { error: { code: 502, message: 'Provider returned error' } });
        req.socket.on('close', () => { if (!res.writableEnded) stato.chiuse += 1; });
        return setTimeout(() => {
          stato.speso += 0.01;
          json(200, { created: 1, data: [{ b64_json: FOTO, media_type: 'image/jpeg' }], usage: { cost: 0.01 } }, { 'X-Provider-Name': stato.servitoDa });
        }, stato.ritardo);
      }
      if (url === '/api/v1/chat/completions') {
        if (Array.isArray(body.modalities) && body.modalities.includes('image')) {
          stato.chatConImmagini.push(body);
          return json(200, { id: 'g', provider: 'Google Vertex', choices: [{ message: { content: '', images: [{ image_url: { url: `data:image/jpeg;base64,${FOTO}` } }] }, finish_reason: 'stop' }], usage: { cost: 0.01 } });
        }
        if (body.stream !== true || !(body.tools || []).length) {
          return json(200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { cost: 0 } });
        }
        const delta = giro(body.messages || [], stato);
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }], usage: { cost: 0 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (/^\/api\/v1\/models/.test(url)) return json(200, { data: [] });
      return json(404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  f.base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FIRESTORE_BASE = f.base;
  f.spegni = () => { delete process.env.FILO_FIRESTORE_BASE; return new Promise((r) => server.close(r)); };
  // Un profilo vero: la configurazione condivisa non dice niente sulle immagini, la chiave è quella dei crediti.
  f.prepara = async (app, impostazioni = {}) => {
    f.stato.doc = await app.evaluate(() => {
      const A = globalThis.SN_CONST.ACTIONS;
      return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry };
    });
    await app.evaluate(async (_e, { base, chiave, impostazioni }) => {
      delete globalThis.SN_TEST_MODELS;
      const vero = globalThis.fetch;
      globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, base), init);
      const Module = process.getBuiltinModule('module');
      const path = process.getBuiltinModule('path');
      Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: chiave, pseudonym: 'prova3497' });
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: '' }, ...impostazioni });
      await globalThis.__filoDefaults.refresh();
    }, { base: f.base, chiave: CHIAVE, impostazioni });
  };
  return f;
}
export const foto = (h) => h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]');
