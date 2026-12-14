import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const righe = (v) => Array.from({ length: 120 }, (_, i) => `Riga ${i + 1} versione ${v}.`).join('\n');

for (const [ritardo, scorri, versione] of [[0, false, 'iso'], [1500, false, 'iso'], [0, true, 'iso'], [0, false, 'v']]) {
  test(`debug ritardo ${ritardo} scorri ${scorri} versione ${versione}`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
    await page.evaluate(() => window.__mgTest.whenReady());
    await page.evaluate(() => {
      const orig = window.filo.message.bind(window.filo);
      window.filo.message = async (msg) => {
        if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
        if (msg && msg.type === 'feedback_decrypt_fields') return { ok: true, list: msg.list };
        return orig(msg);
      };
    });
    await page.evaluate(() => window.__mgTest.setAdmin(true));
    const v1 = versione === 'iso' ? '2026-12-14T10:00:00.000000Z' : 'v1';
    await page.evaluate(({ note, ritardo, v1 }) => {
      const riga = { clientId: 't', createdAt: '2026-10-20T10:00:00Z', images: [], subSeq: 0, text: 'x',
        _id: 'fbW', _proiezione: true, _updateTime: v1, seq: 4001, name: 'In lavorazione', status: 'todo',
        workerSession: { at: '2026-12-14T10:00:00Z' } };
      window.__lista = riga;
      window.__note = note;
      window.__letture = 0;
      window.__mgTest.setLiveSources({
        leggiTutti: async () => ({ rows: [JSON.parse(JSON.stringify(window.__lista))], complete: true }),
        getMany: async (ids) => ids.map(() => JSON.parse(JSON.stringify(window.__lista))),
        getDettagli: async (ids) => {
          window.__letture += 1;
          const d = JSON.parse(JSON.stringify(window.__lista));
          delete d._proiezione;
          d.notes = window.__note;
          if (ritardo) await new Promise((ok) => setTimeout(ok, ritardo));
          return ids.map(() => d);
        },
      });
      window.__mgTest.setData([JSON.parse(JSON.stringify(riga))]);
    }, { note: righe('uno'), ritardo, v1 });
    await page.evaluate(() => window.__mgTest.openDetail('fbW'));
    await expect(page.locator('#mgThread')).toContainText('Riga 120 versione uno', { timeout: 15_000 });
    if (scorri) {
      await page.evaluate(() => {
        let el = document.getElementById('mgThread');
        while (el && el.scrollHeight <= el.clientHeight + 2) el = el.parentElement;
        el.scrollTop = 500;
      });
    }
    const v2 = versione === 'iso' ? '2026-12-14T10:01:00.000000Z' : 'v2';
    await page.evaluate(({ note, v2 }) => {
      window.__lista = { ...window.__lista, _updateTime: v2 };
      window.__note = note;
      return window.__mgTest.liveMessage({ kind: 'changed', rows: [JSON.parse(JSON.stringify(window.__lista))] });
    }, { note: righe('due'), v2 });
    await page.waitForTimeout(4000);
    const stato = await page.evaluate(() => ({ letture: window.__letture, due: (document.getElementById('mgThread').textContent || '').includes('versione due') }));
    console.log('DEBUG', ritardo, scorri, versione, JSON.stringify(stato));
    expect(stato.due).toBe(true);
  });
}
