// Verifica #4489 giro 1: l'owner manda una segnalazione e il numero lo dà il server qualche secondo dopo.
// Finti: l'accesso Google e la rete; coda, elenco e bacheca sono quelli veri.
import { test, expect } from '../../fixtures/electron.mjs';
import { resolve } from 'node:path';

const MAIN = resolve('src/main/main.js');
const BACHECA = 'filo://board/board.html';

// Il server finto: crea, e dopo `ritardo` ms il documento ha il suo numero (4490).
async function serverFinto(app, ritardo) {
  await app.evaluate((_e, { MAIN, ritardo }) => {
    const req = process.getBuiltinModule('module').createRequire(MAIN);
    const cfg = req('./auth/config');
    req('./auth/token-store').save({ refreshToken: 'rt-finto', email: cfg.adminEmails[0], name: 'Owner' });
    req('./auth/google-auth').restore();
    const t = { create: [], letture: 0, nati: {}, conSeq: 0 };
    globalThis.__s = t;
    const J = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      const m = (init.method || 'GET').toUpperCase();
      if (u.includes('securetoken')) return J(200, { id_token: 'h.eyJ1c2VyX2lkIjoib3duZXIifQ.s', refresh_token: 'rt-finto', expires_in: 3600 });
      if (u.includes('/documents:commit') && m === 'POST') {
        const w = JSON.parse(init.body).writes[0];
        if (!/\/feedback\//.test(w.update?.name || '')) return J(200, {});
        t.create.push(Object.keys(w.update.fields));
        if (w.update.fields.seq) t.conSeq += 1;
        t.nati[w.update.name] = Date.now();
        return J(200, { writeResults: [{}] });
      }
      if (u.includes(':batchGet')) {
        const { documents = [] } = JSON.parse(init.body);
        if (documents.some((d) => /\/feedback\//.test(d))) t.letture += 1;
        return J(200, documents.map((d) => {
          const nato = t.nati[d];
          if (!nato) return { missing: d };
          const fields = Date.now() - nato >= ritardo ? { seq: { integerValue: '4490' }, subSeq: { integerValue: '0' } } : {};
          return { found: { name: d, fields } };
        }));
      }
      return J(404, {});
    };
    globalThis.SN_FEEDBACK_OUTBOX.init({ backoffMin: 50, backoffMax: 100 });
  }, { MAIN, ritardo });
}

async function manda(home, testo) {
  await home.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(home.locator('.sn-fb-modal')).toBeVisible();
  await home.locator('.sn-fb-text').fill(testo);
  await home.locator('.sn-fb-send').click();
  await expect(home.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 6_000 });
}

test('esplora: aperta dopo che il numero c\'è, la bacheca lo mostra, e la create parte senza numero', async ({ app, openTab }) => {
  await serverFinto(app, 0);
  const home = await openTab('filo://newtab/');
  await manda(home, 'Il pulsante non risponde');
  await expect.poll(() => app.evaluate(() => globalThis.__s.create.length), { timeout: 15_000 }).toBe(1);
  expect(await app.evaluate(() => globalThis.__s.conSeq)).toBe(0);
  const bacheca = await openTab(BACHECA);
  await expect(bacheca.locator('#bdMie .bd-mia-titolo').first()).toHaveText(/^#4490 /, { timeout: 10_000 });
  await bacheca.screenshot({ path: 'tests/.shots/4489-aperta-dopo.png' });
});

test('r1: con la bacheca aperta il numero compare quando il server lo dà', async ({ app, openTab }) => {
  await serverFinto(app, 3_000);
  const home = await openTab('filo://newtab/');
  const bacheca = await openTab(BACHECA);
  await manda(home, 'Il pulsante non risponde');
  const titolo = bacheca.locator('#bdMie .bd-mia-titolo').first();
  await expect(bacheca.locator('#bdMie .bd-mia-stato').first()).toHaveText('in coda', { timeout: 15_000 });
  await expect(titolo).toHaveText(/^#4490 /, { timeout: 20_000 });
});
