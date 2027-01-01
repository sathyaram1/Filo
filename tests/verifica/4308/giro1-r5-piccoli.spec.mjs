// #4308, giro 1 — i rilievi minori: «Lascia stare» detto subito, il PC tenuto sveglio senza fine, le frasi non vere.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, giro, carta } from './finto.mjs';

const tasto = (casa, name) => carta(casa).getByRole('button', { name });

test('r5 «Lascia stare» mentre un programma si sta ancora chiudendo: il programma torna', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; g.suChiudi = () => { setTimeout(() => { g.finestre = []; }, 2500); }; });
  await giro(app);
  await tasto(casa, 'Riavvia adesso').click();
  await tasto(casa, 'Chiudi e riavvia').click();
  await tasto(casa, 'Lascia stare').click();
  await casa.waitForTimeout(6000);
  expect([await pc(app, 'riavvii'), (await pc(app, 'finestre')).map((w) => w.nome)]).toEqual([0, ['Excel']]);
});

test('r6 un programma che lavora sempre non tiene sveglio il PC per ore', async ({ app }) => {
  await homeIntera(app);
  await windowsFinto(app);
  const svegli = await app.evaluate(async () => {
    const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
    g.processi = [{ p: 7, e: 'C:\\x\\nuvola.exe', cpu: 0.5 }]; g.fermoS = 3600; g.password = false;
    for (let h = 0; h < 10; h++) { for (let i = 0; i < 6; i++) { await R.giro(); g.scarto += 600e3; } g.fermoS += 3600; }
    return g.svegli;
  });
  expect(svegli).toBe(0);
});

test('r7 con «Avvisami soltanto» il tasto «Più tardi» non promette di riavviare', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riavvioPc: { acceso: true, minuti: 30, soloAvviso: true } }));
  await giro(app);
  await expect(tasto(casa, 'Più tardi')).not.toHaveAttribute('title', /Lo faccio io/);
});

test('r8 la conferma di «riavvia stanotte» dice da che ora', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'b', name: 'computer', arguments: JSON.stringify({ azione: 'riavvio', operazione: 'quando', minuti: 300 }) }] }, { text: 'Fatto così.' }]);
  await chiedi(casa, 'riavvia stanotte');
  const ferma = casa.locator('#bubbles');
  await expect(ferma).toContainText('Riavviare il PC', { timeout: 15000 });
  await casa.waitForTimeout(1000);
  await casa.screenshot({ path: 'tests/.shots/v-conferma.png' });
  await expect(ferma).toContainText(/Riavviare il PC[^.]*(\d\d:\d\d|5 ore)/);
});

test('esplora: testo a metà nella casella della home', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await casa.locator('#input').click();
  await casa.keyboard.type('domani ricordami di');
  await casa.waitForTimeout(1500);
  const r = await app.evaluate(async () => { const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi(); const v = R.vista().righe.map((x) => x.testo); await R.conferma(); return v; });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await casa.reload();
  await casa.waitForTimeout(2500);
  console.log('HOME', JSON.stringify(r), JSON.stringify(await casa.locator('#input').inputValue()));
});
