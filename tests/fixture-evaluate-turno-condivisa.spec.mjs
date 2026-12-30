// La stessa regola di fixture-evaluate-contesto.spec.mjs per l'app condivisa da un file intero (#2945): anche lì
// app.evaluate aspetta il suo turno, invece di entrare a metà di un modulo che il main sta caricando.
import { appCondivisa } from './helpers/appCondivisa.mjs';
import { caricaModuloLento, exportsDelModulo } from './helpers/mainOccupato.mjs';

const { test, expect } = appCondivisa();

test('con l\'app condivisa una chiamata fatta mentre il main carica un modulo trova il modulo intero', async ({ app }) => {
  const file = await caricaModuloLento(app, 1500);
  await new Promise((r) => setTimeout(r, 300));
  expect(await exportsDelModulo(app, file)).toBe('function');
});
