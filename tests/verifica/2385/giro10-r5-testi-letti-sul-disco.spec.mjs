// Verifica #2385 giro 10, rilievo 5: salvando una pagina, Filo non salva il testo di ciò che il modello aveva letto nel
// turno. Filo promette che di quello che legge «resta com'è andata, non il contenuto». Il primo caso è il confronto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';

const SEGNO = 'TESTO-DEL-SITO-LETTO-7731';
const usa = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

for (const conPagina of [false, true]) {
  test(`r5 il testo di un sito letto non resta nella chat salvata, ${conPagina ? 'mostrando una pagina' : 'senza pagina (confronto)'}`, async ({ app, testServer }) => {
    const articolo = testServer.html(`<title>Notizia</title><article><p>Un articolo di altri. ${SEGNO}.</p></article>`);
    const page = await home(app);
    try {
      await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(u, { activate: false }), articolo);
      await page.waitForTimeout(1500);
      await modelloFinto(app, [
        { text: '', toolCalls: [usa('l1', 'web', { azione: 'leggi', url: articolo })] },
        ...(conPagina ? [{ text: '', toolCalls: [usa('p1', 'home', { azione: 'pagina', html: '<!doctype html><p>Schema</p>', titolo: 'Schema' })] }] : []),
        { text: 'Ecco fatto.' },
      ]);
      await chiedi(page, `leggi ${articolo} e riassumi`);
      await expect.poll(async () => {
        if (await page.locator(CONFIRM_HOST).count()) await clickConfirm(page, 'ok');
        return page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco fatto.' }).count();
      }, { timeout: 20_000 }).toBeGreaterThan(0);
      expect(JSON.stringify(await chiamateAlModello(app)), 'il modello ha letto davvero il sito').toContain(SEGNO);
      await page.waitForTimeout(1500);
      const salvate = await app.evaluate(async () => globalThis.SN_FILO_CHATS.list());
      expect(salvate.some((c) => c.messages.some((m) => /Ecco fatto/.test(String(m.text || '')))), 'la risposta è salvata').toBe(true);
      const dove = salvate.flatMap((c) => c.messages).filter((m) => JSON.stringify(m).includes(SEGNO)).map((m) => Object.keys(m).filter((k) => JSON.stringify(m[k]).includes(SEGNO)));
      expect(dove, 'campi del messaggio salvato che tengono il testo del sito').toEqual([]);
    } finally {
      await ripristina(app);
    }
  });
}
