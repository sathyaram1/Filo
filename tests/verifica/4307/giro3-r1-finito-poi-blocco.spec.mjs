// #4307 giro 3, rilievo 1: un file già arrivato resta arrivato anche se Filo si blocca dopo, senza riscaricarlo.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { lancio } from '../../helpers/appCondivisa.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { corpoACaso, serverCheCade } from '../../helpers/serverCheCade.mjs';
import { stratoConMenu } from '../../helpers/menuContestuale.mjs';

async function finitoPoiBlocco(nome, altre, avvia) {
  const dati = cartellaTemporanea('filo-finito-');
  const srv = await serverCheCade({ [nome]: { corpo: corpoACaso(3), riprese: true, etag: '"f"', pezzo: 48 * 1024, altre } },
    { pagina: `<video id="v" src="/${nome}" preload="none" width="320" height="180" style="background:#888"></video>` });
  let app; let shell;
  const apri = async () => {
    app = await electron.launch(lancio(dati));
    shell = await primaFinestra(app);
    await shell.waitForFunction(() => !!window.filoShell?.downloads);
  };
  const righe = async () => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
  try {
    await apri();
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    await avvia(page, nome);
    await expect.poll(async () => (await righe())[0]?.state, { timeout: 30_000 }).toBe('completed');
    await new Promise((r) => setTimeout(r, 8000));
    const finito = new Promise((r) => app.process().once('exit', r));
    app.process().kill('SIGKILL');
    await finito;
    const prima = srv.richieste.length;
    await apri();
    await new Promise((r) => setTimeout(r, 6000));
    expect(srv.richieste.length).toBe(prima);
    expect((await righe()).map((r) => [r.filename, r.state])).toEqual([[nome, 'completed']]);
    const dir = join(dati, 'downloads');
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([nome]);
  } finally { await chiudiApp(app).catch(() => {}); await srv.close(); togliCartella(dati); }
}

test('r1 file di un link finito, Filo ammazzato otto secondi dopo e riaperto: nessun secondo scaricamento', async () => {
  test.setTimeout(120_000);
  await finitoPoiBlocco('girato.bin', undefined, (page, nome) => page.locator(`a[href="/${nome}"]`).click());
});

test('r1 lo stesso per «Salva video come…»', async () => {
  test.setTimeout(120_000);
  await finitoPoiBlocco('clip.mp4', { 'Content-Type': 'video/mp4' }, async (page) => {
    await page.locator('#v').click({ button: 'right' });
    await (await stratoConMenu(page)).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
  });
});
