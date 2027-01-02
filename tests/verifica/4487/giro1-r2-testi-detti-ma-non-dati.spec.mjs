import { test, expect } from '@playwright/test';
import { casa, avvia, davvero, predefinito, manca, chiudiApp, A, D } from './casaLinux.mjs';

test('r2 «apri i txt con Filo» in chat: o i .txt passano a Filo, o la risposta dice che restano fuori', async () => {
  test.skip(manca(), 'servono gio e xdg-mime');
  const c = casa();
  const app = await avvia(c);
  try {
    await davvero(app, A, 'sincronizza');
    const r = await davvero(app, D, 'daParole', ['testi'], 'scegli');
    expect(r.ok).toBe(true);
    const diFilo = /^filo-/.test(predefinito(c, 'text/plain'));
    expect(diFilo || /\.txt/.test(r.frase), `«${r.frase}», e il .txt si apre con ${predefinito(c, 'text/plain')}`).toBe(true);
  } finally { await chiudiApp(app); }
});
