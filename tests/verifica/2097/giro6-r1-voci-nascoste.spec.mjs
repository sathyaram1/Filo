// Verifica #2097, giro 6, rilievo 1: sul tasto destro dell'avviso che suona e sulla domanda di un permesso le scelte
// chieste per nome si vedono tutte appena il menu si apre, senza sapere che un'icona ne nasconde altre.
import { test, expect } from '../../fixtures/electron.mjs';
import { aspettaGriglia, vociDelMenu } from '../../helpers/menuLinguetta.mjs';

test.describe.configure({ retries: 0 });

const suonano = (app, voci) => app.evaluate(async (_e, voci) => {
  const fine = new Date(Date.now() - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', voci.map((v) => ({ kind: 'timer', startedAt: new Date(Date.now() - 600000).toISOString(),
    endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000, ...v })));
  globalThis.SN_BROADCAST_LIVE?.();
}, voci);
async function vociSullAvviso(app, shell, sicura) {
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await shell.locator('#ring-indicator').click({ button: 'right' });
  // Conta che la scelta si veda, a icona o scritta: `aspettaGriglia` vorrebbe ogni voce a icona.
  return (await aspettaMenu(app, (voci) => voci.some((v) => v.testo === sicura))).map((v) => v.testo);
}

test('r1 Posponi di 10 minuti si vede nel menu dell\'avviso accanto a quello di 5', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await suonano(app, [{ id: 'r1-a', label: 'Pasta' }]);
  const voci = await vociSullAvviso(app, shell, 'Posponi di 5 minuti');
  expect(voci).toContain('Posponi di 5 minuti');
  expect(voci).toContain('Posponi di 10 minuti');
});

test('r1 con due scadenze che suonano il menu mostra Ferma per tutte e due', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await suonano(app, [{ id: 'r1-b', label: 'Pasta' }, { id: 'r1-c', label: 'Forno' }]);
  const voci = await vociSullAvviso(app, shell, 'Posponi di 5 minuti');
  expect(voci).toContain('Ferma «Pasta»');
  expect(voci).toContain('Ferma «Forno»');
});

test('r1 con una conversazione il menu mostra sia Apri nel filo sia Apri i timer', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await suonano(app, [{ id: 'r1-d', label: 'Pasta', chat: 'c-r1' }]);
  const voci = await vociSullAvviso(app, shell, 'Posponi di 5 minuti');
  expect(voci).toContain('Apri nel filo');
  expect(voci).toContain('Apri i timer');
});
