// Verifica #2267.2, giro 2: fatto il gesto sull'unita che ferma il pacchetto, la pagina smette subito di chiederlo,
// come fa già per un lavoro fermo di suo (#2258).
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const SEGNO = { by: 'owner@esempio', at: Date.parse('2026-10-10T08:00:00Z') };
const fb = (over = {}) => ({
  _id: 'pac', name: 'Pacchetto del server', text: 'Lavoro sul server.', seq: 532, subSeq: 0, status: 'todo', statusPublic: 'open',
  clientId: 'owner:me', senderProof: 'admin', fiducia: 'fidato', localOnly: SEGNO, createdAt: '2026-10-10T07:00:00Z', images: [], ...over,
});
const unita = (seq, over) => fb({ _id: `u${seq}`, seq, name: `Originale ${seq}`, status: 'archived', statusPublic: 'closed', localOnly: undefined, unitoIn: 'pac', ...over });

async function apri(page, dati, motivi) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((m) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'automation_get') return { ok: true, enabled: false, autoApprove: {}, routinesEnabled: true, lavoriServer: true };
      if (t === 'routine_locali_get') return { ok: true, lavori: { pac: { motivi: m, ruolo: 'new-work', atMs: 1 } } };
      if (t === 'fiducia_segna') return { ok: true, fiducia: 'fidato' };
      if (t === 'fiducia_radici') return { ok: false };
      if (t === 'fiducia_dichiara') return msg.prova ? { ok: true, stato: 1, scritti: [], visto: { stato: 1 }, rami: [] } : { ok: true, rami: [], stato: 1 };
      return orig(msg);
    };
  }, motivi);
  await page.evaluate(() => window.__mgTest.loadAutoMode());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('queue'); }, dati);
  await expect(page.locator('.mg-item[data-id="pac"] .mg-attesa-server')).toHaveText('Fermo: resta locale');
}

test('r1: dichiarata fidata la conversazione dell’unita, il tasto non torna e il pacchetto non la chiede più', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb({ unisce: [{ id: 'u13', num: '#13' }] }), unita(13)], ['unita #13: contenuto scritto da un biglietto sporco']);
  await page.evaluate(() => window.__mgTest.openDetail('u13'));
  await page.locator('#mgDichiaraBtn').click();
  await page.locator('#mgDichiaraSi').click();
  await expect(page.locator('#mgManageMsg')).toHaveText(/sono fidati/);
  await expect(page.locator('#mgDichiaraBtn')).toHaveCount(0);
  await expect(page.locator('.mg-item[data-id="pac"] .mg-attesa-server')).toHaveCount(0);
});

test('r1: segnata fidata l’unita, il pacchetto non chiede più di segnarla', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb({ unisce: [{ id: 'u12', num: '#12' }] }), unita(12, { fiducia: 'non_fidato' })], ['unita #12: testo di un feedback non fidato']);
  await page.evaluate(() => window.__mgTest.openDetail('u12'));
  await page.locator('#mgFiduciaBtn').click();
  await expect(page.locator('#mgFiduciaBtn')).toHaveText('🤝 Fidato');
  await expect(page.locator('.mg-item[data-id="pac"] .mg-attesa-server')).toHaveCount(0);
});
