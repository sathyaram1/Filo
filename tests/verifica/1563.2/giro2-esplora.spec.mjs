// Esplorazione del giro 2: non asserisce niente, si cancella prima del verdetto.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, riga, correggi, manda } from './semina.mjs';

const usa = (azione, resto) => ({ toolCalls: [{ id: `m${JSON.stringify(resto).length}`, name: 'memoria', arguments: JSON.stringify({ azione, ...resto }) }] });
function cerca(dir, t, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    let s; try { s = statSync(p); } catch (_) { continue; }
    if (s.isDirectory()) { if (!/Cache|GPU|Partitions|blob/i.test(f)) cerca(p, t, out); continue; }
    if (s.size > 2e7) continue;
    let c = ''; try { c = readFileSync(p, 'utf8'); } catch (_) {}
    let i = -1; while ((i = c.indexOf(t, i + 1)) >= 0) out.push(`${f}: …${c.slice(Math.max(0, i - 150), i + 60)}`);
  }
  return out;
}
async function perSempre(page, testo) {
  const nascoste = page.locator('.qd-gruppo[data-gruppo="nascoste"]');
  const n = nascoste.locator('.qd-riga', { hasText: testo });
  await expect(n).toHaveCount(1);
  if (!await n.isVisible()) await nascoste.locator('summary').click();
  await n.hover();
  await n.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(() => confirmText(page)).toContain(testo);
  await clickConfirm(page, 'ok');
  await expect(page.locator('#esito')).toContainText('Cancellata per sempre');
}

test('L sul disco dopo «Cancella per sempre», diario e memoria', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await semina(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.scriviLezione('Preferisce il caffè senza zucchero', { fonti: [] }));
  const dati = await app.evaluate(({ app: a }) => process.env.FILO_USER_DATA || a.getPath('userData'));
  try {
    await modelloFinto(app, [{ text: 'Uno.' }, usa('correggi', { testo: 'relatore', nuovo: 'mail alla segreteria e volo per Porto' }), { text: 'Due.' }, { text: 'Tre.' }]);
    await manda(app, casa, 'ciao', 'Uno.');
    await chiedi(casa, 'era la segreteria');
    await expect.poll(() => confirmText(casa), { timeout: 15_000 }).toContain('segreteria');
    await clickConfirm(casa, 'ok');
    const page = await openTab(QUADERNO);
    await expect(riga(page, 'segreteria')).toHaveCount(1);
    await correggi(page, 'Pepe', 'portato Pepe a fare il vaccino');
    await correggi(page, 'caffè', 'Preferisce il tè verde');
    for (const t of ['fare il vaccino', 'tè verde', 'segreteria']) {
      await riga(page, t).locator('.qd-tasto.qd-via').click({ force: true });
      await page.waitForTimeout(400);
      await perSempre(page, t);
    }
    await manda(app, casa, 'buongiorno', 'Tre.');
    await app.evaluate(() => globalThis.SN_FILO_CHATS.copieDimenticate());
    await casa.waitForTimeout(2500);
    for (const t of ['fare il vaccino', 'portato Pepe dal veterinario', 'tè verde', 'volo per Porto', 'scritta la mail al relatore']) console.log('DISCO', t, JSON.stringify(cerca(dati, t), null, 1));
  } finally { await ripristina(app); }
});
