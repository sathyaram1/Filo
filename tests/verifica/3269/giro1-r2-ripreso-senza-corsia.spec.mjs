// Giro 1, rilievo 2 (#3269): a corsia spenta, un turno fermato dopo la lettura e ripreso ricorda cosa aveva chiesto l'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { chiama, prepara, timer, visto, conferma } from './aiuti.mjs';

test.describe.configure({ timeout: 90_000 });

for (const conCorsia of [true, false]) {
  test(`r2 riassunto e timer, fermato dopo la lettura e ripreso, corsia ${conCorsia ? 'accesa' : 'spenta'}: il timer chiesto parte senza conferma`, async ({ app, testServer }) => {
    const url = testServer.html('<!doctype html><title>r</title><p>Farina.</p>');
    const page = await home(app);
    await prepara(app, {
      corsia: conCorsia ? [{ re: 'timer', intenzione: null, famiglie: ['promemoria'] }] : null,
      chiede: [{ re: 'timer', famiglie: ['promemoria'] }],
      giri: [{ toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] }, { text: 'x', ritardoMs: 8000 }, { toolCalls: [chiama('t1', 'TIMER', { secondi: 300 })] }, { text: 'Fatto.' }],
    });
    await chiedi(page, `riassumimi ${url} e poi metti un timer di 5 minuti`);
    await expect.poll(async () => (await visto(app)).chat.length, { timeout: 20_000 }).toBe(2);
    await page.locator('#stopBtn').click();
    await expect(page.locator('#sendBtn')).toHaveAttribute('data-modo', 'riprendi',{ timeout: 20_000 });
    await page.locator('#sendBtn').click();
    await expect.poll(async () => ((await conferma(page).count()) ? 'chiede conferma' : (await timer(app)) ? 'partito' : 'aspetto'), { timeout: 20_000 }).not.toBe('aspetto');
    await expect(conferma(page)).toHaveCount(0);
    expect(await timer(app)).toBe(1);
  });
}
