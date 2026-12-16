// Aiuto delle prove della verifica #1845: Gestione → Automazioni sul main vero con un Firestore finto che può far
// tardare scritture e letture di config/routines, e che tiene il contatore dei giudici del giorno.
import { expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

export const ROUTINES = { cap3: 2, cap2: 1, cap1: 0, tettoVerifiche: 8, fixInstructions: 'di partenza' };

async function server(app, docs) {
  await app.evaluate(async (electron, iniziali) => {
    const { createRequire } = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = createRequire(path.join(electron.app.getAppPath(), 'package.json'));
    const auth = req(path.join(electron.app.getAppPath(), 'src/main/auth/google-auth.js'));
    auth.getIdToken = async () => 'finto';
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getProfile = () => ({ email: 'owner@example.com', name: 'Owner' });
    const oggi = new Date().toISOString().slice(0, 10);
    const d = JSON.parse(JSON.stringify(iniziali));
    if (d['identities/spesa-giudici']) d['identities/spesa-giudici'].giorno = d['identities/spesa-giudici'].giorno || oggi;
    const g = globalThis.__v1845 = { docs: d, ritardiPatch: [], ritardiGet: [], patch: 0 };
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms || 0));
    const toFs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
      : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v });
    const risposta = (status, corpo) => ({ ok: status < 300, status, headers: new Map(), async json() { return corpo; }, async text() { return JSON.stringify(corpo); } });
    globalThis.fetch = async (url, init = {}) => {
      const u = new globalThis.URL(String(url));
      const percorso = decodeURIComponent(u.pathname.split('/documents/')[1] || '');
      if (!(percorso in g.docs)) return risposta(503, {});
      if ((init.method || 'GET') === 'PATCH') {
        const maschera = u.searchParams.getAll('updateMask.fieldPaths');
        const corpo = JSON.parse(init.body).fields || {};
        if (percorso === 'config/routines') await attesa(g.ritardiPatch.shift());
        for (const k of maschera) {
          const v = corpo[k];
          if (!v) { delete g.docs[percorso][k]; continue; }
          g.docs[percorso][k] = 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : Object.values(v)[0];
        }
        g.patch += 1;
        return risposta(200, {});
      }
      if (g.docs[percorso] === null) return risposta(404, {});
      const fields = {};
      for (const [k, v] of Object.entries(g.docs[percorso])) if (typeof v !== 'object') fields[k] = toFs(v);
      if (percorso === 'config/routines') await attesa(g.ritardiGet.shift());
      return risposta(200, { fields });
    };
  }, docs);
}

export async function apri(app, openTab, docs) {
  await server(app, docs);
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_SPESA_GIUDICI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await expect(page.locator('#panel-automation')).not.toHaveClass(/mg-in-lettura/);
  return page;
}
