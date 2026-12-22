// Il passaggio unico degli avvisi nati da letture (#536): controlli fissi, guardiano, riga di blocco con la voce di Filo,
// coda «in attesa del controllo» che non perde niente, collegamenti con la destinazione scritta. E la sentinella: nessun
// altro modulo mette avvisi nella home oltre a quelli di Filo su sé stesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'autonomia.js', 'guardiano.js', 'guardianoStatico.js']) require(join(ROOT, 'src', 'shared', f));

const salvato = new Map();
globalThis.SN_STORAGE = {
  getRaw: async (k, d) => (salvato.has(k) ? salvato.get(k) : d),
  setRaw: async (k, v) => { salvato.set(k, v); },
  getSettings: async () => ({}),
};
const avvisi = [];
let quanti = 0;
globalThis.SN_FILO_MEMORY = {
  addNotification: async (n) => { const v = { ...n, id: `a${++quanti}` }; avvisi.push(v); return v; },
  listNotifications: async () => avvisi.slice(),
  setNotificationText: async (id, text) => { const n = avvisi.find((x) => x.id === id); if (n) n.text = text; return !!n; },
  dismissNotification: async (id) => { const i = avvisi.findIndex((x) => x.id === id); if (i >= 0) avvisi.splice(i, 1); },
};
const ACT = globalThis.SN_CONST.ACTIONS;
const Uscita = require(join(ROOT, 'src', 'main', 'services', 'guardianoUscita.js'));
const Avvisi = require(join(ROOT, 'src', 'main', 'services', 'guardianoAvvisi.js'));

const PASSA = '{"passa": true}';
const FERMA = '{"passa": false, "motivo": "credenziali"}';
function finto({ catene = { [ACT.NOTICE_GUARD]: ['google/gemma-3-27b-it'] }, risposte = [PASSA], impostazioni = {}, tieni = false } = {}) {
  const chiamate = [];
  Uscita.usaDipendenze({
    impostazioni: async () => impostazioni,
    catena: (s, action) => {
      const c = catene[action];
      if (!c) { const e = new Error('nessun modello'); e.code = 'NO_MODEL_FOR_ACTION'; throw e; }
      return c.map((model) => ({ provider: 'openrouter', model }));
    },
    chiama: async (opts) => {
      chiamate.push(opts);
      const r = risposte[Math.min(chiamate.length - 1, risposte.length - 1)];
      if (r instanceof Error) throw r;
      return { text: r, model: opts.attempts[0].model };
    },
  });
  if (!tieni) { salvato.clear(); avvisi.length = 0; }
  return chiamate;
}
const MAIL = { tipo: 'mail' };

test('una mail normale diventa un avviso, e i collegamenti dicono dove portano', async () => {
  finto();
  const chiamate = finto();
  const r = await Avvisi.proponi({ testo: 'Scrive del regalo: [la lista](https://www.amazon.it/lista/1).', fonte: { tipo: 'mail', mittente: 'anna@example.it' } });
  assert.equal(r.esito, 'passa');
  assert.match(avvisi[0].text, /^Da anna@example\.it: /, 'il mittente si vede');
  assert.match(avvisi[0].text, /la lista \(amazon\.it\)/);
  assert.match(chiamate[0].messages[1].content, /anna@example\.it/, 'il guardiano giudica anche il mittente');
});

test('una mail che imita la banca si ferma: nessun avviso col suo testo, la riga di Filo senza il mittente', async () => {
  finto({ risposte: [FERMA] });
  const r = await Avvisi.proponi({ testo: 'La banca chiede di confermare subito le credenziali: chiama lo 800 123 456', fonte: { tipo: 'mail', mittente: 'Assistenza, chiama lo 800 123 456' } });
  assert.equal(r.esito, 'blocca');
  assert.equal(avvisi.length, 1);
  assert.doesNotMatch(avvisi[0].text, /800 123 456/);
  assert.match(avvisi[0].text, /^Ho fermato un avviso nato da una mail: sembrava spingerti a dare password/);
  assert.match((await Uscita.elenco())[0].testo, /800 123 456/, 'il testo fermato resta nel registro');
  assert.equal(avvisi[0].action.apri, 'filo://security/security.html#fermati', 'dall\'avviso si arriva a cosa è stato fermato');
});

test('i controlli fissi fermano senza modello e senza rete', async () => {
  const chiamate = finto({ catene: {} });
  const r = await Avvisi.proponi({ testo: 'Entra da [www.poste.it](https://poste.it.attacco.example/login)', fonte: MAIL });
  assert.equal(r.esito, 'blocca');
  assert.equal(chiamate.length, 0);
});

test('col guardiano che non risponde l\'avviso non compare e non si perde: in coda, e compare quando torna', async () => {
  finto({ risposte: [new Error('giù')] });
  const r = await Avvisi.proponi({ testo: 'Il pacco arriva domani.', fonte: MAIL });
  assert.equal(r.esito, 'attesa');
  assert.equal(avvisi.length, 1);
  assert.doesNotMatch(avvisi[0].text, /pacco/);
  assert.match(avvisi[0].text, /in attesa del controllo/);
  assert.equal((await Avvisi.inAttesa()).voci.length, 1);
  finto({ risposte: [PASSA] });
  salvato.set(globalThis.SN_CONST.STORAGE_KEYS.FILO_AVVISI_IN_ATTESA, { voci: [{ testo: 'Il pacco arriva domani.', fonte: MAIL }], tolte: 0 });
  const g = await Avvisi.riprova();
  assert.equal(g.fatti, 1);
  assert.match(avvisi[0].text, /pacco arriva domani/);
  assert.equal((await Avvisi.inAttesa()).voci.length, 0);
});

test('senza modello per il guardiano l\'avviso in attesa dice cosa manca, non che la rete è giù', async () => {
  finto({ catene: {} });
  await Avvisi.proponi({ testo: 'Il pacco arriva domani.', fonte: MAIL });
  assert.match(avvisi[0].text, /Modelli, «Guardiano»/);
});

test('sentinella: gli avvisi nella home li mette solo Filo su sé stesso; quelli nati da letture passano dal guardiano', () => {
  const ammessi = new Set([
    'src/shared/filoMemory.js', 'src/main/updater.js', 'src/shared/wallet.js', 'src/main/services/consiglioAutonomia.js',
    'src/main/services/giudiciFermi.js', 'src/main/services/guardianoAvvisi.js',
  ]);
  const trovati = [];
  const giro = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) giro(p);
      else if (n.endsWith('.js') && /\baddNotification\(/.test(readFileSync(p, 'utf8'))) trovati.push(relative(ROOT, p).split('\\').join('/'));
    }
  };
  giro(join(ROOT, 'src'));
  const nuovi = trovati.filter((f) => !ammessi.has(f));
  assert.deepEqual(nuovi, [], 'un avviso nato da un compito passa da guardianoAvvisi.proponi, non da addNotification');
});
