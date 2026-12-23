// Verifica #1908 giro 1, r2: cancellando per sempre più di cinque file (o più di sei righe di memoria) il riquadro nomina
// solo i primi e «altri N», senza un modo di leggere gli altri e senza dire in quali cartelle stanno.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

test('r2 otto file di due cartelle: nel riquadro si leggono tutti, con la cartella', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v1908-r2-');
  for (const c of ['Fatture', 'Foto']) mkdirSync(join(dir, c));
  const nomi = ['gennaio', 'febbraio', 'marzo', 'aprile'].map((n) => join(dir, 'Fatture', `${n}.pdf`))
    .concat(['mare', 'monti', 'laurea', 'nonna'].map((n) => join(dir, 'Foto', `${n}.jpg`)));
  for (const f of nomi) writeFileSync(f, f);
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    await modelloFinto(app, [
      { toolCalls: [{ id: 'e', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi: nomi, per_sempre: true }) }] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, 'cancella per sempre quei file');
    const b = page.locator('.dash-action-btn-primary').last();
    await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
    if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    const st = await confirmState(page);
    await page.screenshot({ path: 'tests/.shots/v1908/otto-file.png' });
    const visto = [st.title, ...(st.fatti || []), st.text].join('\n');
    await clickConfirm(page, 'cancel');
    expect(st.forte).toBe(true);
    for (const n of ['gennaio', 'aprile', 'mare', 'monti', 'laurea', 'nonna']) expect(visto, `si legge anche «${n}»`).toContain(n);
    for (const c of ['Fatture', 'Foto']) expect(visto, `si legge la cartella «${c}»`).toContain(c);
  } finally {
    await ripristina(app);
  }
});
