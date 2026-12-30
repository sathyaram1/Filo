// Gestione → Automazioni sul main vero, con owner finto e un Firestore finto per config/routines che applica la maschera
// foglia per foglia come quello vero (apici inversi compresi). Lo usano gli spec dei controlli che scrivono una foglia
// sola: modelli per fase (#1193) e classi di rischio (#2506).

export async function preparaServer(app, { routines = {}, owner = true, getGiu = false, ritardoGet = 0 } = {}) {
  await app.evaluate(async (electron, cfg) => {
    const { createRequire } = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = createRequire(path.join(electron.app.getAppPath(), 'package.json'));
    const auth = req(path.join(electron.app.getAppPath(), 'src/main/auth/google-auth.js'));
    if (cfg.owner) {
      auth.getIdToken = async () => 'finto';
      auth.isAdmin = () => true;
      auth.isSignedIn = () => true;
      auth.getProfile = () => ({ email: 'owner@example.com', name: 'Owner' });
    }
    const toFs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (typeof v === 'boolean') return { booleanValue: v };
      if (typeof v === 'number') return { integerValue: String(v) };
      const fields = {};
      for (const [k, x] of Object.entries(v)) fields[k] = toFs(x);
      return { mapValue: { fields } };
    };
    // Come Firestore: un segmento con caratteri speciali senza apici inversi è un errore, non un nome.
    const segmenti = (p) => {
      const out = [];
      let i = 0;
      while (i < p.length) {
        if (p[i] === '`') {
          let s = '';
          i += 1;
          while (i < p.length && p[i] !== '`') { if (p[i] === '\\') i += 1; s += p[i]; i += 1; }
          i += 1;
          out.push(s);
        } else {
          let j = p.indexOf('.', i);
          if (j < 0) j = p.length;
          const s = p.slice(i, j);
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return null;
          out.push(s);
          i = j;
        }
        if (p[i] === '.') i += 1;
      }
      return out;
    };
    const foglia = (fields, segs) => {
      let cur = { mapValue: { fields } };
      for (const s of segs) {
        cur = cur && cur.mapValue && cur.mapValue.fields ? cur.mapValue.fields[s] : undefined;
        if (!cur) return undefined;
      }
      return cur;
    };
    const applica = (fields, segs, corpo) => {
      const v = foglia(corpo, segs);
      let cur = fields;
      for (const s of segs.slice(0, -1)) {
        if (!cur[s] || !cur[s].mapValue) {
          if (v === undefined) return;
          cur[s] = { mapValue: { fields: {} } };
        }
        cur[s].mapValue.fields = cur[s].mapValue.fields || {};
        cur = cur[s].mapValue.fields;
      }
      if (v === undefined) delete cur[segs[segs.length - 1]];
      else cur[segs[segs.length - 1]] = v;
    };
    const g = globalThis.__g1193 = { doc: { fields: toFs(cfg.routines).mapValue.fields }, maschere: [], ritardi: [], getGiu: cfg.getGiu, ritardoGet: cfg.ritardoGet };
    const risposta = (ok, corpo, status) => ({ ok, status: status || (ok ? 200 : 404), headers: new Map(), async json() { return corpo; }, async text() { return JSON.stringify(corpo); } });
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (!/documents\/config\/routines\?/.test(u)) return risposta(false, {}, 503);
      if ((init.method || 'GET') !== 'PATCH') {
        if (g.getGiu) throw new Error('offline');
        await new Promise((r) => setTimeout(r, g.ritardoGet));
        return risposta(true, JSON.parse(JSON.stringify(g.doc)));
      }
      const maschera = new URL(u).searchParams.getAll('updateMask.fieldPaths');
      const segs = maschera.map(segmenti);
      if (segs.some((s) => !s)) return risposta(false, { error: { message: 'Invalid field path' } }, 400);
      const corpo = JSON.parse(init.body).fields || {};
      for (const s of segs) applica(g.doc.fields, s, corpo);
      g.maschere.push(maschera);
      await new Promise((r) => setTimeout(r, g.ritardi.shift() || 0));
      return risposta(true, JSON.parse(JSON.stringify(g.doc)));
    };
  }, { routines, owner, getGiu, ritardoGet });
}

// Il documento del server finto, in chiaro.
export async function sulServer(app) {
  const doc = await app.evaluate(() => globalThis.__g1193.doc);
  const daFs = (v) => {
    if ('stringValue' in v) return v.stringValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('nullValue' in v) return null;
    const out = {};
    for (const [k, x] of Object.entries(v.mapValue.fields || {})) out[k] = daFs(x);
    return out;
  };
  return daFs({ mapValue: doc });
}
