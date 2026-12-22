// #3381, rilievo 1: col fornitore che chiede la password (com'è scritto l'indirizzo di quasi tutti), un file partito da un
// altro paese si rifà anche quando la sua scheda non c'è più: a Filo riavviato e, a scheda chiusa, con «Pausa».
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sitoOccupato, proxyConPassword, elenco, riga, impostaFornitore, conLaScheda, dallaFrancia, riprova, riscarica } from './aiuti.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const lancia = (userData) => electron.launch({
  args: [...argomentiScala, '.'], cwd: APP_ROOT,
  env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_TEST_IN_PAUSA_APERTE: '1', FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
});

for (const [azione, stato] of [['Riprova', 'interrupted'], ['Ri-scarica', 'completed']]) {
  test(`r1 Filo chiuso e riaperto, proxy con password: «${azione}» porta il file, dal paese di prima`, async () => {
    test.setTimeout(180_000);
    const userData = cartellaTemporanea('filo-3381-');
    const proxy = await proxyConPassword();
    const sito = await sitoOccupato('riavvio.pdf', { aperto: stato === 'completed' });
    let app = await lancia(userData);
    try {
      const prima = await primaFinestra(app);
      await impostaFornitore(app, proxy.port);
      const { id } = await dallaFrancia(app, prima, (u) => prima.evaluate((x) => window.filoShell.tabs.open(x), u), `${sito.base}/pagina`, 'riavvio.pdf', stato);
      await expect.poll(() => { try { return readFileSync(join(userData, 'storage.json'), 'utf8').includes('"country":"fr"'); } catch (_) { return false; } }, { timeout: 15000 }).toBe(true);
      await chiudiApp(app, { tetto: 15000 });
      app = await lancia(userData);
      const shell = await primaFinestra(app);
      await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 20000 }).toBe(stato);
      sito.stato.aperto = true;
      const giaViste = sito.stato.viste.length;
      expect(await (azione === 'Riprova' ? riprova : riscarica)(shell, id)).toMatchObject({ ok: true });
      const nuova = async () => (await elenco(shell)).find((x) => (azione === 'Riprova' ? x.id === id : x.id !== id));
      await expect.poll(async () => { const s = (await nuova())?.state; return s === 'completed' || s === 'interrupted' ? s : 'attesa'; }, { timeout: 45000 }).toBe('completed');
      expect(sito.stato.viste.length).toBe(giaViste + 1);
      expect(proxy.viste.at(-1).chi).toBe('utente-fr:segreto');
    } finally {
      await chiudiApp(app); await sito.close(); await proxy.close();
      rmSync(userData, { recursive: true, force: true });
    }
  });
}

test('r1 scheda chiusa, proxy con password: il file grosso rifatto ha ancora «Pausa»', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const proxy = await proxyConPassword();
  const sito = await sitoOccupato('grosso.pdf', { lento: true });
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, id } = await dallaFrancia(app, shell, openTab, `${sito.base}/pagina`, 'grosso.pdf');
    await conLaScheda(app, tabId, 'closeTab');
    sito.stato.aperto = true;
    expect(await riprova(shell, id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, id))?.receivedBytes || 0, { timeout: 30000 }).toBeGreaterThan(0);
    const r = await riga(shell, id);
    expect({ stato: r.state, pausa: r.canPause }).toEqual({ stato: 'progressing', pausa: true });
  } finally { await sito.close(); await proxy.close(); }
});
