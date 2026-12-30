// #4388 giro 1, r2: la riga dell'elenco e l'hover dello scudo dicono la stessa provenienza.

import { test, expect } from '../../fixtures/electron.mjs';

test('r2: chi aveva letto una nota di un agente non ha una provenienza sconosciuta sullo scudo', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const fb = (seq, radici) => ({
      _id: `fb-${seq}`, seq, subSeq: 0, name: `Pratica ${seq}`, text: 'Testo.', status: 'unlabeled', statusPublic: 'open',
      createdAt: '2026-12-20T08:00:00Z', images: [], fiducia: 'non_fidato', clientId: 'local:claude', senderProof: 'admin', mittenteClasse: 'sessione_locale', radici,
    });
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (m.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (m.type === 'fiducia_arretrato') {
        return { ok: true, fidati: [{ id: 'fb-1', impronta: 'a', perche: ['nota'] }, { id: 'fb-2', impronta: 'b', perche: ['file', 'nota'] }], ignoti: [] };
      }
      return orig(m);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([fb(1, ['esterno:compito C-12 nascita']), fb(2, ['file:C:/note.txt', 'esterno:domanda D-3 nascita'])]);
  });
  await page.locator('.mg-tab[data-tab="inbox"]').click();
  for (const id of ['fb-1', 'fb-2']) {
    const riga = page.locator(`#mgNatiLista .mg-item[data-id="${id}"]`);
    await expect(riga).toContainText('aveva letto');
    expect(await riga.locator('.mg-fiducia-segno').getAttribute('title'), id).not.toContain('Non sappiamo da dove viene');
  }
});
