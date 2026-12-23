// #2134.1: una password corta con un simbolo, scritta con la barra davanti al simbolo come in un comando o in un testo
// formattato, è ancora la password intera e non deve arrivare al modello.
import { test, expect } from '../../fixtures/electron.mjs';
import { giroDiRicerca } from './aiuto-chat.mjs';

for (const [nome, password, scritta] of [
  ['trattino basso', 'sole_luna9', 'sole\\_luna9'],
  ['e commerciale', 'verde&luna1', 'verde\\&luna1'],
]) {
  test(`r2 la password corta con la barra davanti al simbolo (${nome}) non arriva al modello`, async ({ app }) => {
    test.setTimeout(60_000);
    const { visti } = await giroDiRicerca(app, {
      proxy: `http://mario:${password}@gate.example.net:7000`, cerca: 'meteo', pagina: `password ${scritta} fine`,
    });
    expect(visti).toContain('password ');
    expect(visti.replace(/\\/g, ''), 'la password è arrivata al modello').not.toContain(password);
  });
}
