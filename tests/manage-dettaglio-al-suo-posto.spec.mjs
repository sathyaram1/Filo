// #1332: il dettaglio aperto in Gestione segue le ricariche della lista al suo posto. Dopo «Ri-valuta i non filtrati»
// (una ricarica intera) stato e pulsanti sono quelli nuovi senza riclic, scorrimento e bozza restano; il giro al
// minuto non riporta il pannello a «Caricamento» e rilegge il documento solo se è cambiato.
import { test, expect } from './fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';
const LUNGO = Array.from({ length: 120 }, (_, i) => `Riga ${i + 1} del report della lavorazione.`).join('\n');

const riga = (v, extra = {}) => ({
  _id: 'fbR', _proiezione: true, _updateTime: v, seq: 1332, subSeq: 0, name: 'Pannello che resta vecchio',
  text: 'Il pannello non segue la lista.', status: 'unlabeled', statusPublic: 'open', clientId: 'tester-1',
  createdAt: '2026-10-20T10:00:00.000Z', ...extra,
});

async function prepara(openTab, { lista, dettaglio }) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ lista, dettaglio, lungo }) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: true, profile: { email: 'owner@example.invalid' } };
      if (msg && msg.type === 'feedback_decrypt_fields') return { ok: true, list: msg.list };
      return orig(msg);
    };
    window.__lista = lista;
    window.__dett = dettaglio;
    window.__letture = 0;
    window.__mgTest.setLiveSources({
      leggiTutti: async () => ({ rows: [JSON.parse(JSON.stringify(window.__lista))], complete: true }),
      getMany: async (ids) => ids.map(() => JSON.parse(JSON.stringify(window.__lista))),
      getDettagli: async (ids) => {
        window.__letture += 1;
        const d = JSON.parse(JSON.stringify(window.__dett));
        delete d._proiezione;
        d.notes = lungo;
        return ids.map(() => d);
      },
    });
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([JSON.parse(JSON.stringify(window.__lista))]);
    // Chi guarda il pannello: ogni volta che compare «Caricamento della conversazione» resta segnato.
    window.__caricamentoVisto = 0;
    new MutationObserver(() => {
      if ((document.getElementById('mgThread')?.textContent || '').includes('Caricamento della conversazione')) window.__caricamentoVisto += 1;
    }).observe(document.getElementById('mgDetail'), { childList: true, subtree: true, characterData: true });
  }, { lista, dettaglio, lungo: LUNGO });
  return page;
}

// Il pannello che scorre, qualunque sia: il primo antenato del filo che ha da scorrere.
const scorrevole = (page) => page.evaluate(() => {
  let el = document.getElementById('mgThread');
  while (el && el.scrollHeight <= el.clientHeight + 2) el = el.parentElement;
  if (!el) return null;
  el.dataset.provaScorre = '1';
  return true;
});

test('dopo una ricarica il dettaglio aperto mostra stato e pulsanti nuovi, e tiene il punto di lettura', async ({ openTab }) => {
  const page = await prepara(openTab, { lista: riga('v1'), dettaglio: riga('v1') });
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await page.locator('.mg-item[data-id="fbR"]').click();
  await expect(page.locator('#mgThread')).toContainText('Riga 120 del report', { timeout: 15_000 });
  const azioniPrima = await page.locator('#mgActions').innerText();
  await page.evaluate(() => { window.__caricamentoVisto = 0; });

  expect(await scorrevole(page)).toBe(true);
  await page.evaluate(() => { document.querySelector('[data-prova-scorre]').scrollTop = 400; });

  // Il server ha giudicato la segnalazione: la ricarica la porta fuori dai Ricevuti.
  await page.evaluate(() => {
    window.__lista = { ...window.__lista, _updateTime: 'v2', status: 'archived', statusPublic: 'closed' };
    window.__dett = { ...window.__lista };
    return window.__mgTest.ricarica();
  });
  await expect.poll(() => page.locator('#mgActions').innerText(), { timeout: 10_000 }).not.toBe(azioniPrima);
  const azioniDopo = await page.locator('#mgActions').innerText();
  expect(await page.evaluate(() => document.querySelector('[data-prova-scorre]').scrollTop)).toBeGreaterThan(300);
  expect(await page.evaluate(() => window.__caricamentoVisto)).toBe(0);

  // È lo stesso pannello che darebbe un'apertura nuova.
  await page.evaluate(() => window.__mgTest.openDetail('fbR'));
  await expect(page.locator('#mgActions')).toHaveText(azioniDopo);
});

test('una bozza nel dettaglio resta durante la ricarica, e il ridisegno arriva quando la bozza non c\'è più', async ({ openTab }) => {
  const page = await prepara(openTab, { lista: riga('v1', { status: 'design', statusReason: 'clarify' }), dettaglio: riga('v1', { status: 'design', statusReason: 'clarify' }) });
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  const voce = page.locator('.mg-item[data-id="fbR"]');
  if (!(await voce.count())) await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await page.evaluate(() => window.__mgTest.openDetail('fbR'));
  await expect(page.locator('#mgThread')).toContainText('Riga 120 del report', { timeout: 15_000 });
  const casella = page.locator('#mgDetail textarea:visible').first();
  await casella.fill('Bozza che non deve sparire');
  const azioniPrima = await page.locator('#mgActions').innerText();
  await page.evaluate(() => {
    window.__lista = { ...window.__lista, _updateTime: 'v2', name: 'Titolo cambiato altrove', status: 'archived', statusPublic: 'closed' };
    window.__dett = { ...window.__lista };
    return window.__mgTest.ricarica();
  });
  expect(await page.evaluate(() => window.__mgTest.riga('fbR').name)).toBe('Titolo cambiato altrove');
  await expect(casella).toHaveValue('Bozza che non deve sparire');
  await casella.fill('');
  await casella.blur();
  await expect.poll(() => page.locator('#mgActions').innerText(), { timeout: 10_000 }).not.toBe(azioniPrima);
});

test('il giro al minuto su una pratica in lavorazione: mai «Caricamento», una lettura solo se il documento cambia', async ({ openTab }) => {
  const inLavoro = riga('v1', { status: 'todo', workerSession: { at: '2026-12-14T10:00:00Z' } });
  const page = await prepara(openTab, { lista: inLavoro, dettaglio: inLavoro });
  await page.evaluate(() => window.__mgTest.openDetail('fbR'));
  await expect(page.locator('#mgThread')).toContainText('Riga 120 del report', { timeout: 15_000 });
  expect(await page.evaluate(() => window.__letture)).toBe(1);
  // La prima apertura da riga d'elenco lo dice per un attimo: conta da qui in poi.
  await page.evaluate(() => { window.__caricamentoVisto = 0; });

  // Primo giro: la riga riletta è alla stessa versione del documento in mano.
  await page.evaluate(() => window.__mgTest.liveMessage({ kind: 'reconcile', versions: [{ _id: 'fbR', _updateTime: 'v1' }], complete: true }));
  await page.evaluate(() => window.__mgTest.ricarica());
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__letture), 'documento non cambiato: nessuna rilettura').toBe(1);

  // Secondo giro: la routine ha scritto, il documento è cambiato.
  await page.evaluate(() => {
    window.__lista = { ...window.__lista, _updateTime: 'v2' };
    window.__dett = { ...window.__lista };
    return window.__mgTest.liveMessage({ kind: 'changed', rows: [JSON.parse(JSON.stringify(window.__lista))] });
  });
  await expect.poll(() => page.evaluate(() => window.__letture), { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__letture), 'una rilettura sola').toBe(2);
  await expect(page.locator('#mgThread')).toContainText('Riga 120 del report');
  expect(await page.evaluate(() => window.__caricamentoVisto), '«Caricamento» mai visibile').toBe(0);
});
