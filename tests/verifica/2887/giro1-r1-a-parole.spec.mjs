// #2887 giro 1, rilievo 1: a parole, a griglia piena, un sito portato al posto di un'app la manda nel «+»; l'utente e
// Filo devono saperlo, come col trascinamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const pieni = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));
const layout = (app) => app.evaluate(async () => (await chrome.storage.local.get('filo_carte_home')).filo_carte_home);
const ultimoEsito = async (app) => {
  const c = await chiamateAlModello(app);
  const t = [...(c[c.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  return String(t && t.content);
};

for (const [nome, chiamata, spinta, titolo] of [
  ['CARTA_HOME', { name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'Pieno 18', posto: 1 }) }, 'cerca', 'Cerca nel filo'],
  ['BARRA_SITI', { name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'sposta', voce: 'Pieno 19', prima_di: 'Memorie' }) }, 'cronologia', 'Memorie'],
]) {
  test(`r1 a parole (${nome}) a griglia piena: l'app mandata nel «+» la dicono la home e Filo`, async ({ app }) => {
    test.setTimeout(90_000);
    await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, pieni);
    const page = await home(app);
    await page.reload();
    await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', ...chiamata }] }, { text: 'Fatto.' }]);
    try {
      await page.locator('#input').fill('metti il sito al posto di quell\'app');
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toHaveCount(1, { timeout: 15_000 });
      await expect.poll(async () => (await layout(app)).riposti).toContain(spinta);
      await expect(page.locator(`${GRIGLIA} [data-id="${spinta}"]`)).toHaveCount(0);
      // Filo lo sa, per dirlo nella risposta.
      expect(await ultimoEsito(app)).toContain(titolo);
      // E lo dice la home, senza contare sul modello: la riga della chat o l'avviso.
      const visto = `${await page.locator('#bubbles').innerText()} ${await page.locator('#dashFlash').textContent().catch(() => '')}`;
      expect(visto).toContain(`${titolo} è nel «+»`);
    } finally { await ripristina(app); }
  });
}
