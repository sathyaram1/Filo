// #2120, giro 2: l'aggiornatore vero di electron-updater con github.com e Firestore finti. Aiuto, non una prova.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SRC = join(process.cwd(), 'src', 'main');
export const U = require(join(SRC, 'updater.js'));
export const A = require(join(SRC, 'ancoraRilascio.js'));
const { BaseUpdater } = require('electron-updater/out/BaseUpdater.js');
const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider');

const contenuto = (v) => `MZ installatore ${v}`;
const sha = (v) => createHash('sha512').update(contenuto(v)).digest('base64');
export const calma = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };

export let carte = [];
function memoriaFinta() {
  carte = [];
  let id = 0;
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async ({ includeDismissed = false } = {}) => carte.filter((n) => includeDismissed || !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: `n${++id}`, dismissed: false }; carte.unshift(e); return e; },
    setNotificationText: async (nid, t) => { const n = carte.find((x) => x.id === nid); if (!n || n.text === t) return false; n.text = t; return true; },
    dismissNotification: async (nid, { acted = false } = {}) => {
      const n = carte.find((x) => x.id === nid);
      if (n) Object.assign(n, { dismissed: true, acted });
      return carte;
    },
  };
}
export const vive = () => carte.filter((n) => !n.dismissed).map((n) => `${n.action.tipo} ${n.action.versione}`);

// Come rispondono i posti da cui si può sapere quali versioni sono uscite: l'elenco delle àncore, e GitHub.
export function pubblicateFinte(mondo) {
  return async (url) => {
    const u = decodeURIComponent(String(url));
    const ok = (json) => ({ status: 200, ok: true, json: async () => json, text: async () => (typeof json === 'string' ? json : JSON.stringify(json)) });
    if (/ancoreRilascio/.test(u)) return ok(mondo.ancorate.length ? { documents: mondo.ancorate.map((v) => ({ name: `x/ancoreRilascio/v${v}` })) } : {});
    if (/api\.github\.com.*\/releases/.test(u)) return ok(mondo.suGitHub.map((v) => ({ tag_name: `v${v}`, draft: false, prerelease: false })));
    if (/releases\.atom/.test(u)) return ok(atom(mondo));
    return { status: 404, ok: false, json: async () => ({}), text: async () => '' };
  };
}

const atom = (mondo) => '<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">'
  + mondo.suGitHub.map((v) => `<entry><link rel="alternate" type="text/html" href="https://github.com/sathyaram1/Filo/releases/tag/v${v}"/><title>v${v}</title><content type="html">note</content></entry>`).join('')
  + '</feed>';

class Aggiornatore extends BaseUpdater {
  constructor({ mondo, piattaforma }) {
    const allaChiusura = [];
    super(null, { version: mondo.inUso, isPackaged: true, whenReady: async () => {}, onQuit: (f) => allaChiusura.push(f), quit() {} });
    this._logger = { info() {}, warn() {}, error() {}, debug() {} };
    Object.assign(this, { allaChiusura, scaricate: [], installate: [], mondo });
    const executor = {
      async request(o) {
        const p = String(o.path);
        if (p.endsWith('/releases/latest')) return JSON.stringify({ tag_name: `v${mondo.ultima}` });
        if (p.endsWith('/releases.atom')) return atom(mondo);
        const m = /\/releases\/download\/v([\d.]+)\/latest[^/]*\.yml$/.exec(p);
        if (m && mondo.suGitHub.includes(m[1])) {
          return `version: ${m[1]}\nfiles:\n  - url: Filo-Setup.exe\n    sha512: ${sha(m[1])}\n    size: 20\npath: Filo-Setup.exe\nsha512: ${sha(m[1])}\nreleaseDate: '2026-12-21T11:00:00.000Z'\n`;
        }
        throw Object.assign(new Error(`HttpError: 404 ${p}`), { statusCode: 404 });
      },
    };
    this.github = new GitHubProvider({ provider: 'github', owner: 'sathyaram1', repo: 'Filo' }, this, { executor, isUseMultipleRangeRequest: false, platform: piattaforma });
  }

  async getUpdateInfoAndProvider() { return { info: await this.github.getLatestVersion(), provider: this.github }; }

  async doDownloadUpdate({ updateInfoAndProvider }) {
    const v = updateInfoAndProvider.info.version;
    this.scaricate.push(v);
    const cache = cartellaTemporanea('filo-ritirate-cache-');
    const file = join(cache, 'Filo-Setup.exe');
    writeFileSync(file, contenuto(v));
    writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: sha(v), isAdminRightsRequired: false }));
    if (this.mondo.firmaRifiutata) { const e = new Error('firma rifiutata'); this.emit('error', e); throw e; }
    this.dispatchUpdateDownloaded({ ...updateInfoAndProvider.info, downloadedFile: file });
    this.addQuitHandler();
    return [file];
  }

  install() { this.installate.push(this.scaricate.at(-1)); return true; }
  async giro() { await this.checkForUpdates().catch(() => {}); await calma(); }
}

export async function avvia({ piattaforma = 'win32', automatici = true, modo, ...m } = {}) {
  const mondo = { inUso: '0.3.10', ultima: '0.3.12', suGitHub: ['0.3.12', '0.3.11', '0.3.10', '0.3.9'], ancorate: ['0.3.12', '0.3.11', '0.3.10', '0.3.9'], ritirate: [], ...m };
  const dati = cartellaTemporanea('filo-ritirate-dati-');
  const { registro } = U.perProva({
    piattaforma, versione: mondo.inUso, cartella: dati, appImage: join(dati, 'Filo.AppImage'), avvisoVero: false,
    ancora: async (tag) => ({ letta: true, altre: mondo.ancorate.length > 0, impronte: mondo.ancorate.includes(tag.slice(1)) ? { 'Filo-Setup.exe': sha(tag.slice(1)) } : null }),
    ritirate: async () => mondo.ritirate,
    pubblicate: () => A.leggiPubblicate(pubblicateFinte(mondo)),
  });
  memoriaFinta();
  const u = new Aggiornatore({ mondo, piattaforma });
  await U.avviaAggiornatore(u, { automatici, modo });
  await calma();
  const file = join(dati, 'aggiornamento-pronto.json');
  return { u, mondo, registro, ricordo: () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) };
}
