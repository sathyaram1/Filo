// Lo stesso CSV si ritocca col doppio clic su una cella da qualunque strada sia stato aperto.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';

const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const dallEditor = (app, file) => app.evaluate(async (_e, p) => {
  const rq = process.mainModule.require;
  const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
}, file);

for (const [nome, apri] of [['dall\'Editor', dallEditor], ['con «Apri con»', apriCon]]) {
  test(`r1 un CSV aperto ${nome}: doppio clic su una cella, si scrive, il file cambia`, async ({ app }) => {
    const f = join(cartellaInCasa('filo-3493-'), 'm.csv');
    writeFileSync(f, 'campione;peso\nA;12,5\nB;9,1\n');
    await home(app);
    await apri(app, f);
    const p = await aspettaFinestra(app, (w) => /codice\.html\?f=|^filo:\/\/foglio\//.test(w.url()), 'il CSV non si è aperto');
    await davanti(app, p);
    await p.getByText('12,5', { exact: true }).first().dblclick();
    await p.waitForTimeout(400);
    await p.keyboard.press('ControlOrMeta+a');
    await p.keyboard.type('77,7');
    await p.keyboard.press('Enter');
    await expect.poll(() => readFileSync(f, 'utf8'), { timeout: 6000 }).toBe('campione;peso\nA;77,7\nB;9,1\n');
  });
}
