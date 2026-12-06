// Verifica #2886 giro 1, rilievo 1: la linguetta di un file senza titolo suo porta il nome del file come lo vede l'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const titoliFile = (app) => tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.title));

test('r1 un file col cancelletto o la percentuale nel nome ha il suo nome sulla linguetta e nell\'archivio, non la versione codificata', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('v2886-'), 'documenti');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nomi = ['Fattura #12.txt', 'sconto 50%.txt'];
  for (const [i, nome] of nomi.entries()) {
    writeFileSync(join(dir, nome), 'x');
    const r = await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` });
    expect(r.executed, JSON.stringify(r)).toBe(true);
    await expect.poll(() => titoliFile(app).then((l) => l.length), { timeout: 10_000 }).toBe(i + 1);
  }
  await expect.poll(() => titoliFile(app), { timeout: 8000, message: 'sulla linguetta' }).toEqual(nomi);
  const ids = await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.id));
  for (const id of ids) await tm(app, (t, i) => t.closeTab(i), id);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta())
    .filter((x) => /^file:/.test(String(x.url || ''))).map((x) => x.title).sort()), { timeout: 8000, message: 'nell\'archivio' }).toEqual([...nomi].sort());
});
