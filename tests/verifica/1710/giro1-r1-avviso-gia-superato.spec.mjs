// #1710 giro 1, rilievo 1: due richieste nello stesso turno, il riquadro della seconda dice spento il blocco appena acceso.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const pref = (id, chiave, valore) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave, valore }) });
const COPPIE = [
  ['siteBlock', 'blocco_siti', 'siti_bloccati', 'aggiungi example.org'],
  ['safeBrowse', 'avviso_siti_pericolosi', 'controlli_rete_siti', 'true'],
];

for (const [ramo, freno, dipende, valore] of COPPIE) {
  test(`r1 acceso ${freno} dal riquadro prima, quello di ${dipende} non lo dice ancora spento`, async ({ app }) => {
    test.setTimeout(90_000);
    const casa = cartellaInCasa('filo-v1710-');
    const doc = join(casa, 'nota.txt');
    writeFileSync(doc, 'Una nota qualunque.\n', 'utf8');
    try {
      const page = await home(app);
      const acceso = () => app.evaluate(async (_e, r) => (await globalThis.SN_STORAGE.getSettings()).security[r].enabled, ramo);
      await app.evaluate((_e, r) => globalThis.SN_STORAGE.updateSettings({ security: { [r]: { enabled: false, networkSignals: false } }, autonomia: { livello: 'conservativo' } }), ramo);
      await modelloFinto(app, [
        { toolCalls: [{ id: 'd1', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: doc }) }] },
        { toolCalls: [pref('p1', freno, 'true'), pref('p2', dipende, valore)] },
        { text: 'Fatto.' },
      ]);
      await chiedi(page, 'leggi nota.txt, poi accendi il controllo e aggiungi la voce');
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
      const primo = (await confirmState(page)).text;
      await scrollConfirmToEnd(page).catch(() => {});
      await clickConfirm(page, 'ok');
      await expect.poll(acceso).toBe(true);
      await expect.poll(async () => ((await page.locator(CONFIRM_HOST).count()) ? (await confirmState(page)).text : primo), { timeout: 10_000 }).not.toBe(primo);
      expect((await confirmState(page)).text).not.toContain('è spento');
    } finally { await ripristina(app); rmSync(casa, { recursive: true, force: true }); }
  });
}
