import { test, expect } from '@playwright/test';
import { casa, avvia, davvero, predefinito, offerti, manca, chiudiApp, A, D } from './casaLinux.mjs';

test('r1 Linux: scelto Filo per le foto dal gestore dei file, «Rimetti il programma di prima» le ridà al Visore', async () => {
  test.skip(manca(), 'servono gio e xdg-mime');
  const c = casa();
  const app = await avvia(c);
  try {
    await davvero(app, A, 'sincronizza');
    for (const m of ['image/jpeg', 'image/png', 'image/gif']) c.sh('gio', 'mime', m, 'filo-apri.desktop');
    expect(offerti(c, 'image/jpeg')).toContain('eog.desktop');
    const r = await davvero(app, D, 'scegli', 'foto', false);
    expect.soft(r.frase).not.toContain('non c\'è un altro programma');
    expect(predefinito(c, 'image/jpeg')).toBe('eog.desktop');
  } finally { await chiudiApp(app); }
});
