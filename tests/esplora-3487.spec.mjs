import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';

const lungo = 'Vorrei <img src=x onerror=alert(1)> <b>una cosa</b> ' + 'davvero lunghissima '.repeat(12);
const nota = 'Adesso puoi <i>farlo</i>. ' + 'Una frase in più sulla cosa. '.repeat(16);
for (const [nome, quante] of [['uno', 1], ['otto', 8]]) {
  test(`foto ${nome}`, async ({ app }) => {
    const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'home');
    await page.waitForTimeout(1500);
    await app.evaluate(async ({ app }, { quante, lungo, nota }) => {
      await globalThis.chrome.storage.local.set({ sn_feedback_client_id: 'c1' });
      const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
      const mio = await H.hashClientId('c1');
      const carte = [];
      for (let i = 0; i < quante; i++) carte.push({ _id: `fb${i}`, status: 'done', seq: 100 + i, name: i % 2 ? lungo : 'Sfondo della home con una foto', userNote: i % 3 ? nota : 'Adesso la home può avere una tua foto come sfondo.', statusPublic: 'closed', subSeq: 0, createdAt: '2026-11-22T10:00:00.000Z', clientIdTag: await H.cardTag(`fb${i}`, mio) });
      globalThis.SN_FEEDBACK.getManyPublic = async (ids) => carte.filter((c) => (ids || []).map(String).includes(c._id));
      const M = globalThis.SN_FEEDBACK_MINE;
      await M.scrivi({ ids: carte.map((c) => c._id), checkedAt: 0 });
      const PN = globalThis.SN_PATCH_NOTES;
      PN.NOTES.length = 0;
      PN.NOTES.push({ version: app.getVersion(), date: '2026-12-22', features: [{ testo: 'La home prende una tua foto come sfondo.', segnalazione: 100, apri: 'javascript:alert(1)' }, 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei'], fixes: ['Una correzione'] });
      const K = globalThis.SN_CONST.STORAGE_KEYS;
      await globalThis.SN_STORAGE.setRaw(K.LAST_SEEN_NOTES, null);
      await globalThis.SN_STORAGE.setRaw(K.LAST_SEEN_VERSION, '0.0.1');
    }, { quante, lungo, nota });
    await page.reload();
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `tests/.shots/esplora-${nome}.png` });
    const t = await page.evaluate(() => ({ img: document.querySelectorAll('#thanksOverlay img').length, bottoni: [...document.querySelectorAll('#thanksOverlay button')].map((b) => b.textContent.trim()), scr: document.querySelector('#thanksOverlay')?.innerText?.slice(0, 400) }));
    console.log(nome, JSON.stringify(t));
    for (let i = 0; i < 3 && await page.locator('#thanksOverlay').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(700); }
    await page.screenshot({ path: `tests/.shots/esplora-${nome}-poi.png` });
    console.log(nome, 'dopo Esc', await page.locator('#thanksOverlay').count(), await page.locator('#recapOverlay').count());
    await page.reload();
    await page.waitForTimeout(2500);
    console.log(nome, 'ricaricata', await page.locator('#thanksOverlay').count(), await page.locator('#recapOverlay').count());
    expect(t.img).toBe(0);
  });
}
