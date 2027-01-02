// #4487, giro 2, rilievo 4: «rimetti» con le foto già tornate al Visore non dice che un altro programma non c'è.
import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { casa, avvia, registra, doppioClic, manca } from '../../helpers/casaLinux.mjs';

test.beforeEach(() => { test.skip(!!manca(), manca()); });

test('r4: le .jpg le apre il Visore: «rimetti» non dice «non c\'è un altro programma che le apra»', async () => {
  const c = casa();
  const app = await avvia(c);
  try {
    await registra(app);
    expect((await doppioClic(app, 'scegli', 'foto', true)).ok).toBe(true);
    expect((await doppioClic(app, 'scegli', 'foto', false)).frase).toBe('Le foto tornano al programma di prima.');
    expect(c.predefinito('image/jpeg')).toBe('eog.desktop');
    expect((await doppioClic(app, 'scegli', 'foto', false)).frase).not.toContain('non c\'è un altro programma');
  } finally { await chiudiApp(app); }
});
