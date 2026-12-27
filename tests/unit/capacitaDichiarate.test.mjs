// #1713 — quello che la chat legge di Filo dice il vero al primo giro: il link del codice (#1658), la shell che esegue
// i comandi (#719.1), «da un altro paese» solo col fornitore (#771.2), i livelli dell'avviso siti come li decide il
// motore (#815.1). Electron è finto: conta il testo che arriva al modello.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { sorgenteDeiPrompt } from '../helpers/sorgentePrompt.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const finto = { get: (t, k) => (k in t ? t[k] : new Proxy(function () {}, finto)), apply: () => new Proxy(function () {}, finto), construct: () => new Proxy({}, finto) };
const electron = new Proxy({ app: { getPath: () => tmpdir(), on() {}, isPackaged: false, getVersion: () => '0.0.0' } }, finto);
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electron;
  return origLoad.call(this, request, parent, isMain);
};
for (const f of ['messages.js', 'constants.js', 'capabilities.js', 'cmdClassify.js']) require(join(ROOT, 'src', 'shared', f));
const C = globalThis.SN_CONST;
const CAP = globalThis.SN_CAPABILITIES;
const leggi = (p) => readFileSync(join(ROOT, p), 'utf8');

test('#1658 — il contesto della chat porta il link del codice, dalla costante unica', () => {
  assert.equal(C.CODICE_DI_FILO, 'https://github.com/sathyaram1/Filo');
  require(join(ROOT, 'src', 'shared', 'filoTrattoVivo.js'));
  // Come lo compone turnoChat: la sezione delle capacità, sempre presente, porta il link.
  const sezioni = globalThis.SN_TRATTO_VIVO.sezioniUtente({ sistema: 'win32', capacita: CAP.renderIndexForPrompt({}) });
  const capacita = sezioni.find((s) => s.chiave === 'CAPACITA').testo;
  assert.match(capacita, /codice di Filo[^.]*github\.com\/sathyaram1\/Filo[^.]*chi lo chiede[^.]*leggendolo/);
  // Scritto una volta: i prompt lo ricevono, non lo ripetono.
  assert.doesNotMatch(sorgenteDeiPrompt(), /sathyaram1/);
  assert.equal((leggi('src/shared/constants.js').match(/github\.com\/sathyaram1\/Filo/g) || []).length, 1);
});

// Come lo compone contestoDellaChat (terminaleDelPrompt): la shell risolta dalla preferenza del terminale e le sue regole.
function computer(piattaforma, preferita) {
  const vera = process.platform;
  Object.defineProperty(process, 'platform', { value: piattaforma });
  try {
    const { resolveShell } = require(join(ROOT, 'src', 'main', 'services', 'terminal.js'));
    const shell = resolveShell(preferita);
    return C.PROMPTS.filoChatComputer(piattaforma, { shell, regole: globalThis.SN_CMD_CLASSIFY.regoleInBreve(shell) });
  } finally {
    Object.defineProperty(process, 'platform', { value: vera });
  }
}

test('#719.1 — con cmd il modello sa che è cmd e non legge esempi di PowerShell', () => {
  const cmd = computer('win32', 'cmd');
  assert.match(cmd, /li esegue cmd, il Prompt dei comandi/);
  for (const ps of ['Get-ChildItem', '$env:', 'Select-String', 'Get-Content']) assert.ok(!cmd.includes(ps), `con cmd niente «${ps}»`);
  assert.match(cmd, /\bdir\b.*\btype\b.*\bfindstr\b/);
  const ps = computer('win32', 'powershell');
  assert.match(ps, /li esegue PowerShell/);
  assert.match(ps, /Get-ChildItem/);
  assert.doesNotMatch(ps, /\(dir, type/);
});

test('#719.1 — su Linux e su Mac nomina la shell vera, con esempi nella sua sintassi', () => {
  for (const [piattaforma, preferita, nome] of [['linux', 'bash', 'bash'], ['linux', '', 'sh'], ['darwin', 'powershell', 'sh']]) {
    const t = computer(piattaforma, preferita);
    assert.match(t, new RegExp(`li esegue ${nome}:`), `${piattaforma}/${preferita || 'nessuna'}`);
    assert.match(t, /\bls\b.*\bcat\b.*\bgrep\b/);
    assert.ok(!t.includes('Get-ChildItem') && !t.includes('findstr'), `${piattaforma}: niente esempi di Windows`);
  }
});

async function cancelliCon(settings) {
  const { cancelliDelModello } = require(join(ROOT, 'src', 'main', 'services', 'broadcast.js'));
  const prima = process.env.FILO_PROXY_DATACENTER;
  delete process.env.FILO_PROXY_DATACENTER;
  globalThis.SN_STORAGE = { getSettings: async () => settings };
  try { return await cancelliDelModello(); } finally { if (prima !== undefined) process.env.FILO_PROXY_DATACENTER = prima; }
}

test('#771.2 — senza fornitore l\'indice e il dettaglio dicono che da un altro paese oggi non si apre', async () => {
  const aperti = await cancelliCon({});
  assert.equal(aperti.paese, false);
  const indice = CAP.renderIndexForPrompt(aperti);
  const riga = indice.split('\n').find((r) => r.includes('[open-from-country]'));
  assert.match(riga, /altro paese: oggi non c’è/);
  const tutto = JSON.stringify(CAP.all(aperti));
  assert.doesNotMatch(tutto, /«Apri da un altro paese»|regole del paese|schede aperte da un altro paese/);
  const d = CAP.renderDetailForPrompt(['open-from-country'], aperti);
  assert.match(d, /non si può/);
  assert.match(d, /Non è una soluzione da proporre per un sito bloccato in Italia/);
  assert.doesNotMatch(d, /scheda\(paese\)/, 'non indica uno strumento che risponde di no');
  assert.doesNotMatch(CAP.renderDetailForPrompt(['reopen-closed-tab'], aperti), /paese/);
});

test('#771.2 — col fornitore la voce torna disponibile, con come si usa e lo strumento', async () => {
  const aperti = await cancelliCon({ proxy: { datacenter: 'socks5://u-{country}:p@gate.example:7000' } });
  assert.equal(aperti.paese, true);
  const riga = CAP.renderIndexForPrompt(aperti).split('\n').find((r) => r.includes('[open-from-country]'));
  assert.equal(riga.trim(), '- Apri un sito da un altro paese [open-from-country]');
  const d = CAP.renderDetailForPrompt(['open-from-country'], aperti);
  assert.match(d, /«Apri da un altro paese»/);
  assert.match(d, /Dalla chat: scheda\(paese\)/);
  assert.match(CAP.renderDetailForPrompt(['reopen-closed-tab'], aperti), /il paese da cui passava/);
});

test('#771.2 — la chat e il dettaglio leggono il cancello con le impostazioni di adesso', () => {
  assert.match(leggi('src/main/services/turnoRichiesta.js'), /renderIndexForPrompt\(await cancelliDelModello\(\)\)/);
  assert.match(leggi('src/main/services/azioni/impostazioni.js'), /renderDetailForPrompt\(ids, await cancelliDelModello\(\)\)/);
  assert.match(leggi('src/main/tabs/proxy.js'), /ProxyTab\.isConfigured\(await this\._readSettings\(\)\)/, 'la scheda decide con la stessa regola');
});

test('#815.1 — marchio in un altro nome e dominio giovane: il testo dà lo stesso livello del motore', () => {
  const E = require(join(ROOT, 'src', 'main', 'services', 'safebrowse', 'engine.js'));
  const giovane = E.evaluate('https://amazon-secure.net/', {}, { ageDays: 5 });
  assert.equal(giovane.level, 'pericoloso');
  assert.ok(giovane.reasons.includes('broad_impersonation') && giovane.reasons.includes('young_domain'));
  assert.equal(E.evaluate('https://amazon-secure.net/', {}, { ageDays: 400 }).level, 'sospetto');
  assert.equal(E.evaluate('https://amazon-secure.net/', {}, { ageDays: E.YOUNG_DOMAIN_DAYS - 1 }).level, 'pericoloso');
  assert.equal(E.YOUNG_DOMAIN_DAYS, 30, 'il testo dice «meno di un mese»');

  const desc = CAP.get('dangerous-sites').desc;
  const pericoloso = /È «pericoloso»([^]*?)quell'avviso si supera/.exec(desc)[1];
  const sospetto = /È «sospetto»([^]*?)quell'avviso si chiude/.exec(desc)[1];
  assert.match(pericoloso, /due indizi insieme: il marchio dentro un nome diverso[^;]*nato da meno di un mese/);
  assert.match(pericoloso, /amazon-secure\.net registrato da pochi giorni è «pericoloso»/);
  assert.match(sospetto, /un indizio solo: il marchio dentro un nome diverso/);
  // Il file travestito su un dominio giovane, come dice il testo.
  assert.equal(E.evaluate('https://esempio-file.net/fattura.pdf.exe', {}, { ageDays: 5 }).level, 'pericoloso');
  assert.match(pericoloso, /un file che finge di essere un documento/);
});
