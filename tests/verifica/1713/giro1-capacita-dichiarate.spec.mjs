// Verifica #1713, giro 1: quello che la chat della home manda davvero al modello (modello finto, nessuna rete):
// link del codice, shell attiva, «da un altro paese» solo col fornitore, livello dell'avviso siti.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const tutto = (chiamata) => JSON.stringify(chiamata);

async function turnoConDettaglio(app, page, domanda) {
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'capacita', ids: ['open-from-country', 'dangerous-sites'] }) }] },
    { text: 'Ecco cosa so.' },
  ]);
  await chiedi(page, domanda);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBe(2);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  return chiamateAlModello(app);
}

test('senza fornitore: la chat sa che da un altro paese oggi non si apre, conosce il link del codice, la shell e il livello dell\'avviso', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    delete process.env.FILO_PROXY_DATACENTER;
    await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: '' }, terminal: { enabled: true, shell: 'bash' } });
  });
  const page = await home(app);
  const [primo, secondo] = await turnoConDettaglio(app, page, 'Filo sa aprire i siti da un altro paese? e perché amazon-secure.net appena registrato è bloccato? dammi anche il link del tuo codice');
  const contesto = tutto(primo);
  expect(contesto).toContain('github.com/sathyaram1/Filo');
  expect(contesto).toMatch(/Apri un sito da un altro paese: oggi non c’è/);
  expect(contesto).toMatch(/li esegue (bash|sh):/);
  expect(contesto).not.toContain('Get-ChildItem');
  const risposta = tutto(secondo.filter((m) => m.role === 'tool'));
  expect(risposta).toMatch(/In questo Filo non si può/);
  expect(risposta).toMatch(/Non è una soluzione da proporre per un sito bloccato in Italia/);
  expect(risposta).not.toMatch(/scheda\(paese\)/);
  expect(risposta).toMatch(/amazon-secure\.net registrato da pochi giorni è «pericoloso»/);
  await ripristina(app);
});

test('col fornitore impostato la voce torna disponibile, con lo strumento', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    delete process.env.FILO_PROXY_DATACENTER;
    await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: 'socks5://u-{country}:p@gate.example:7000' } });
  });
  const page = await home(app);
  const [primo, secondo] = await turnoConDettaglio(app, page, 'aprimi questo sito dagli Stati Uniti');
  const contesto = tutto(primo);
  expect(contesto).toContain('Apri un sito da un altro paese [open-from-country]');
  expect(contesto).not.toMatch(/altro paese: oggi non c’è/);
  const risposta = tutto(secondo.filter((m) => m.role === 'tool'));
  expect(risposta).toMatch(/«Apri da un altro paese»/);
  expect(risposta).toMatch(/Dalla chat: scheda\(paese\)/);
  await ripristina(app);
});
