// Il server finto delle partenze per le prove di questo giro: applica le scritture vere dell'app e tiene il registro.
import { createServer } from 'node:http';

const RADICE = '/v1/projects/prova/databases/(default)/documents';
export const stato = { partenze: {}, registro: [], scritture: 0, guasto: 0 };

export function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}
export const metti = (partenze) => { stato.partenze = toFs(partenze).mapValue.fields; };

let server;
export async function accendi() {
  server = createServer(async (req, res) => {
    const percorso = decodeURIComponent(req.url.split('?')[0]);
    const rispondi = (n, o) => { res.writeHead(n, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (percorso === `${RADICE}/config/models` && req.method === 'GET') {
      return rispondi(200, { fields: { models: toFs({}), partenze: { mapValue: { fields: stato.partenze } } } });
    }
    if (percorso === `${RADICE}:commit`) {
      if (stato.guasto) return rispondi(stato.guasto, {});
      let corpo = '';
      for await (const pezzo of req) corpo += pezzo;
      stato.scritture += 1;
      for (const w of JSON.parse(corpo).writes) {
        const nome = w.update.name.split('/documents/')[1];
        if (nome === 'config/models') {
          const voce = w.updateMask.fieldPaths[0].match(/^partenze\.`(.+)`$/)[1];
          const nuovo = (w.update.fields.partenze.mapValue.fields || {})[voce];
          if (nuovo) stato.partenze[voce] = nuovo; else delete stato.partenze[voce];
        } else stato.registro.unshift({ name: `${RADICE.slice(4)}/${nome}`, fields: { ...w.update.fields, quando: { timestampValue: new Date().toISOString() } } });
      }
      return rispondi(200, {});
    }
    if (percorso.startsWith(`${RADICE}/partenzeRegistro`)) {
      const id = percorso.slice(`${RADICE}/partenzeRegistro/`.length);
      return id ? rispondi(200, stato.registro.find((r) => r.name.endsWith(id))) : rispondi(200, { documents: stato.registro });
    }
    return rispondi(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}${RADICE}`;
}
export async function spegni() {
  delete process.env.FILO_FIRESTORE_BASE;
  await new Promise((r) => server.close(r));
}
export const azzera = () => Object.assign(stato, { partenze: {}, registro: [], scritture: 0, guasto: 0 });

export const daOwner = (app) => app.evaluate(() => {
  const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
  ga.isAdmin = () => true;
  ga.getIdToken = async () => 'token-owner';
});
export const rileggi = (app) => app.evaluate(() => process.getBuiltinModule('module')
  .createRequire(process.cwd() + '/src/main/main.js')('./services/defaultsStore').refresh());
export const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
export const grezze = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('settings')).settings);
