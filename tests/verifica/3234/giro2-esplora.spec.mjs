// Esplorazione del giro 2 (#3234): si cancella prima della critica.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

mkdirSync('tests/.shots', { recursive: true });

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    if (globalThis.__cercaVera) globalThis.SN_WEB_SEARCH.search = globalThis.__cercaVera;
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

for (const [nome, frase] of [['segnalato', 'il wifi va a scatti, controlla il lag del Wi-Fi'], ['secca', 'ho una rete a 5 GHz?'], ['elenco', 'quali reti Wi-Fi ci sono?']]) {
  test(`dump ${nome}`, async ({ app }) => {
    await livelloAutonomia(app, 'conservativo');
    await app.evaluate(async () => {
      globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({ async wifiElenco() { return { ok: true, acceso: true, attuale: 'Casa', reti: [{ nome: 'Casa', attiva: true, banda: '2,4' }, { nome: 'Ufficio', attiva: false, inVista: false }],
        scansione: [{ ssid: 'Casa', segnale: 35, inUso: true, sicurezza: 'personale', bande: ['2,4'] }, { ssid: 'Casa', segnale: 70, sicurezza: 'personale', bande: ['5'] }, { ssid: 'Vicino', segnale: 60, sicurezza: 'personale', bande: ['5'] }] }; } });
      globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(null);
      globalThis.__cercaVera = globalThis.SN_WEB_SEARCH.search;
      globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Perche il Wi-Fi rallenta', url: 'https://esempio.test/', content: 'la banda a 2,4 GHz è più affollata' }] });
    });
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'c1', name: 'CERCA_WEB', arguments: JSON.stringify({ query: 'lag wifi' }) }] },
      { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ elenca: true }) }] },
      { text: 'Ti chiedo conferma per leggere le reti Wi-Fi.' },
      { text: 'RISPOSTA DOPO.' },
    ]);
    await chiedi(page, frase);
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere');
    await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble', { hasText: 'RISPOSTA DOPO' }).first()).toBeVisible({ timeout: 15_000 });
    writeFileSync(`tests/.shots/3234-${nome}.json`, JSON.stringify((await chiamateAlModello(app))[3]));
  });
}
