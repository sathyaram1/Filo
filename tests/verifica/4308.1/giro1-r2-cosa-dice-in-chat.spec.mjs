// #4308.1, giro 1. Ciò che Filo legge del riavvio, e quindi racconta, deve essere vero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, guardianoPassa, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, finestra, inChat } from './windowsFinto.mjs';

test('r2 «perché non hai riavviato?» nomina la sveglia che ferma il riavvio, non quella che suona prima', async ({ app }) => {
  await windowsFinto(app);
  // Riavvio chiesto fra 12 ore: la sveglia fra 5 ore sarà già suonata, quella fra 16 lo ferma.
  const [prima, dopo] = await app.evaluate(async () => {
    const ore = [5, 16].map((h) => Date.now() + h * 3600_000);
    await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS, ore.map((x, i) => ({ id: `s${i}`, kind: 'alarm', label: 'Sveglia', endsAt: new Date(x).toISOString() })));
    return ore.map((x) => globalThis.SN_RIAVVIO_PC.oraDi(x));
  });
  expect(await inChat(app, { operazione: 'quando', minuti: 12 * 60 })).toContain(dopo);
  const perche = await inChat(app, { operazione: 'perche' });
  expect(perche).toContain(`alle ${dopo}`);
  expect(perche).not.toContain(`alle ${prima}`);
});

test('r3 «Lascia stare» non ferma il riavvio da solo, e Filo non legge che l’utente l’ha annullato', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'ecco' }]);
  await guardianoPassa(app);
  await windowsFinto(app, [finestra('Excel', 11, 'Conti.xlsx - Excel')]);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
  const c = casa.locator('#accade .dash-carta', { hasText: 'Windows' });
  await c.getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(c.getByRole('button', { name: 'Chiudi e riavvia' })).toBeEnabled();
  await c.getByRole('button', { name: 'Lascia stare' }).click();
  await expect(c.getByRole('button', { name: 'Riavvia adesso' })).toBeVisible();
  expect((await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.fermo())).fino, 'il riavvio da solo resta attivo').toBe(null);
  await chiedi(casa, 'stanotte riavvierai il PC?');
  await expect(casa.locator('#bubbles')).toContainText('ecco', { timeout: 20_000 });
  const letto = JSON.stringify((await chiamateAlModello(app)).at(-1));
  expect(letto).toContain('Riavvio pronto nella home');
  expect(letto, 'per Filo «annulla» è il fermo fino al mattino dopo').not.toContain('Non riavvio il PC');
});

test('r4 se Windows non fa partire il riavvio, Filo non dice che l’ha fermato l’utente', async ({ app }) => {
  await homeIntera(app);
  await windowsFinto(app);
  await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = Object.assign(globalThis.__pc, { fermoS: 7200, parte: false });
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    R.imposta({ adesso: () => Date.now() + g.letture * 300_000, avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
    for (let i = 0; i < 5 && !g.riavvii; i++) await R.giro();
  });
  expect(await app.evaluate(() => globalThis.__pc.riavvii)).toBe(1);
  expect(await inChat(app, { operazione: 'perche' })).not.toContain('L\'utente l\'ha fermato');
});

test('r5 con «Avvisami soltanto» acceso, «riprendi» indica l’impostazione che ferma davvero', async ({ app }) => {
  await windowsFinto(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riavvioPc: { acceso: true, minuti: 30, soloAvviso: true } }));
  expect(await inChat(app, { operazione: 'riprendi' })).toMatch(/soloAvviso|[Aa]vvisami soltanto/);
});
