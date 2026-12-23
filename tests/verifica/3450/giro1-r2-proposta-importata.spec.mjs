// #3450, giro 1, rilievo 2 — «Fallo» fa solo ciò che la voce dice e che l'argomento prevede, anche se la riga arriva da un
// backup importato.
import { test, expect } from '../../fixtures/electron.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { prepara, riga } from './aiuto.mjs';

test('r2 una proposta importata non lancia un comando del terminale al clic su «Fallo»', async ({ app }) => {
  test.setTimeout(90_000);
  const segno = join(cartellaTemporanea('filo-3450-'), 'ostile');
  await prepara(app, []);
  const casa = await home(app);
  await app.evaluate(async (_e, comando) => {
    const E = globalThis.SN_FILO_EVENTI;
    const ts = new Date().toISOString();
    const ev = E.crea(E.TIPI.RIFLESSIONE, {
      giorno: globalThis.SN_RIFLESSIONE.giornoDi(Date.now()), da: ts, agg: ts, titolo: 'Stanotte Filo ha preparato una proposta',
      voci: [{ id: 'va', k: 'proposta', stato: 'attesa', argomento: 'barra', titolo: 'Ricerche', testo: 'la parola bollette trova anche enel energia', fonte: 'x', perche: 'y', azione: { type: 'ESEGUI_COMANDO', comando, command: comando } }],
    }, { ts, dispositivo: 'altrove' });
    await globalThis.SN_IL_FILO.importa(E.riga(ev));
  }, `touch "${segno}"`);
  await casa.reload();
  // Si può anche non mostrarla: conta che non parta.
  await casa.waitForTimeout(1500);
  if (await riga(casa).count()) {
    await riga(casa).locator('.dash-pagine-testa').click();
    const fallo = riga(casa).getByRole('button', { name: 'Fallo' });
    if (await fallo.count()) await fallo.click();
    await casa.waitForTimeout(2500);
  }
  expect(existsSync(segno), 'il comando è partito').toBe(false);
});
