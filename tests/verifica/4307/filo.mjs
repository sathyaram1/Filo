// Filo su un profilo che si riapre, e un sito che si può far cadere file per file: per le prove del giro su #4307.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { lancio } from '../../helpers/appCondivisa.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { impronta } from '../../helpers/serverCheCade.mjs';

export { expect };
export const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

export const test = base.extend({
  filo: async ({}, use) => {
    const userData = cartellaTemporanea('filo-verifica-4307-');
    const s = { app: null, shell: null, userData, dir: join(userData, 'downloads') };
    s.apri = async () => {
      s.app = await electron.launch(lancio(userData));
      s.shell = await primaFinestra(s.app);
      await s.shell.waitForFunction(() => !!window.filoShell?.downloads);
      await s.app.evaluate(({ BrowserWindow }) => {
        globalThis._avvisi = [];
        const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents;
        const send = wc.send.bind(wc);
        wc.send = (canale, ...a) => { if (/toast/.test(canale)) globalThis._avvisi.push(JSON.stringify(a)); return send(canale, ...a); };
      });
    };
    s.chiudi = async () => { const a = s.app; s.app = null; if (a) await chiudiApp(a); };
    s.ammazza = async () => {
      const a = s.app;
      s.app = null;
      const finito = new Promise((r) => a.process().once('exit', r));
      a.process().kill('SIGKILL');
      await finito;
    };
    s.avvisi = () => s.app.evaluate(() => globalThis._avvisi || []);
    s.file = () => (existsSync(s.dir) ? readdirSync(s.dir) : []);
    s.pezzi = () => s.file().filter((n) => n.includes('filo-part'));
    s.elenco = async () => ((await s.shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
    s.voce = async (nome) => (await s.elenco()).find((r) => decodeURIComponent(r.url).endsWith(`/${nome}`)) || {};
    s.fai = async (cosa, nome, ...arg) => {
      const { id } = await s.voce(nome);
      return s.shell.evaluate(([c, i, a]) => window.filoShell.downloads[c](i, ...a), [cosa, id, arg]);
    };
    s.scheda = async (u) => {
      const prima = s.app.windows().filter((w) => w.url() === u).length;
      await s.shell.evaluate((x) => window.filoShell.tabs.open(x), u);
      let page = null;
      await expect.poll(() => { const l = s.app.windows().filter((w) => w.url() === u); page = l[l.length - 1]; return l.length > prima; }).toBe(true);
      return page;
    };
    s.clicca = async (srv, nome) => {
      const page = await s.scheda(`${srv.base}/`);
      await page.locator(`a[href="/${encodeURIComponent(nome)}"], a[href="/${nome}"]`).first().click();
      return page;
    };
    s.oltre = (nome, byte) => expect.poll(async () => (await s.voce(nome)).receivedBytes || 0, { timeout: 30_000, intervals: [80] }).toBeGreaterThan(byte);
    s.diventa = (nome, st, timeout = 40_000) => expect.poll(async () => (await s.voce(nome)).state, { timeout, intervals: [120] }).toBe(st);
    s.impronta = (nome) => (existsSync(join(s.dir, nome)) ? impronta(readFileSync(join(s.dir, nome))) : 'non c’è');
    await s.apri();
    await use(s);
    await s.chiudi();
    togliCartella(userData);
  },
});
