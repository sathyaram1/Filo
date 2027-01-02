// Le parti della home (#635): dashboard.js è stato diviso in quattro moduli
// accanto a sé — attività, accoglienza, comandi, terminale.
//
// Tre cose possono rompersi in SILENZIO quando una pagina è fatta di più file,
// e sono tutte e tre qui:
//
//  1. un file nuovo nella cartella che nessuno mette fra gli <script> della
//     pagina: non viene caricato, il suo globale non esiste e la home muore
//     alla prima riga che lo nomina — ma solo a runtime, in una pagina sola;
//  2. un modulo che tocca il DOM mentre si carica: gli <script> stanno in
//     fondo al body, quindi oggi funzionerebbe, e smetterebbe di funzionare il
//     giorno in cui uno li sposta o li rende async. Il patto è che al
//     caricamento un modulo REGISTRI e basta, e che il DOM lo tocchi dentro
//     init();
//  3. una parte che dashboard.js non inizializza: le sue dipendenze restano
//     nulle e salta fuori solo quando l'utente ci passa sopra.
//
// Girano in millisecondi e non aprono Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { fileDelleAttivita, sorgenteDelleAttivita } from '../helpers/sorgenteAttivita.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'src', 'pages', 'dashboard');

// Girano in un Worker, e li chiama dashboard-file-anteprima.js: nella pagina non si caricano.
const LAVORATORI = ['dashboard-file-foglio.js', 'dashboard-file-pdf.js'];
const parti = readdirSync(DIR).filter((f) => /^dashboard-.+\.js$/.test(f) && !LAVORATORI.includes(f)).sort();
const html = readFileSync(join(DIR, 'dashboard.html'), 'utf8');
const dashJs = readFileSync(join(DIR, 'dashboard.js'), 'utf8');
// Le attività (#3521): i pezzi si servono l'uno dell'altro nell'ordine degli <script>, e li inizializza
// dashboard-attivita.js al posto di dashboard.js.
const ATTIVITA = fileDelleAttivita();
const PEZZI = ATTIVITA.slice(0, -1);
// I pezzi dell'app File (#4486): li inizializza dashboard-file.js, che la pagina carica dopo di loro.
const DI_FILE = parti.filter((f) => f.startsWith('dashboard-file-'));

// Carica una parte in un contesto SENZA document e SENZA window: se tocca il DOM mentre si carica, qui esplode. È tutto
// il punto del controllo. Ritorna i globali SN_DASH_* che aggiunge lei e il contesto.
function carica(f) {
  const sandbox = {
    SN_MSG: { MSG: new Proxy({}, { get: (_, k) => String(k) }) },
    SN_CONST: { STORAGE_KEYS: new Proxy({}, { get: (_, k) => String(k) }) },
    SN_ONBOARDING: { RESUME_NOTE: '' },
    SN_RIGHE_ATTIVITA: {},
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  const esegui = (n) => vm.runInContext(readFileSync(join(DIR, n), 'utf8'), sandbox, { filename: n });
  for (const prima of ATTIVITA.includes(f) ? ATTIVITA.slice(0, ATTIVITA.indexOf(f)) : []) esegui(prima);
  const cera = new Set(Object.keys(sandbox));
  esegui(f);
  return { sandbox, nuovi: Object.keys(sandbox).filter((k) => k.startsWith('SN_DASH_') && !cera.has(k)) };
}

test('i pezzi delle attività stanno in ogni pagina che le usa, nell\'ordine in cui si servono', () => {
  assert.deepEqual([...PEZZI].sort(), parti.filter((f) => f.startsWith('dashboard-attivita-')), 'un pezzo nella cartella è dichiarato in PEZZI');
  for (const p of ['dashboard/dashboard.html', 'decks/decks.html']) {
    const pagina = readFileSync(join(DIR, '..', p), 'utf8');
    const caricati = [...pagina.matchAll(/<script src="(?:filo:\/\/newtab\/)?(dashboard-attivita[\w-]*\.js)"/g)].map((m) => m[1]);
    assert.deepEqual(caricati, ATTIVITA, p);
  }
});

test('ogni parte della home è fra gli <script> della pagina, prima di dashboard.js', () => {
  assert.ok(parti.length >= 4, `mi aspetto almeno 4 parti, trovate ${parti.length}`);
  const posizioneDash = html.indexOf('src="dashboard.js"');
  assert.ok(posizioneDash > 0, 'dashboard.html non carica più dashboard.js');
  for (const f of parti) {
    const at = html.indexOf(`src="${f}"`);
    assert.ok(at > 0,
      `${f} sta nella cartella della home ma dashboard.html non lo carica: `
      + 'un modulo che nessuno include non esiste, e la home muore alla prima riga che lo nomina');
    assert.ok(at < posizioneDash,
      `${f} è caricato DOPO dashboard.js: quando dashboard.js lo inizializza, il suo globale non c'è ancora`);
  }
});

test('una parte si carica senza toccare il DOM e registra il suo SN_DASH_*', () => {
  for (const f of parti) {
    let r = null;
    assert.doesNotThrow(
      () => { r = carica(f); },
      `${f} non si carica in un contesto senza DOM: al caricamento un modulo registra e basta, `
      + 'il DOM lo tocca dentro init()',
    );
    const { sandbox, nuovi } = r;
    assert.equal(nuovi.length, 1, `${f} deve registrare esattamente un globale SN_DASH_*, ne ha ${nuovi.length}`);
    const mod = sandbox[nuovi[0]];
    // Un pezzo che non riceve niente dalla home non ha init.
    if ([...PEZZI, ...DI_FILE].includes(f) && !mod.init) {
      assert.doesNotMatch(readFileSync(join(DIR, f), 'utf8'), /\bdeps\b|\bsend\b/, `${f} usa una dipendenza della home senza riceverla`);
      continue;
    }
    assert.equal(typeof mod.init, 'function',
      `${nuovi[0]} non espone init(deps): è così che riceve le sue dipendenze dalla home`);
  }
});

test('dashboard.js inizializza tutte le parti che carica', () => {
  // La griglia delle app è un pezzo delle carte, che le passano i loro attrezzi.
  assert.match(readFileSync(join(DIR, 'dashboard-carte.js'), 'utf8'), /\bGriglia\(\)\.init\(/);
  const diFile = [...DI_FILE, 'dashboard-file.js'].map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n');
  for (const f of DI_FILE) {
    const { sandbox, nuovi: [nome] } = carica(f);
    const alias = diFile.match(new RegExp(`const (\\w+) = \\(\\) => global\\.${nome};`))?.[1];
    if (sandbox[nome].init) assert.ok(alias && new RegExp(`\\b${alias}\\(\\)\\.init\\(`).test(diFile), `nessuno inizializza ${nome}`);
  }
  for (const f of parti.filter((x) => !PEZZI.includes(x) && !DI_FILE.includes(x) && x !== 'dashboard-griglia.js')) {
    const nome = carica(f).nuovi[0];
    // dashboard.js prende il modulo (`self.SN_DASH_X`) e lo inizializza: senza
    // la init, le dipendenze restano nulle e salta fuori solo all'uso.
    assert.ok(dashJs.includes(`self.${nome}`),
      `dashboard.js non nomina ${nome}: la parte è caricata dalla pagina ma non la usa nessuno`);
    const alias = dashJs.match(new RegExp(`const (\\w+) = self\\.${nome};`))?.[1];
    assert.ok(alias, `dashboard.js non lega ${nome} a un nome locale`);
    assert.ok(new RegExp(`\\b${alias}\\.init\\(`).test(dashJs),
      `dashboard.js non chiama ${alias}.init(): le dipendenze di ${nome} resterebbero nulle`);
  }
});

test('dashboard-attivita.js passa a ogni pezzo le dipendenze che riceve dalla home', () => {
  const { sandbox } = carica('dashboard-attivita.js');
  const ricevute = new Map();
  for (const n of Object.keys(sandbox).filter((k) => k.startsWith('SN_DASH_ATT_') && sandbox[k].init)) {
    sandbox[n].init = (deps) => ricevute.set(n, deps);
  }
  const deps = { send: () => {}, archiviaAzione: () => {}, pagina: () => 'p', chatAttuale: () => 'c' };
  sandbox.SN_DASH_ATTIVITA.init(deps);
  assert.ok(ricevute.size >= 7, `pezzi inizializzati: ${[...ricevute.keys()].join(', ')}`);
  for (const [n, r] of ricevute) {
    for (const k of ['send', 'pagina', 'chatAttuale']) assert.equal(r[k], deps[k], `${n}: ${k}`);
    for (const k of ['archiviaAzione', 'proseguiQuandoLibero']) assert.equal(typeof r[k], 'function', `${n}: ${k}`);
  }
});

test('il blocco di attività si crea con un contenitore esplicito', () => {
  // Il contratto con la home (#635): chi disegna un blocco dice DOVE va,
  // invece di scoprire a posteriori che finisce sempre nelle bolle.
  const att = sorgenteDelleAttivita();
  // Il secondo argomento sono solo le opzioni di chi usa il blocco fuori dalla home (i verbi dei Mazzi, #1372).
  assert.match(att, /function createActivity\(container(?:, \{ verbi = null \} = \{\})?\)/,
    'createActivity deve ricevere il contenitore, non pescarlo da una variabile di pagina');
  assert.match(att, /create: createActivity/, 'SN_DASH_ATTIVITA.create è il nome del contratto');
  assert.ok(!/\bbubblesEl\b/.test(att),
    'dashboard-attivita.js non deve conoscere le bolle della home: il contenitore glielo passa chi chiama');
  for (const chiamata of dashJs.match(/\.create\([^)]*\)/g) || []) {
    assert.notEqual(chiamata, '.create()', 'Att.create() senza contenitore: il blocco non saprebbe dove appendersi');
  }
});

test('l\'aggancio dei test della home non cambia forma', () => {
  // Gli spec della chat (filo-action-levels, filo-open-background-tab,
  // dashboard-command, audit-notes-visibility…) disegnano azioni da qui senza
  // pilotare l'LLM: è la superficie che la divisione doveva lasciare identica.
  // `ricompenseAvvio` la aspetta feedback-resolved-reward al posto di un tempo fisso (#1212).
  // `scriveUtente` filo-action-levels, le parole che la conferma di un costo 4 rimanda (#1312).
  const hook = dashJs.match(/window\.__filoDashActions = \{([\s\S]*?)\};/)?.[1];
  assert.ok(hook, 'non trovo window.__filoDashActions in dashboard.js');
  const chiavi = [...hook.matchAll(/^\s*(\w+)[,:]/gm)].map((m) => m[1]).sort();
  assert.deepEqual(chiavi, ['applyCommandCwd', 'getCwd', 'refreshAccountControl', 'renderActions', 'ricompenseAvvio', 'scriveUtente'],
    'la superficie dell\'aggancio è cambiata: gli spec che la usano si romperebbero tutti insieme');
});

// ───────────────────────────────────────────────────────────────────────────
// Chi spiega la home non deve mandare nel file sbagliato.
//
// Le schede di PATTERNS.md e i commenti in testa ai moduli dicono DOVE sta una
// cosa, e si aprono proprio quando qualcuno sta per toccarla: è il momento in
// cui un'indicazione vecchia costa di più. Al taglio del #635 quattro di quelle
// indicazioni continuavano a mandare in `dashboard.js` roba che era appena
// finita in una delle parti, e nessuno se ne sarebbe accorto: un cartello
// sbagliato non rompe niente, fa solo perdere tempo a chi legge.
//
// Qui il controllo è meccanico: se un documento nomina `dashboard.js` e nella
// stessa riga cita una funzione o un comando con lo slash che oggi vive in una
// parte, il documento va aggiornato — e il messaggio dice in quale parte.

// Nome → parte che lo definisce, per le funzioni di primo livello e per i
// comandi con lo slash.
function cosaVivaNelleParti() {
  const mappa = new Map();
  for (const f of parti) {
    const src = readFileSync(join(DIR, f), 'utf8');
    for (const m of src.matchAll(/^ {2}(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) {
      if (!mappa.has(m[1])) mappa.set(m[1], f);
    }
    for (const m of src.matchAll(/^\s*'(\/[a-z][\w -]*)':/gm)) {
      if (!mappa.has(m[1])) mappa.set(m[1], f);
    }
  }
  // Le fette di dashboard.js (#3040): le loro funzioni stanno a colonna zero.
  for (const f of readdirSync(DIR).filter((x) => /^dashboard\.[a-z-]+\.js$/.test(x))) {
    for (const m of readFileSync(join(DIR, f), 'utf8').matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) {
      if (!mappa.has(m[1])) mappa.set(m[1], f);
    }
  }
  return mappa;
}

// I documenti e i commenti che possono parlare della home. I test non li
// guardiamo: lì un nome vecchio si vede subito, perché il test diventa rosso.
function documentiDaControllare() {
  const fuori = [];
  const salta = new Set(['node_modules', '.git', 'tests', 'dist', 'release', 'assets']);
  const cammina = (dir) => {
    for (const voce of readdirSync(dir)) {
      if (salta.has(voce) || voce.startsWith('.')) continue;
      const p = join(dir, voce);
      let st;
      try { st = statSync(p); } catch (_) { continue; }
      if (st.isDirectory()) { cammina(p); continue; }
      if (/\.(md|js|mjs)$/.test(voce)) fuori.push(p);
    }
  };
  cammina(ROOT);
  return fuori.filter((p) => !p.startsWith(DIR));
}

test('nessun documento manda in dashboard.js una cosa che ora vive in una parte', () => {
  const vive = cosaVivaNelleParti();
  assert.ok(vive.size > 20, `mi aspetto le funzioni delle parti, ne ho trovate ${vive.size}`);
  const sbagliate = [];
  for (const p of documentiDaControllare()) {
    const righe = readFileSync(p, 'utf8').split('\n');
    righe.forEach((riga, i) => {
      if (!riga.includes('dashboard.js')) return;
      const citati = new Set();
      for (const m of riga.matchAll(/`([A-Za-z_$][\w$]*)\(\)`/g)) citati.add(m[1]);
      for (const m of riga.matchAll(/`(\/[a-z][\w -]*)`/g)) citati.add(m[1]);
      for (const nome of citati) {
        if (!vive.has(nome)) continue;
        sbagliate.push(`${p.slice(ROOT.length + 1)}:${i + 1} cita ${nome}, che oggi sta in ${vive.get(nome)}`);
      }
    });
  }
  assert.deepEqual(sbagliate, [],
    'un cartello manda nel file sbagliato:\n  ' + sbagliate.join('\n  '));
});
