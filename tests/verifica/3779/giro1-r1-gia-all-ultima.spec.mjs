// Giro 1, rilievo 1: chi ha già l'ultima versione, con le sue impronte non registrate, si sente dire che ne esiste una nuova.
// Il giro vero di electron-updater col GitHubProvider vero; finta solo la rete.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const U = require('../../../src/main/updater.js');
const { BaseUpdater } = require('electron-updater/out/BaseUpdater.js');
const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider.js');

const VERSIONE = '0.2.240';
const TAG = `v${VERSIONE}`;

class Aggiornatore extends BaseUpdater {
  constructor(inUso) {
    super(null, { version: inUso, isPackaged: true, whenReady: async () => {}, onQuit() {}, quit() {} });
    this._logger = { info() {}, warn() {}, error() {}, debug() {} };
    const executor = {
      async request(o) {
        const p = String(o.path);
        if (p.endsWith('/releases/latest')) return JSON.stringify({ tag_name: TAG });
        if (p.endsWith('/releases.atom')) {
          return '<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><entry>'
            + `<link rel="alternate" type="text/html" href="https://github.com/sathyaram1/Filo/releases/tag/${TAG}"/>`
            + `<title>${TAG}</title><content type="html">note</content></entry></feed>`;
        }
        return `version: ${VERSIONE}\nfiles:\n  - url: Filo-Setup.exe\n    sha512: QQ==\n    size: 20\npath: Filo-Setup.exe\nsha512: QQ==\nreleaseDate: '2026-10-21T11:00:00.000Z'\n`;
      },
    };
    this.github = new GitHubProvider({ provider: 'github', owner: 'sathyaram1', repo: 'Filo' }, this,
      { executor, isUseMultipleRangeRequest: false, platform: 'win32' });
  }

  async getUpdateInfoAndProvider() { return { info: await this.github.getLatestVersion(), provider: this.github }; }
}

async function aggiornati(inUso) {
  globalThis.SN_FILO_MEMORY = { listNotifications: async () => [], addNotification: async () => {}, dismissNotification: async () => {} };
  U.perProva({
    piattaforma: 'win32', versione: inUso, cartella: cartellaTemporanea('filo-r1-'), avvisoVero: false,
    ancora: async () => ({ letta: true, impronte: null, altre: true }),
  });
  await U.avviaAggiornatore(new Aggiornatore(inUso), { automatici: true, chiesta: null });
  return U.aggiornaDaChat({ riavvio: true });
}

test('r1 chi ha già l\'ultima versione, senza impronte registrate, si sente dire che Filo è aggiornato', async () => {
  // Il confronto: chi ha una versione più vecchia deve sentirsi dire che la nuova non è ancora pronta.
  expect((await aggiornati('0.2.233')).frase).toMatch(/non è ancora pronta/);
  const r = await aggiornati(VERSIONE);
  expect(r.frase).toBe(`Filo è aggiornato: la ${VERSIONE} è l'ultima versione.`);
});
