// Il confine delle password salvate (#1762): chi le può leggere è un elenco chiuso, e nessuna strada verso un modello c'è dentro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RADICE = fileURLToPath(new URL('../../', import.meta.url));
const O = require('../../src/main/services/handlers/origine.js');
const Foto = require('../../src/main/services/fotoDellaPagina.js');
const { AnteprimeSchede } = require('../../src/main/tabs/anteprime.js');
const { MSG } = (require('../../src/shared/messages.js'), globalThis.SN_MSG);
const PAGINA = 'filo://password/password.html#voce=1';

function sorgenti(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) sorgenti(p, out); else if (/\.(m?js)$/.test(n)) out.push(p);
  }
  return out;
}

test('la cassaforte la aprono solo le righe della proposta, il salvataggio, i suoi handler e l’oscuramento', () => {
  const chi = sorgenti(join(RADICE, 'src'))
    .filter((f) => /['"][^'"]*\/cassaforte(\.js)?['"]|cassaforte\.bin/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(RADICE, f).split(sep).join('/')).sort();
  assert.deepEqual(chi, [
    'src/main/propostaEmail.js',
    'src/main/proposteCredenziali.js',
    'src/main/proposteSalvataggio.js',
    'src/main/services/cassaforte.js',
    'src/main/services/handlers/credenziali.js',
    'src/main/services/segretiCustoditi.js',
  ].filter((f) => f !== 'src/main/propostaEmail.js' || chi.includes(f)));
});

test('dalla pagina delle password si chiede solo quello che le serve: niente modelli, voce, foto, memoria', () => {
  assert.deepEqual(Object.values(MSG).filter((t) => !O.vietatoAllaPassword(PAGINA, t)).sort(), [MSG.PASSWORD_PAGINA, MSG.SHORTCUT_RECEIPT].sort());
  for (const t of [MSG.AI_REQUEST, '', undefined]) assert.equal(O.vietatoAllaPassword('filo://password', t), true, String(t));
  for (const u of ['filo://passwordx/', 'filo://preferences/preferences.html', 'https://password/', '']) assert.equal(O.vietatoAllaPassword(u, MSG.AI_REQUEST), false, u);
});

test('gli strumenti di Filo in chat non hanno niente che nomini password, indirizzi o carte salvate', () => {
  const chat = sorgenti(join(RADICE, 'src/main/services')).filter((f) => /[\\/](azioni|agente?)[\\/]|chat|motorePagina|pageRead/i.test(relative(RADICE, f)));
  assert.ok(chat.length > 5);
  for (const f of chat) assert.doesNotMatch(readFileSync(f, 'utf8'), /PASSWORD_PAGINA|CREDENZIALI_|proposteCredenziali|handlers\/credenziali/, f);
});

test('la pagina delle password non si fotografa, nemmeno arrivandoci durante lo scatto', async () => {
  let url = PAGINA;
  const wc = { getURL: () => url, isDestroyed: () => false };
  const una = async (scatta) => (await Foto.copertureIntorno([wc], scatta)).pagine[0].no;
  assert.equal(await una(async () => ({})), 'password');
  assert.equal(await una(async () => { url = 'https://esempio.it/'; return {}; }), 'password', 'ce ne si va durante lo scatto');
  assert.equal(await una(async () => { url = PAGINA; return {}; }), 'password', 'ci si arriva durante lo scatto');
  url = 'https://esempio.it/';
  assert.notEqual(await una(async () => ({})), 'password');
  assert.ok(Foto.PERCHE.password);
});

test('la carta al passaggio sulla scheda non tiene la foto della pagina delle password, né quella di dov’era prima', () => {
  const tab = { id: 1, view: { webContents: { isDestroyed: () => false, getURL: () => 'https://esempio.it/' } } };
  const a = new AnteprimeSchede({ tabs: [tab], win: { isDestroyed: () => false } });
  a.spento || a._salva(tab, { src: 'x' });
  tab.view.webContents.getURL = () => PAGINA;
  assert.equal(a._salva(tab, { src: 'segreto' }), false);
  assert.equal(a.get(1), null);
});

test('nel punto unico dei messaggi la pagina delle password passa dal suo elenco', () => {
  const s = readFileSync(join(RADICE, 'src/main/services/handlers.js'), 'utf8');
  assert.match(s, /vietatoAllaPassword\(origin, msg && msg\.type\)\) return \{ ok: false/);
});
