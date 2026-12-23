// #3396 giro 1: le due segnalazioni rifatte con le loro parole, in diretta, a fine turno e a chat riaperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const lettura = { id: 'c0', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
const EVENTO = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ titolo: 'TARI', inizio: '2027-03-05T21:00', fine: '2027-03-05T23:00' }) };
const timer = { id: 't1', name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta: 'privacy' }) };
const volte = (t, x) => t.split(x).length - 1;
const TARI = 'Hai pagato 305,40 € di TARI, in due rate:\n\n- 152,70 € a giugno\n- 152,70 € a dicembre';
const CHAT = 'Le tue chat le leggi solo tu. Stanno sul tuo computer, in una cartella che nessuno di Filo può aprire.\n\n'
  + 'Quando mi scrivi, il testo va al modello che risponde, e basta.\n\n'
  + 'Ho già acceso le protezioni che servono: le password non partono mai.\n\n'
  + 'Torniamo a noi: cosa ci fai col computer, di solito? Lavoro, studio, svago?';

const casi = [
  ['#1167.2: ripete la risposta uguale', [{ toolCalls: [lettura] }, { text: TARI, toolCalls: [EVENTO] }, { text: TARI, parolaMs: 20 }], ['Hai pagato', 'giugno'], TARI],
  ['#1167.2: comincia con lei e aggiunge', [{ toolCalls: [lettura] }, { text: TARI, toolCalls: [EVENTO] }, { text: `${TARI}\n\nTi ho messo il bottone.`, parolaMs: 20 }], ['Hai pagato', 'giugno', 'Ti ho messo'], `${TARI}\n\nTi ho messo il bottone.`],
  ['#1921.4: riscrive gli ultimi due paragrafi', [{ text: CHAT, toolCalls: [lettura, timer] }, { text: CHAT.split('\n\n').slice(2).join('\n\n'), parolaMs: 20 }], ['le leggi solo tu', 'Ho già acceso', 'Torniamo a noi'], CHAT],
  ['#1921.4: la nota fra quadre sotto la battuta', [{ text: CHAT, toolCalls: [lettura, timer] },
    { text: 'Dimmi pure.\n\n[La risposta sopra resta quella: niente vendite di dati. C\'è ancora il primo punto del nostro accordo, chi sei]', parolaMs: 20 }], ['le leggi solo tu', 'Dimmi pure'], `${CHAT}\n\nDimmi pure.`],
];

for (const [nome, giri, unaVolta, attesa] of casi) {
  test(nome, async ({ app }) => {
    test.setTimeout(60_000);
    try {
      await modelloFinto(app, giri.map((g) => ({ text: '', ...g })));
      const page = await home(app);
      await chiedi(page, 'chi legge le mie chat, e quanto ho pagato di tari?');
      const controlla = async () => {
        await expect(page.locator('.dash-bubble-filo')).toHaveCount(1, { timeout: 15_000 });
        const t = await page.locator('.dash-bubble-filo').textContent();
        for (const x of unaVolta) expect(volte(t, x), x).toBe(1);
        expect(t).not.toContain('La risposta sopra');
        if (await page.locator('.dash-activity-note').count()) expect((await page.locator('.dash-activity-note').allTextContents()).join()).not.toContain(unaVolta[0]);
      };
      await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => ((l[0] || {}).messages || []).map((m) => m.text)[1])), { timeout: 20_000 }).toBe(attesa);
      await controlla();
      await page.reload();
      await controlla();
    } finally { await ripristina(app); }
  });
}
