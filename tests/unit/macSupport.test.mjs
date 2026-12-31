// Sentinella: Filo deve restare disponibile e usabile anche su Mac.
//
// PERCHÉ ESISTE
//   Filo si sviluppa su Windows: chi ci lavora non vede mai un Mac, e le cose
//   che valgono solo per Windows entrano nel codice senza che nessuno se ne
//   accorga — finché un utente Mac scarica un file che non esiste, o preme una
//   scorciatoia che non risponde. Questo test è l'unico controllo che sta
//   sempre acceso: se qualcuno smonta il pacchetto per Mac o scrive una
//   scorciatoia solo-Windows, diventa rosso subito, sulla macchina di chi ha
//   scritto la modifica.
//
//   NON prova che l'app funzioni su Mac (per quello serve un Mac vero): tiene
//   in piedi le condizioni SENZA le quali di sicuro non funziona.
// Pura logica → niente Electron, gira in millisecondi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { sorgenteHandlers } from '../helpers/sorgenteHandlers.mjs';
import { sorgenteSchede } from '../helpers/sorgenteSchede.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { pacchettoFinto, filiDi } from '../helpers/pacchettoFinto.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

// ── Il pacchetto ────────────────────────────────────────────────────────────

test('il pacchetto per Mac è ancora previsto dalla configurazione di build', () => {
  const mac = pkg.build?.mac;
  assert.ok(mac, 'build.mac sparito dal package.json: nessuno costruirebbe più la versione per Mac');

  const targets = (Array.isArray(mac.target) ? mac.target : [mac.target])
    .map((t) => (typeof t === 'string' ? t : t?.target));
  assert.ok(targets.includes('dmg'), 'manca il formato dmg: è il file che scarica chi ha un Mac');
  assert.ok(targets.includes('zip'), 'manca il formato zip: senza, gli aggiornamenti automatici su Mac non hanno da dove partire');

  assert.equal(mac.artifactName, 'Filo-Mac.${ext}',
    'il nome del file è cambiato: il collegamento "scarica per Mac" del sito punta a un nome fisso e si romperebbe');
});

test('il pacchetto per Mac vale su ENTRAMBI i processori', () => {
  // Un Mac su due è Apple Silicon, l'altro è Intel. Un pacchetto per un solo
  // processore lascia fuori metà degli utenti — e il sito ha un link solo.
  const targets = pkg.build.mac.target;
  assert.ok(Array.isArray(targets), 'i formati vanno dichiarati con le architetture');
  for (const t of targets) {
    assert.ok(Array.isArray(t.arch) && t.arch.includes('universal'),
      `il formato ${t.target} non è universale: escluderebbe metà dei Mac`);
  }
});

test('esistono i comandi per costruire e pubblicare la versione Mac', () => {
  assert.ok(pkg.scripts['build:mac'], 'manca lo script build:mac');
  assert.ok(pkg.scripts['release:mac'], 'manca lo script release:mac');
  // "Costruisci" deve costruire e basta. Su una macchina di CI lo strumento,
  // se non glielo si vieta, decide DA SÉ di pubblicare: cerca un token che lì
  // non c'è e la costruzione muore alla fine, dopo aver fatto tutto.
  assert.match(pkg.scripts['build:mac'], /--publish never/,
    'build:mac può provare a pubblicare da solo su una macchina di CI');
  assert.match(pkg.scripts['release:mac'], /--publish always/,
    'release:mac non pubblica più');
});

test("l'icona per Mac esiste ed è abbastanza grande", () => {
  const iconPath = join(ROOT, pkg.build.mac.icon);
  assert.ok(existsSync(iconPath), `icona per Mac non trovata: ${pkg.build.mac.icon}`);
  // PNG: larghezza e altezza stanno nell'header, a offset 16 e 20.
  const png = readFileSync(iconPath);
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  assert.ok(w >= 512 && h >= 512,
    `l'icona per Mac è ${w}x${h}: sotto 512x512 la costruzione del pacchetto si rifiuta di partire`);
});

test('la firma locale dell\'app Mac è ancora agganciata al build', () => {
  const hook = pkg.build?.afterPack;
  assert.ok(hook, 'build.afterPack sparito: senza firma locale l\'app non parte sui Mac con chip Apple');
  assert.ok(existsSync(join(ROOT, hook)), `il passo di firma non esiste più: ${hook}`);
});

test('la firma NON tocca le due copie intermedie della build universale', () => {
  // Il pacchetto universale nasce da due copie (Intel e Apple Silicon) che
  // vengono poi fuse. La fusione pretende che i file non eseguibili delle due
  // copie siano IDENTICI: una firma li rende diversi e la costruzione muore con
  // "Expected all non-binary files to have identical SHAs". Senza questa
  // guardia il pacchetto per Mac non si costruisce affatto.
  const { default: afterPack } = require(join(ROOT, pkg.build.afterPack));
  const { default: firma } = require(join(ROOT, 'scripts', 'after-pack-mac.js'));

  const contesto = (appOutDir) => ({
    electronPlatformName: 'darwin',
    appOutDir,
    packager: { appInfo: { productFilename: 'Filo' } },
  });

  // Copia intermedia → non deve nemmeno provare a firmare (qui `codesign` non
  // esiste: se ci provasse, questa chiamata esploderebbe).
  return Promise.all([
    afterPack(contesto('/tmp/filo-non-esiste/mac-universal--x64-temp')),
    afterPack(contesto('/tmp/filo-non-esiste/mac-universal--arm64-temp')),
    // Un sistema che non è Mac non passa mai dalla firma: lo smistatore intero,
    // su un pacchetto per Windows finto, scrive i fusibili (lib/fusibili-pacchetto.js)
    // e finisce senza chiamare codesign, che qui non c'è.
    (async () => {
      const dir = cartellaTemporanea('filo-mac-win32-');
      try {
        const { context, filo } = pacchettoFinto(join(dir, 'win-unpacked'), 'win32');
        await afterPack(context);
        assert.match(filiDi(filo)[0], /^[01]10011101$/, 'il pacchetto per Windows esce senza le protezioni');
      } finally { togliCartella(dir); }
    })(),
    // Il pacchetto finale invece la firma la prova davvero: qui fallisce (non
    // c'è né codesign né l'app), ed è proprio la prova che ci ha provato.
    assert.rejects(() => firma(contesto('/tmp/filo-non-esiste/mac-universal')),
      'il pacchetto finale deve essere firmato'),
  ]);
});

// ── La pubblicazione automatica ─────────────────────────────────────────────

const WORKFLOW = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
// I file che devono stare nella release vivono in un posto solo dal #733:
// il controllo del workflow li chiede a questo script invece di nominarli.
const { PIATTAFORME } = await import('../../scripts/release-platform-alarm.mjs');

test('la pubblicazione automatica costruisce anche la versione per Mac', () => {
  assert.match(WORKFLOW, /^\s{2}release-mac:/m, 'il lavoro che costruisce la versione Mac è sparito dalla pubblicazione automatica');
  assert.match(WORKFLOW, /runs-on:\s*macos-latest/, 'la versione per Mac va costruita su una macchina Apple');
  assert.match(WORKFLOW, /npm run release:mac/, 'la pubblicazione non lancia più la build per Mac');
  // Senza le chiavi incastonate l'app arriva muta: il passo va rifatto anche qui,
  // perché il file generato non viaggia col repo.
  const macJob = WORKFLOW.slice(WORKFLOW.search(/^\s{2}release-mac:/m));
  assert.match(macJob, /bake-default-config\.mjs/,
    'il pacchetto Mac verrebbe costruito senza le chiavi di default: arriverebbe agli utenti muto');
});

test('il pacchetto Mac viene allegato alla release, non solo costruito', () => {
  // Trappola vera, e silenziosa: lo strumento di pubblicazione, se la release
  // esiste già ed è pubblicata (l'ha appena creata la metà Windows), di suo si
  // limita a un AVVISO e non allega niente — lavoro verde, nessun file. Serve
  // dirgli esplicitamente che sta pubblicando su una release, non su una bozza.
  const publish = pkg.build?.mac?.publish;
  assert.ok(Array.isArray(publish) && publish.length,
    'build.mac.publish sparito: il pacchetto Mac tornerebbe a seguire le regole della bozza e non verrebbe allegato');
  assert.equal(publish[0].releaseType, 'release',
    'senza releaseType "release" il pacchetto Mac viene costruito e NON allegato, senza errori');

  // E comunque non ci si fida: il lavoro guarda la release vera e diventa rosso
  // se i file non ci sono.
  const macJob = WORKFLOW.slice(WORKFLOW.search(/^\s{2}release-mac:/m));
  assert.match(macJob, /gh release view/,
    'manca il controllo finale: senza, un mancato allegato passa inosservato');
  // Dal #733 i nomi non stanno più nel workflow: il controllo li chiede allo
  // script dell'allarme, così il feedback che si apre nomina gli stessi file.
  assert.match(macJob, /release-platform-alarm\.mjs"? --attesi Mac/,
    'il controllo finale non chiede l\'elenco dei file attesi: senza elenco non guarda niente e resta verde');
  for (const file of ['Filo-Mac.dmg', 'Filo-Mac.zip', 'latest-mac.yml']) {
    assert.ok(PIATTAFORME.Mac.attesi.includes(file), `il controllo finale non cerca ${file}`);
  }
});

test('la versione Mac si costruisce dallo stesso codice di quella Windows', () => {
  const macJob = WORKFLOW.slice(WORKFLOW.search(/^\s{2}release-mac:/m));
  // Dal #733 il codice da costruire lo sceglie un passo, perché ci si arriva
  // anche a mano per riattaccare i file a una versione già uscita. Sulla strada
  // automatica deve restare il COMMIT costruito per Windows: il tag nasce alla
  // pubblicazione e punta a dove sta main in quel momento.
  assert.match(macJob, /ref:\s*\$\{\{\s*steps\.bersaglio\.outputs\.codice\s*\}\}/,
    'il lavoro Mac non prende più il codice dal passo che lo sceglie');
  assert.match(macJob, /COMMIT_APPENA_USCITO:\s*\$\{\{\s*needs\.release\.outputs\.sha\s*\}\}/,
    'il lavoro Mac non parte dal commit costruito per Windows: due file con lo stesso numero di versione e dentro codice diverso');
  // A mano il codice è quello del tag chiesto: tests/unit/releaseBersaglio.test.mjs.
});

// ── Sentinella sul codice: le scorciatoie devono valere anche su Mac ────────
// Su Mac il tasto delle scorciatoie è Cmd, non Ctrl. Un controllo che guarda
// solo `ctrlKey` funziona su Windows e tace su Mac — è il modo più comune di
// rompere Filo sui Mac senza accorgersene.

function stripComments(src) {
  let out = '';
  let inBlock = false;
  for (const line of src.split('\n')) {
    let l = line;
    if (inBlock) {
      const end = l.indexOf('*/');
      if (end < 0) { out += '\n'; continue; }
      l = l.slice(end + 2);
      inBlock = false;
    }
    const block = l.indexOf('/*');
    if (block >= 0) {
      const end = l.indexOf('*/', block + 2);
      if (end < 0) { l = l.slice(0, block); inBlock = true; }
      else l = l.slice(0, block) + l.slice(end + 2);
    }
    const line2 = l.indexOf('//');
    if (line2 >= 0) l = l.slice(0, line2);
    out += l + '\n';
  }
  return out;
}

function jsFiles(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) jsFiles(p, acc);
    else if (name.endsWith('.js') || name.endsWith('.mjs')) acc.push(p);
  }
  return acc;
}

test('nessuna scorciatoia guarda solo il tasto di Windows', () => {
  const colpevoli = [];
  for (const file of jsFiles(join(ROOT, 'src'))) {
    const code = stripComments(readFileSync(file, 'utf8'));
    code.split('\n').forEach((line, i) => {
      if (!/ctrlKey/.test(line)) return;
      if (/metaKey/.test(line)) return;
      colpevoli.push(`${relative(ROOT, file)}:${i + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(colpevoli, [],
    'queste righe reagiscono a Ctrl ma non a Cmd: su Mac la scorciatoia non risponde.\n' + colpevoli.join('\n'));
});

test('le scorciatoie di Filo non rubano il tasto degli accenti su Mac', () => {
  // Le quattro valgono con Filo davanti (#838) e sui tasti scelti (#842). Su Mac Alt è il tasto Opzione,
  // che compone gli accenti (Opzione+E → é) anche dentro le pagine di Filo: una scelta senza Ctrl si preme
  // con Control+Opzione, e l'etichetta lo dice. Il tasto e il suo nome li decide SN_TASTI.
  const { comandoDaTasto, COMMANDS } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
  const T = globalThis.SN_TASTI;
  const premi = (lettera, mods) => ({ type: 'keyDown', key: lettera, code: `Key${lettera.toUpperCase()}`,
    alt: false, control: false, meta: false, shift: false, ...mods });
  const prova = () => {
    for (const a of T.AZIONI_FILO) {
      const accel = T.scorciatoiaFilo(a.id);
      if (!/^Alt\+[A-Z]$/.test(accel)) continue;
      const l = accel.slice(-1).toLowerCase();
      assert.equal(comandoDaTasto(premi(l, { alt: true }), 'darwin'), null, `su Mac ${accel} resta Opzione+lettera: mangia gli accenti`);
      assert.equal(comandoDaTasto(premi(l, { alt: true, control: true }), 'darwin'), a.id);
      assert.equal(T.etichettaFilo(accel, 'darwin'), `Ctrl+${accel}`);
      assert.equal(comandoDaTasto(premi(l, { alt: true }), 'win32'), a.id, `su Windows ${accel} non deve cambiare`);
    }
  };
  assert.equal(Object.keys(COMMANDS).length, 4);
  try {
    prova();
    T.usaScorciatoieFilo({ 'translate-selection': 'Alt+K' });
    assert.equal(T.scorciatoiaFilo('translate-selection'), 'Alt+K');
    prova();
  } finally {
    T.usaScorciatoieFilo({});
  }
});

// Un percorso di Windows scritto a mano è giusto SOLO dentro il ramo Windows di
// una tabella che conosce anche gli altri sistemi. Le eccezioni stanno qui, con
// il motivo, e restano valide solo finché quel file continua a distinguere i
// sistemi: se qualcuno toglie il ramo Mac, l'eccezione decade e il test torna
// rosso.
const PERCORSI_WINDOWS_LEGITTIMI = {
  'src/shared/constants.js':
    'tabella SISTEMI: è l\'esempio di percorso che il prompt mostra al modello QUANDO gira su Windows',
};

test('nessun percorso di Windows scritto a mano nel codice', () => {
  const colpevoli = [];
  for (const file of jsFiles(join(ROOT, 'src'))) {
    const rel = relative(ROOT, file).split('\\').join('/');
    const testo = readFileSync(file, 'utf8');
    const code = stripComments(testo);
    code.split('\n').forEach((line, i) => {
      // %APPDATA% o una lettera di unità: su Mac non esistono.
      if (!/process\.env\.APPDATA|%APPDATA%|['"][A-Z]:\\/.test(line)) return;
      if (PERCORSI_WINDOWS_LEGITTIMI[rel] && /darwin/.test(testo)) return;
      colpevoli.push(`${rel}:${i + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(colpevoli, [],
    'questi percorsi esistono solo su Windows (usa le cartelle di sistema che Electron ricava da sé):\n' + colpevoli.join('\n'));
});

test('le eccezioni sui percorsi Windows non sono avanzi', () => {
  // Un\'eccezione che non serve più è peggio di nessuna eccezione: copre
  // silenziosamente il prossimo errore vero nello stesso file.
  for (const [rel, motivo] of Object.entries(PERCORSI_WINDOWS_LEGITTIMI)) {
    const file = join(ROOT, rel);
    assert.ok(existsSync(file), `eccezione su un file che non esiste più: ${rel} (${motivo})`);
    const testo = readFileSync(file, 'utf8');
    assert.match(testo, /darwin/,
      `${rel} non distingue più i sistemi: l'eccezione "${motivo}" non vale più`);
    assert.match(stripComments(testo), /['"][A-Z]:\\/,
      `${rel} non contiene più nessun percorso Windows: togli l'eccezione`);
  }
});

// ── Le SCRITTE: nessuna scorciatoia si chiama a mano ───────────────────────
// Le funzioni rispondevano già a Cmd; a mentire erano le etichette, e mentivano
// una alla volta — il menu del tasto destro, i pulsanti dell'Editor, il
// suggerimento della barra. Ogni giro ne chiudeva una e ne restavano altre,
// perché ognuna era una stringa a sé. Ora la porta è una sola: src/shared/tasti.js.
// Qui si controlla che nessuno la scavalchi tornando a scriverne una a mano.

const SORGENTI_DEI_NOMI = {
  'src/shared/tasti.js':
    'è la regola stessa: qui i nomi delle scorciatoie si costruiscono',
  'src/main/shortcuts.js':
    'è la TABELLA canonica degli acceleratori da registrare, non un\'etichetta da leggere',
  'src/shared/capabilities.js':
    'manifesto unico letto su tutti i sistemi: cita entrambe le forme, e il test qui sotto lo verifica voce per voce',
  'src/shared/patchNotes.js':
    'diario delle versioni già uscite: si scrive una volta e non si riscrive',
  'src/shared/voceChat.js':
    'il tasto del microfono delle chat in forma canonica, come la tabella di shortcuts.js: lo riconosce e lo nomina SN_TASTI',
};

// Le forme con cui si chiede il nome giusto invece di inventarlo.
const CHIAMA_LA_REGOLA = /SN_TASTI|Tasti\.|etichetta|\btasti\(|\btasto\(|\bconTasto\(/;
const SCORCIATOIA_SCRITTA = /(Ctrl|Alt|Cmd|Command|Option)\s*\+\s*[A-Za-z0-9\\]/;

function fileDiInterfaccia(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) fileDiInterfaccia(p, acc);
    else if (/\.(js|mjs|html)$/.test(name)) acc.push(p);
  }
  return acc;
}

test('nessuna etichetta di scorciatoia scritta a mano', () => {
  const colpevoli = [];
  for (const file of fileDiInterfaccia(join(ROOT, 'src'))) {
    const rel = relative(ROOT, file).split('\\').join('/');
    if (SORGENTI_DEI_NOMI[rel]) continue;
    const testo = readFileSync(file, 'utf8');
    // Nell'HTML non c'è modo di chiedere: una scorciatoia scritta lì è per
    // forza sbagliata su metà dei sistemi. Va composta dal JS della pagina.
    const code = file.endsWith('.html') ? testo : stripComments(testo);
    code.split('\n').forEach((line, i) => {
      if (!SCORCIATOIA_SCRITTA.test(line)) return;
      if (CHIAMA_LA_REGOLA.test(line)) return;
      colpevoli.push(`${rel}:${i + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(colpevoli, [],
    'queste scritte nominano un tasto senza chiederlo a src/shared/tasti.js: su Mac dicono il tasto sbagliato.\n' + colpevoli.join('\n'));
});

test('le eccezioni sui nomi delle scorciatoie non sono avanzi', () => {
  for (const [rel, motivo] of Object.entries(SORGENTI_DEI_NOMI)) {
    assert.ok(existsSync(join(ROOT, rel)), `eccezione su un file che non esiste più: ${rel} (${motivo})`);
  }
});

test('la regola dà il nome giusto su ogni sistema', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;

  // Su Windows la forma canonica non si tocca.
  for (const accel of ['Ctrl+V', 'Ctrl+B', 'Alt+E', 'Alt+1', 'Ctrl+Shift+1', 'Ctrl+\\']) {
    assert.equal(T.etichetta(accel, 'win32'), accel, `su Windows ${accel} non deve cambiare`);
  }

  // Su Mac: Ctrl diventa Cmd…
  assert.equal(T.etichetta('Ctrl+V', 'darwin'), 'Cmd+V');
  assert.equal(T.etichetta('Ctrl+B', 'darwin'), 'Cmd+B');
  assert.equal(T.etichetta('Ctrl+\\', 'darwin'), 'Cmd+\\');
  assert.equal(T.etichetta('Ctrl+Shift+1', 'darwin'), 'Cmd+Shift+1');
  assert.equal(T.etichetta('Ctrl', 'darwin'), 'Cmd');
  // …Spiega, Traduci, Salva e Aiuto prendono il Control del Mac davanti
  // (Opzione da sola è il tasto degli accenti: vedi shortcuts.js)…
  assert.equal(T.etichetta('Alt+E', 'darwin'), 'Ctrl+Alt+E');
  assert.equal(T.etichetta('Alt+H', 'darwin'), 'Ctrl+Alt+H');
  // …e il salto di scheda passa a Cmd, perché Opzione+cifra su Mac SCRIVE.
  assert.equal(T.etichetta('Alt+1', 'darwin'), 'Cmd+1');
  // Lo ZERO no: su Mac Cmd+0 riporta la pagina al 100% (se lo prende la barra
  // dei menu), quindi la scheda in fondo si chiama Cmd+9. Se questa riga torna
  // a dire "Cmd+0", Filo ricomincia a promettere una scheda irraggiungibile.
  assert.equal(T.etichetta('Alt+0', 'darwin'), 'Cmd+9');

  // Un tasto senza modificatori si chiama uguale ovunque.
  assert.equal(T.etichetta('Esc', 'darwin'), 'Esc');
});

test('quello che la scritta promette è quello che i tasti fanno', () => {
  // Nome e comportamento del salto di scheda devono cambiare INSIEME: erano in
  // due posti diversi ed è così che su Mac Filo si prendeva Opzione+cifra —
  // cioè i simboli che l'utente stava provando a scrivere — pur chiamandola
  // in un altro modo altrove.
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;

  const evento = (mods, code) => ({ ...mods, code });

  // Windows: Alt+2 → seconda scheda; Cmd+2 non fa niente.
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true }, 'Digit2'), 'win32'), 1);
  assert.equal(T.indiceSaltoScheda(evento({ metaKey: true }, 'Digit2'), 'win32'), null);
  // Mac: al contrario. Se Alt+cifra passasse ancora, Filo mangerebbe i simboli
  // che Opzione+cifra scrive.
  assert.equal(T.indiceSaltoScheda(evento({ metaKey: true }, 'Digit2'), 'darwin'), 1);
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true }, 'Digit2'), 'darwin'), null);
  // Su Windows lo zero è la decima scheda: lì lo zoom sta su Ctrl e i due tasti
  // non si incontrano.
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true }, 'Digit0'), 'win32'), 9);
  // Su Mac NO: Cmd+0 è lo zoom al 100% e se lo prende la barra dei menu prima
  // di chiunque altro. Promettere lì anche la decima scheda era promettere una
  // cosa che non succede mai; al posto suo Cmd+9 porta all'ULTIMA scheda, come
  // in ogni browser su Mac.
  assert.equal(T.indiceSaltoScheda(evento({ metaKey: true }, 'Digit0'), 'darwin'), null);
  assert.equal(T.indiceSaltoScheda(evento({ metaKey: true }, 'Digit9'), 'darwin', 12), 11);
  assert.equal(T.indiceSaltoScheda(evento({ metaKey: true }, 'Digit9'), 'darwin', 3), 2);
  // Su Windows il nove resta la nona, non l'ultima.
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true }, 'Digit9'), 'win32', 12), 8);
  // Chi ascolta i tasti deve passare il numero di schede, altrimenti su Mac
  // "l'ultima" resta bloccata alla nona.
  for (const rel of ['src/main/tabs.js', 'src/renderer/shell.js']) {
    assert.match(rel === 'src/main/tabs.js' ? sorgenteSchede() : readFileSync(join(ROOT, rel), 'utf8'), /indiceSaltoScheda\([^)]*,[^)]*,[^)]*\)/,
      `${rel} non dice quante schede ci sono: su Mac Cmd+9 non arriverebbe mai all'ultima`);
  }
  // La forma del main process (`before-input-event`) usa altri nomi di campo.
  assert.equal(T.indiceSaltoScheda({ alt: true, code: 'Digit3' }, 'win32'), 2);
  assert.equal(T.indiceSaltoScheda({ meta: true, code: 'Digit3' }, 'darwin'), 2);
  // Shift o un modificatore in più non è un salto di scheda.
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true, shiftKey: true }, 'Digit1'), 'win32'), null);
  assert.equal(T.indiceSaltoScheda(evento({ altKey: true, ctrlKey: true }, 'Digit1'), 'win32'), null);

  // E chi ascolta i tasti deve passare di qui, non rifarsi la regola in casa.
  for (const rel of ['src/main/tabs.js', 'src/renderer/shell.js']) {
    assert.match(rel === 'src/main/tabs.js' ? sorgenteSchede() : readFileSync(join(ROOT, rel), 'utf8'), /indiceSaltoScheda/,
      `${rel} decide da sé quale tasto salta di scheda: su Mac tornerà a rubare Opzione+cifra`);
  }
});

test('Ctrl+Tab e Ctrl+Shift+Tab: la scheda dopo e quella prima, in tondo, su Mac col Control vero (#590.14)', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  const tab = (mods) => ({ key: 'Tab', code: 'Tab', ...mods });

  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true }), 0, 3), 1);
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true }), 2, 3), 0, 'dall\'ultima si torna alla prima');
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true, shiftKey: true }), 0, 3), 2, 'dalla prima all\'ultima');
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true, shiftKey: true }), 2, 3), 1);
  // La forma del main process (`before-input-event`).
  assert.equal(T.indiceSchedaVicina({ key: 'Tab', control: true }, 1, 3), 2);
  assert.equal(T.indiceSchedaVicina({ key: 'Tab', control: true, shift: true }, 1, 3), 0);
  // Cmd+Tab è il cambio di app del Mac, Win+Tab la vista attività di Windows, Ctrl+Alt+Tab il cambio finestra:
  // nessuno dei tre è di Filo. Tab da solo resta alla pagina.
  assert.equal(T.indiceSchedaVicina(tab({ metaKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true, metaKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true, altKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaVicina(tab({}), 0, 3), null);
  assert.equal(T.indiceSchedaVicina({ key: 'a', code: 'KeyA', ctrlKey: true }, 0, 3), null);
  // Una scheda sola: resta lei. Nessuna scheda: niente.
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true }), 0, 1), 0);
  assert.equal(T.indiceSchedaVicina(tab({ ctrlKey: true }), -1, 0), null);

  // Su Mac «Ctrl» nelle etichette è il tasto Control: riscriverlo in Cmd+Tab nominerebbe il cambio di app.
  assert.equal(T.etichettaSchedaVicina('dopo'), 'Ctrl+Tab');
  assert.equal(T.etichettaSchedaVicina('prima'), 'Ctrl+Shift+Tab');
  // Chi sceglie una scorciatoia se lo vede rifiutare: Filo lo prende prima della pagina.
  for (const p of ['win32', 'darwin', 'linux']) {
    assert.ok(T.riservato('Ctrl+Tab', p) || T.delSistema('Ctrl+Tab', p), `Ctrl+Tab resta libero da scegliere su ${p}`);
  }
  assert.match(T.chiLaPrende('Ctrl+Tab', 'win32'), /scheda usata prima/);
  assert.match(T.chiLaPrende('Ctrl+Shift+Tab', 'linux'), /recenti/);
  // Il main li prende da ogni vista con il fuoco, fila delle schede compresa (#2376): una porta sola.
  const tabs = sorgenteSchede();
  assert.match(tabs, /versoCtrlTab\(/, 'tabs.js non ascolta Ctrl+Tab: dalla pagina il tasto non cambia scheda');
  assert.match(tabs, /shellWc\.on\('before-input-event'[\s\S]{0,800}_tastoCtrlTab\(/, 'col fuoco sulla fila delle schede Ctrl+Tab non passa dal main');
  assert.doesNotMatch(readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8'), /indiceSchedaVicina\(/,
    'la shell decide Ctrl+Tab da sé: sarebbe una seconda regola, che non sa delle recenti');
  assert.match(readFileSync(join(ROOT, 'src', 'pages', 'options', 'altro.js'), 'utf8'), /etichettaSchedaVicina\(/,
    'l\'elenco delle scorciatoie non mostra Ctrl+Tab');
});

test('Ctrl+PagGiù e Ctrl+PagSu: l\'ordine della barra, come negli altri browser, anche su Mac col Control (#2376)', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  const pag = (code, mods) => ({ key: code, code, ...mods });
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', { ctrlKey: true }), 0, 3), 1);
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', { ctrlKey: true }), 2, 3), 0, 'dall\'ultima si torna alla prima');
  assert.equal(T.indiceSchedaInBarra(pag('PageUp', { ctrlKey: true }), 0, 3), 2);
  assert.equal(T.indiceSchedaInBarra({ key: 'PageUp', control: true }, 1, 3), 0);
  // Ctrl+Maiusc+PagGiù in Chrome sposta la scheda: non è questo. Cmd e Alt nemmeno; PagGiù da solo scorre la pagina.
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', { ctrlKey: true, shiftKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', { metaKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', { ctrlKey: true, altKey: true }), 0, 3), null);
  assert.equal(T.indiceSchedaInBarra(pag('PageDown', {}), 0, 3), null);
  assert.equal(T.versoCtrlTab({ key: 'Tab', control: true }), 'dopo');
  assert.equal(T.versoCtrlTab({ key: 'Tab', control: true, shift: true }), 'prima');
  assert.equal(T.versoCtrlTab({ key: 'Tab', meta: true }), null);
  assert.equal(T.etichettaSchedaInBarra('dopo'), 'Ctrl+PagGiù');
  assert.equal(T.etichettaSchedaInBarra('prima'), 'Ctrl+PagSu');
  for (const p of ['win32', 'darwin', 'linux']) {
    assert.match(T.chiLaPrende('Ctrl+PagGiù', p), /a destra nella barra/, `Ctrl+PagGiù su ${p}`);
  }
});

test('il manifesto delle capacità non nomina un tasto solo per Windows', () => {
  // È la fonte unica di cosa Filo sa fare, ed è un file solo per tutti i
  // sistemi: ogni volta che nomina un tasto deve dire anche la forma Mac,
  // altrimenti su un Mac mente proprio dove l'utente va a cercare la verità.
  require(join(ROOT, 'src', 'shared', 'capabilities.js'));
  const CAPS = globalThis.SN_CAPABILITIES.CAPABILITIES;

  const colpevoli = [];
  for (const cap of CAPS) {
    for (const campo of ['desc', 'invoke', 'doesNot']) {
      const testo = cap[campo];
      if (!testo || !/\b(Ctrl|Alt)\b/.test(testo)) continue;
      if (/\bMac\b/.test(testo)) continue;
      colpevoli.push(`${cap.id}.${campo}: ${testo}`);
    }
  }
  assert.deepEqual(colpevoli, [],
    'queste voci nominano un tasto di Windows senza dire come si fa su Mac:\n' + colpevoli.join('\n'));
});

test('i testi fissi dell\'interfaccia non nominano un tasto solo per Windows', () => {
  // Le scritte di i18n.js sono le stesse su tutti i sistemi (non c'è un posto
  // dove chiedere): quando una nomina un tasto deve nominare anche quello del
  // Mac, sulla stessa riga.
  const testo = stripComments(readFileSync(join(ROOT, 'src', 'shared', 'i18n.js'), 'utf8'));
  const colpevoli = [];
  testo.split('\n').forEach((line, i) => {
    if (!/\b(Ctrl|Alt)\b/.test(line)) return;
    if (/\bMac\b/.test(line)) return;
    colpevoli.push(`src/shared/i18n.js:${i + 1}  ${line.trim()}`);
  });
  assert.deepEqual(colpevoli, [],
    'queste scritte nominano un tasto di Windows senza dire come si fa su Mac:\n' + colpevoli.join('\n'));
});

// ── Il primo avvio su Mac: l'istruzione deve essere quella vera ─────────────

test('l\'istruzione per sbloccare Filo al primo avvio arriva PRIMA del primo avvio', () => {
  // Chi scarica Filo su un Mac si vede rifiutare l'apertura, e a quel punto non
  // ha ancora visto niente di Filo: un'istruzione che vive solo dentro l'app è
  // un'istruzione che non leggerà mai. Questa sta nel disco che ha appena
  // aperto, accanto all'icona da trascinare.
  const contenuti = pkg.build?.dmg?.contents;
  assert.ok(Array.isArray(contenuti), 'build.dmg.contents sparito: il disco torna alla disposizione di default, senza istruzioni');

  const foglio = contenuti.find((c) => typeof c.path === 'string' && /\.txt$/.test(c.path));
  assert.ok(foglio, 'nel disco per Mac non c\'è più il foglio con le istruzioni del primo avvio');
  assert.ok(existsSync(join(ROOT, foglio.path)), `il foglio delle istruzioni non esiste: ${foglio.path}`);

  // E il disco deve restare usabile: l'app e la cartella Applicazioni.
  assert.ok(contenuti.some((c) => c.type === 'file' && !c.path), 'nel disco non c\'è più l\'app');
  assert.ok(contenuti.some((c) => c.type === 'link' && c.path === '/Applications'),
    'sparita la cartella Applicazioni: non si può più installare trascinando');
});

test('l\'istruzione per il primo avvio su Mac è quella che funziona oggi', () => {
  // Da macOS Sequoia (2024) Apple ha tolto il clic destro → "Apri": chi lo
  // segue si vede rifiutare l'apertura una seconda volta, identica, e si ferma
  // lì. L'unica strada rimasta passa dalle Impostazioni di sistema, e vale
  // anche sulle versioni precedenti.
  const foglio = pkg.build.dmg.contents.find((c) => typeof c.path === 'string' && /\.txt$/.test(c.path));
  const testi = {
    [foglio.path]: readFileSync(join(ROOT, foglio.path), 'utf8'),
  };

  require(join(ROOT, 'src', 'shared', 'patchNotes.js'));
  const note = globalThis.SN_PATCH_NOTES.NOTES
    .flatMap((n) => [...(n.features || []), ...(n.fixes || [])])
    .filter((riga) => /macOS/.test(riga));
  assert.ok(note.length, 'nessuna nota di versione parla di macOS: quella del Mac è sparita');
  note.forEach((riga, i) => { testi[`patchNotes[${i}]`] = riga; });

  for (const [dove, testo] of Object.entries(testi)) {
    assert.match(testo, /Impostazioni di sistema/,
      `${dove}: non indica le Impostazioni di sistema, l'unica strada che sblocca Filo sui Mac di oggi`);
    assert.match(testo, /Apri comunque/,
      `${dove}: non nomina il pulsante «Apri comunque», che è quello da premere`);
    // Il clic destro può essere citato per dire che NON basta più; quello che
    // non deve fare è proporlo come la strada.
    const proponeIlClicDestro = /(clic|tasto|click)\s+destro[^.]*?(scegli|premi|seleziona|e poi)\s+«?"?Apri/i.test(testo);
    assert.ok(!proponeIlClicDestro,
      `${dove}: propone ancora il clic destro → "Apri", che da macOS Sequoia non sblocca più niente`);
  }
});

// ── Il prompt dell'assistente deve sapere su che sistema gira ───────────────

test('l\'assistente sa su che computer sta girando', () => {
  require(join(ROOT, 'src', 'shared', 'capabilities.js'));
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  const C = globalThis.SN_CONST;

  // Il sistema sta nel CONTESTO dell'utente: la parte fissa è uguale per tutti (SPEC-CONTESTO § La richiesta).
  const mac = C.PROMPTS.filoChatComputer('darwin');
  const win = C.PROMPTS.filoChatComputer('win32');

  assert.ok(mac.includes('macOS'), 'su Mac il prompt non dice che sistema è');
  assert.ok(!mac.includes('C:\\'), 'su Mac il prompt mostra ancora un percorso di Windows come esempio');
  assert.ok(!/PowerShell/i.test(mac), 'su Mac il prompt propone ancora PowerShell');
  assert.ok(mac.includes('/Users/'), 'su Mac il prompt non mostra un percorso in stile Mac');

  assert.ok(win.includes('Windows'), 'su Windows il prompt non dice che sistema è');
  assert.ok(win.includes('C:\\'), 'su Windows l\'esempio di percorso è sparito');

  // Un `platform` sconosciuto non deve lasciare il modello senza istruzioni.
  const ignoto = C.PROMPTS.filoChatComputer('plan9');
  assert.ok(ignoto.includes("IL COMPUTER DELL'UTENTE"), 'un sistema sconosciuto lascia il prompt monco');
  // E la parte fissa non ne dice niente: due utenti su sistemi diversi la condividono byte per byte.
  assert.ok(!C.PROMPTS.filoChatStatic().includes("IL COMPUTER DELL'UTENTE"));
});

test('il sistema arriva al prompt dal main process', () => {
  // Il valore lo sa solo il main (`process.platform`): la pagina che manda il
  // payload non ha `process`. Se questo passaggio salta, il prompt ricade sul
  // ripiego Windows e su un Mac l\'assistente torna a proporre `C:\\`.
  const src = sorgenteHandlers();
  assert.match(src, /sistema:\s*process\.platform/,
    'handlers.js non passa più il sistema al prompt della chat');
});

// ── La barra dei menu (#527) ────────────────────────────────────────────────
//
// Su Windows e Linux la finestra di Filo è senza cornice: la barra dei menu non
// viene attaccata a niente e i suoi tasti non fanno nulla. Su Mac quella barra
// è dell'APPLICAZIONE, sta in cima allo schermo, c'è sempre — anche con la
// finestra senza cornice — ed è la prima a vedere i tasti, prima di qualunque
// cosa la pagina ascolti. Filo non ne dichiarava nessuna e restava appesa
// quella di serie di Electron: in inglese, coi link al sito di un altro
// prodotto, e con otto voci che si prendevano Cmd+W, Cmd+R, Cmd+Z e Cmd +/-/0.
//
// Qui si tiene la forma della barra, che è la parte che può tornare a rompersi:
// il file la costruisce senza toccare Electron apposta, così questa sentinella
// la legge in millisecondi anche su Windows.

// I tasti che Filo gestisce già per conto suo, e cosa significano per LUI.
// Il `role` di Electron per gli stessi tasti significherebbe un'altra cosa: è
// il difetto. Perciò qui non ci può essere un role, ci deve essere un click.
const TASTI_DI_FILO = {
  'CommandOrControl+T': 'nuova scheda',
  'CommandOrControl+Shift+T': 'riapri l\'ultima scheda chiusa (#1476)',
  'CommandOrControl+W': 'chiudi la SCHEDA (il role "close" chiuderebbe la finestra con dentro tutte le altre)',
  'CommandOrControl+R': 'ricarica la pagina (il role "reload" ricaricherebbe la fila delle schede)',
  'CommandOrControl+L': 'vai a scrivere un indirizzo',
  // Indietro e avanti stanno su combinazioni DIVERSE fra i due sistemi: su Mac
  // Opzione+freccia muove il cursore di una parola, e la convenzione dei
  // browser lì è Cmd+[ / Cmd+] (src/shared/tasti.js).
  'Alt+Left': 'torna alla pagina precedente',
  'Alt+Right': 'vai alla pagina successiva',
  'Cmd+[': 'torna alla pagina precedente (la forma del Mac)',
  'Cmd+]': 'vai alla pagina successiva (la forma del Mac)',
  'CommandOrControl+Z': 'torna alla pagina precedente, o annulla se si sta scrivendo',
  'CommandOrControl+Shift+Z': 'ripeti, mentre si scrive',
  'CommandOrControl+Plus': 'ingrandisci la PAGINA (il role "zoomIn" ingrandirebbe la fila delle schede)',
  'CommandOrControl+=': 'ingrandisci la PAGINA, col tasto con cui il "+" si preme davvero',
  'CommandOrControl+-': 'rimpicciolisci la PAGINA',
  'CommandOrControl+0': 'riporta la PAGINA al 100%',
  'CommandOrControl+Shift+B': 'apre e chiude la barra laterale',
  'CommandOrControl+Shift+K': 'apre e chiude la tastiera su schermo (#1982)',
  'Ctrl+Alt+Shift+B': 'tiene aperta la barra laterale accanto alla pagina, o la sblocca (#1431)',
  'Cmd+Alt+Shift+B': 'tiene aperta la barra laterale accanto alla pagina, o la sblocca (la forma del Mac)',
  // Il pannello degli strumenti delle app (#1433): lo ascolta la scheda (src/main/bordoDestro.js), e la barra lo scrive
  // senza prenderselo, così sui siti il tasto resta loro.
  'Ctrl+\\': 'apre e chiude il pannello degli strumenti delle app di Filo',
  'Cmd+\\': 'apre e chiude il pannello degli strumenti delle app di Filo (la forma del Mac)',
  // Lo schermo intero ha il tasto abituale di ogni sistema (src/shared/tasti.js), e Filo lo ascolta ovunque.
  F11: 'mette e toglie lo schermo intero',
  'Ctrl+Cmd+F': 'mette e toglie lo schermo intero (la forma del Mac: F11 lì è del sistema)',
  // Il lettore audio (#3492): li ascolta la scheda (src/main/shortcuts.js), solo dalle pagine di Filo.
  'Ctrl+Shift+H': 'ferma e riprende l\'audio del lettore',
  'Cmd+Shift+H': 'ferma e riprende l\'audio del lettore (la forma del Mac)',
  'Ctrl+Shift+G': 'riporta l\'audio del lettore indietro di 3 secondi',
  'Cmd+Shift+G': 'riporta l\'audio del lettore indietro di 3 secondi (la forma del Mac)',
};

// I `role` che, su Mac, farebbero la cosa sbagliata al posto di Filo.
const RUOLI_VIETATI = ['undo', 'redo', 'close', 'reload', 'forcereload', 'zoomin', 'zoomout', 'resetzoom', 'toggledevtools'];

// La barra si costruisce per una piattaforma a scelta: senza, da Windows o
// Linux si leggerebbe una barra che su Mac non esiste — e su Mac è l'unico
// posto dove quella barra si vede davvero.
function vociDellaBarra(piattaforma) {
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const piatte = [];
  const scendi = (voci) => {
    for (const v of voci) {
      piatte.push(v);
      if (v.submenu) scendi(v.submenu);
    }
  };
  scendi(template(piattaforma));
  return piatte;
}

test('la barra dei menu non si prende le scorciatoie che Filo gestisce da sé', () => {
  const rubati = vociDellaBarra()
    .filter((v) => v.role && RUOLI_VIETATI.includes(String(v.role).toLowerCase()))
    .map((v) => `${v.label || ''} (role: ${v.role})`);
  assert.deepEqual(rubati, [],
    'su Mac questi tasti li eseguirebbe Electron, non Filo:\n' + rubati.join('\n'));
});

test('ogni scorciatoia di Filo che sta nella barra la esegue Filo', () => {
  const voci = [...vociDellaBarra('win32'), ...vociDellaBarra('darwin')];
  const guasti = [];
  for (const v of voci) {
    if (!v.accelerator || !TASTI_DI_FILO[v.accelerator]) continue;
    if (typeof v.click !== 'function') guasti.push(`${v.accelerator}: nessuna azione di Filo (${TASTI_DI_FILO[v.accelerator]})`);
    if (v.role) guasti.push(`${v.accelerator}: ha un role di Electron (${v.role})`);
  }
  assert.deepEqual(guasti, [], guasti.join('\n'));

  // E quelle che l'utente Mac si è vista portare via devono esserci: se una
  // sparisce dalla barra, su Mac torna a prendersela Electron. Indietro e
  // avanti si chiamano diversamente sui due sistemi, ed è il punto: la barra
  // del Mac deve promettere il tasto che su Mac funziona davvero.
  const presenti = new Set(vociDellaBarra('darwin').map((v) => v.accelerator).filter(Boolean));
  for (const accel of ['CommandOrControl+W', 'CommandOrControl+R', 'CommandOrControl+Z', 'CommandOrControl+0', 'Cmd+[', 'Cmd+]']) {
    assert.ok(presenti.has(accel),
      `${accel} non è più nella barra: su Mac la barra di serie se lo riprende (${TASTI_DI_FILO[accel]})`);
  }
});

test('su Windows e Linux la barra non toglie i tasti alle pagine', () => {
  const restati = vociDellaBarra('win32')
    .filter((v) => v.accelerator && TASTI_DI_FILO[v.accelerator] && v.registerAccelerator !== false)
    .map((v) => v.accelerator);
  assert.deepEqual(restati, [],
    'qui questi tasti li gestiscono già le pagine: la barra deve mostrarli, non registrarli.\n' + restati.join('\n'));
});

test('la barra dei menu è di Filo, non di un altro prodotto', () => {
  const estranee = vociDellaBarra()
    .map((v) => String(v.label || ''))
    .filter((l) => /electron/i.test(l) || ['Learn More', 'Documentation', 'Community Discussions', 'Search Issues'].includes(l));
  assert.deepEqual(estranee, [], 'voci della barra di serie di Electron rimaste dentro');

  // Su Mac la barra fa funzionare anche copia e incolla nei campi di testo:
  // Chromium lì non ha scorciatoie di modifica proprie. Toglierla e basta
  // spegnerebbe l'incolla in tutta l'app.
  const ruoli = new Set(vociDellaBarra().map((v) => v.role).filter(Boolean));
  for (const ruolo of ['cut', 'copy', 'paste', 'selectAll']) {
    assert.ok(ruoli.has(ruolo), `manca "${ruolo}": su Mac senza questa voce la scorciatoia non funziona più in nessun campo di testo`);
  }
});

test('la barra dei menu viene davvero installata all\'avvio', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  assert.match(src, /installaMenuApplicazione\s*\(\s*\)/,
    'main.js non installa più la barra di Filo: al suo posto resta quella di serie di Electron');
});

// ── "Si sta scrivendo qui?": una regola sola ────────────────────────────────
// Ctrl/Cmd+Z annulla dentro un campo di testo e torna indietro fuori. La
// domanda arriva da due strade — la pagina (Windows, Linux) e la barra dei menu
// (Mac) — e due copie della regola divergerebbero subito.

test('la regola del campo di testo sta in un posto solo', () => {
  const contenuto = readFileSync(join(ROOT, 'src', 'content', 'content.js'), 'utf8');
  assert.match(contenuto, /SN_CAMPO_TESTO/,
    'content.js si è riscritto la sua regola invece di chiedere a src/shared/campoTesto.js');

  // E deve arrivare dappertutto: nel main (per la barra) e in entrambi i
  // preload (per le pagine web e per le pagine interne di Filo).
  for (const rel of [
    ['src', 'main', 'services', 'loader.js'],
    ['src', 'preload', 'page-preload.js'],
    ['src', 'preload', 'internal-preload.js'],
  ]) {
    assert.match(readFileSync(join(ROOT, ...rel), 'utf8'), /campoTesto\.js/,
      `${rel.join('/')} non carica campoTesto.js: là la regola non c'è`);
  }
});

test('la regola risponde uguale da entrambe le strade', () => {
  require(join(ROOT, 'src', 'shared', 'campoTesto.js'));
  const CT = globalThis.SN_CAMPO_TESTO;

  // Finti elementi: quel tanto di DOM che la regola guarda.
  const el = (tag, extra = {}) => ({
    tagName: tag.toUpperCase(),
    matches: (sel) => sel.split(',').some((s) => s.trim().toLowerCase() === tag.toLowerCase()),
    getAttribute: (n) => (n === 'type' ? extra.type || null : null),
    closest: () => (extra.dentroContenteditable ? {} : null),
    disabled: !!extra.disabled,
    readOnly: !!extra.readOnly,
    ...extra,
  });

  assert.equal(CT.campoDiTesto(el('textarea')), true);
  assert.equal(CT.campoDiTesto(el('input', { type: 'text' })), true);
  assert.equal(CT.campoDiTesto(el('input', { type: 'checkbox' })), false, 'una spunta non è un campo di testo');
  assert.equal(CT.campoDiTesto(el('input', { type: 'text', readOnly: true })), false, 'un campo in sola lettura non ha niente da annullare');
  assert.equal(CT.campoDiTesto(el('div', { dentroContenteditable: true })), true);
  assert.equal(CT.campoDiTesto(el('div')), false);
  assert.equal(CT.campoDiTesto(null), false);
  // #1071 — il fuoco dentro un riquadro chiuso di Filo: da fuori si vede l'host, e Cmd+Z deve annullare, non tornare indietro.
  const host = (fuoco) => ({ ...el('div'), matches: (sel) => fuoco && sel === '[data-sn-riquadro]:focus-within' });
  assert.equal(CT.campoDiTesto(host(true)), true, 'col fuoco dentro il riquadro di Filo si sta scrivendo');
  assert.equal(CT.campoDiTesto(host(false)), false);

  // La forma che il processo principale spedisce nella pagina deve essere
  // autosufficiente: se si porta dietro un riferimento a questo file, dentro la
  // pagina non funziona e Cmd+Z si mangia il testo appena scritto.
  const sorgente = CT.sorgenteScriveQui();
  assert.ok(!/SN_CAMPO_TESTO|require\(/.test(sorgente),
    'la sorgente mandata nella pagina cita cose che nella pagina non esistono');
  const finto = { activeElement: el('textarea') };
  // eslint-disable-next-line no-new-func
  const risposta = new Function('document', `return ${sorgente};`)(finto);
  assert.equal(risposta, true, 'valutata come fa il main, la regola non riconosce più un campo di testo');
});

test('la barra dei menu non inventa scorciatoie che valgono solo su Mac', () => {
  // Un tasto che nella barra funziona (su Mac la barra è attaccata) e altrove
  // no sarebbe di nuovo una promessa vera su un sistema e falsa sull'altro:
  // esattamente l'asimmetria da cui nasce tutto questo. Qui dentro ci vanno
  // SOLO tasti che Filo fa già ovunque.
  const inventati = [...vociDellaBarra('win32'), ...vociDellaBarra('darwin')]
    .map((v) => v.accelerator)
    .filter((a) => a && !TASTI_DI_FILO[a]);
  assert.deepEqual(inventati, [],
    'questi tasti li registra solo la barra: su Windows e Linux non farebbero niente.\n' + inventati.join('\n'));
});

// ── Un tasto solo, una promessa sola ────────────────────────────────────────
//
// Su Mac la barra dei menu vede i tasti PRIMA di chiunque altro. Quindi ogni
// tasto che sta nella barra è tolto a tutto il resto: alle scorciatoie di Filo
// e alle scorciatoie che l'utente si assegna nell'Editor. È da qui che Cmd+0 è
// finito promesso a due cose diverse (zoom della pagina e decima scheda), con
// una delle due che non succedeva mai. La lista dei tasti "già presi" vive in
// src/shared/tasti.js: queste prove tengono quella lista agganciata alla barra
// vera e ai testi che l'utente legge.

test('la lista dei tasti già presi non si stacca dalla barra dei menu', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;

  // Un role senza acceleratore scritto si porta quello di Electron (menu-item-roles), e su Mac
  // il menu Aiuto si apre con Cmd+?: senza questa tabella quei tasti erano invisibili (#545).
  const TASTO_DEL_ROLE_SU_MAC = {
    cut: 'Ctrl+X', copy: 'Ctrl+C', paste: 'Ctrl+V', pasteandmatchstyle: 'Ctrl+Alt+Shift+V',
    selectall: 'Ctrl+A', undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', minimize: 'Ctrl+M', close: 'Ctrl+W',
    quit: 'Ctrl+Q', hide: 'Ctrl+H', hideothers: 'Ctrl+Alt+H', help: 'Ctrl+?',
    about: '', services: '', unhide: '', zoom: '', front: '', window: '',
  };
  const ignoti = vociDellaBarra('darwin')
    .filter((v) => v.role && !v.accelerator && !(String(v.role).toLowerCase() in TASTO_DEL_ROLE_SU_MAC))
    .map((v) => v.role);
  assert.deepEqual(ignoti, [], 'role nuovo nella barra: scrivi qui sopra il tasto che Electron gli dà su Mac');

  // Una voce che scrive il tasto senza registrarlo (registerAccelerator: false) non se lo prende.
  const scoperti = vociDellaBarra('darwin')
    .filter((v) => v.registerAccelerator !== false)
    .map((v) => v.accelerator || (v.role && TASTO_DEL_ROLE_SU_MAC[String(v.role).toLowerCase()]))
    .filter(Boolean)
    // "CommandOrControl" è come lo scrive Electron; la regola parla in Ctrl.
    .map((a) => a.replace(/CommandOrControl/g, 'Ctrl'))
    .filter((a) => !T.riservato(a, 'darwin'));
  assert.deepEqual(scoperti, [],
    'su Mac la barra si prende questi tasti, ma chi fa scegliere una scorciatoia all\'utente non lo sa:\n'
    + scoperti.join('\n'));
});

test('nessuno può assegnarsi un tasto che Filo si prende prima', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;

  // Ovunque: i tasti della shell del browser e il salto di scheda.
  for (const accel of ['Ctrl+W', 'Ctrl+T', 'Ctrl+R', 'Ctrl+L']) {
    assert.equal(T.riservato(accel, 'win32'), true, `${accel} non arriva a una pagina, ma risulta libero`);
    assert.equal(T.riservato(accel, 'darwin'), true, `${accel} non arriva a una pagina, ma risulta libero`);
  }
  assert.equal(T.riservato('Alt+3', 'win32'), true);
  assert.equal(T.riservato('Cmd+3', 'darwin'), true);
  // Su Mac in più tutta la barra dei menu, compreso lo zoom.
  assert.equal(T.riservato('Cmd+0', 'darwin'), true);
  assert.equal(T.riservato('Cmd+Z', 'darwin'), true);
  assert.equal(T.riservato('Cmd+Shift+Z', 'darwin'), true);
  // Su Windows lo zoom NON passa dalla barra: quel tasto arriva alla pagina.
  assert.equal(T.riservato('Ctrl+0', 'win32'), false);
  // Spiega, Traduci, Salva e Aiuto: Filo se li prende prima della pagina.
  assert.equal(T.riservato('Alt+E', 'win32'), true);
  assert.equal(T.riservato('Ctrl+Alt+E', 'darwin'), true);
  // E una combinazione libera resta libera, altrimenti non se ne può usare più
  // nessuna.
  for (const accel of ['Ctrl+Shift+1', 'Ctrl+Shift+J', 'Alt+Shift+P']) {
    assert.equal(T.riservato(accel, 'win32'), false, `${accel} dovrebbe essere assegnabile`);
    assert.equal(T.riservato(accel, 'darwin'), false, `${accel} dovrebbe essere assegnabile`);
  }

  // E l'Editor, che è l'unico posto dove l'utente si assegna una scorciatoia,
  // deve chiedere qui invece di accettarla e non farla partire mai.
  assert.match(readFileSync(join(ROOT, 'src', 'pages', 'editor', 'editor.js'), 'utf8'), /\.rifiutoScritta\(/,
    'l\'Editor salva ancora scorciatoie che non arriveranno mai al modulo');
});

test('lo schermo intero ha il tasto di ogni sistema, e chi sceglie una scorciatoia lo trova preso (#858)', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  // F11 su Windows, Control+Cmd+F su Mac: due tasti diversi, non una riscrittura.
  assert.equal(T.etichettaSchermoIntero('win32'), 'F11');
  assert.equal(T.etichettaSchermoIntero('darwin'), 'Ctrl+Cmd+F');
  assert.equal(T.riservato('F11', 'win32'), true, 'F11 lo prende Filo: un modulo dell\'Editor non partirebbe mai');
  for (const scritta of ['Ctrl+Cmd+F', 'Control+Command+F', 'Cmd+Ctrl+F', 'ctrl + cmd + f']) {
    assert.equal(T.riservato(scritta, 'darwin'), true, `${scritta} su Mac è lo schermo intero`);
  }
  assert.equal(T.rifiutoScritta('Ctrl+Cmd+F', 'darwin')?.cosa, 'mette e toglie lo schermo intero');
  // Cmd tratta come Ctrl non deve inghiottire il Control: Cmd+F resta libero, e su Mac F11 è del sistema.
  for (const libera of ['Cmd+F', 'Ctrl+F', 'F11']) {
    assert.equal(T.riservato(libera, 'darwin'), false, `${libera} su Mac non è lo schermo intero`);
  }
  assert.equal(T.riservato('Ctrl+Cmd+F', 'win32'), false);
  // Il nome scritto su Mac tiene i due tasti, invece di diventare «Cmd+F».
  assert.equal(T.etichetta('Ctrl+Cmd+F', 'darwin'), 'Ctrl+Cmd+F');
  assert.equal(T.etichettaScritta('Control+Command+F', 'darwin'), 'Ctrl+Cmd+F');

  // Il tasto che parte è quello che si legge, nelle due forme dell'evento (DOM e before-input-event).
  const premi = (mods, code, key) => ({ type: 'keyDown', code, key, ...mods });
  assert.equal(T.comandoSchermoIntero(premi({ control: true, meta: true }, 'KeyF', 'f'), 'darwin'), true);
  assert.equal(T.comandoSchermoIntero(premi({ ctrlKey: true, metaKey: true }, 'KeyF', 'f'), 'darwin'), true);
  assert.equal(T.comandoSchermoIntero(premi({ meta: true }, 'KeyF', 'f'), 'darwin'), false, 'Cmd+F è la ricerca');
  assert.equal(T.comandoSchermoIntero(premi({ control: true }, 'KeyF', 'f'), 'darwin'), false);
  assert.equal(T.comandoSchermoIntero(premi({}, 'F11', 'F11'), 'darwin'), false);
  assert.equal(T.comandoSchermoIntero(premi({}, 'F11', 'F11'), 'win32'), true);
  assert.equal(T.comandoSchermoIntero(premi({ control: true, meta: true }, 'KeyF', 'f'), 'win32'), false);

  // Una scorciatoia di un modulo con Control e Cmd insieme parte con tutti e due, non con Cmd soltanto.
  assert.equal(T.combacia({ ctrlKey: true, metaKey: true, code: 'KeyG', key: 'g' }, 'Ctrl+Cmd+G'), true);
  assert.equal(T.combacia({ metaKey: true, code: 'KeyG', key: 'g' }, 'Ctrl+Cmd+G'), false);
  assert.equal(T.combacia({ ctrlKey: true, metaKey: true, code: 'KeyG', key: 'g' }, 'Cmd+G'), false);
  assert.equal(T.combacia({ metaKey: true, code: 'KeyG', key: 'g' }, 'Cmd+G'), true);

  // La barra dei menu mostra il tasto del sistema su cui gira.
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const voce = (p) => template(p).flatMap((m) => m.submenu || []).find((v) => v.label === 'Schermo intero');
  assert.equal(voce('darwin').accelerator, 'Ctrl+Cmd+F');
  assert.equal(voce('win32').accelerator, 'F11');
  assert.equal(voce('win32').registerAccelerator, false, 'su Windows il tasto lo ascolta Filo, non la barra invisibile');

  // E lo dicono, con il tasto di ogni sistema, il manifesto e l'elenco delle scorciatoie di Opzioni → Altro.
  require(join(ROOT, 'src', 'shared', 'capabilities.js'));
  const testo = globalThis.SN_CAPABILITIES.get('fullscreen').invoke;
  for (const forma of ['F11', 'Ctrl+Cmd+F']) assert.ok(testo.includes(forma), `il manifesto non dice ${forma}`);
  assert.match(readFileSync(join(ROOT, 'src', 'pages', 'options', 'altro.js'), 'utf8'), /etichettaSchermoIntero\(\)/);
});

test('quello che si legge sul salto di scheda è quello che succede', () => {
  // Il nome, la descrizione e il comportamento del salto di scheda devono dire
  // la stessa cosa sullo stesso sistema. È dividerli che ha fatto scrivere in
  // due elenchi "Cmd+0 = decima scheda" mentre su Mac Cmd+0 era lo zoom.
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;

  assert.match(T.descrizioneSaltoScheda('win32'), /0/);
  assert.match(T.descrizioneSaltoScheda('darwin'), /9/);
  assert.ok(!/0 = la decima/.test(T.descrizioneSaltoScheda('darwin')),
    'su Mac la descrizione promette ancora la decima scheda con lo zero');

  // L'elenco delle scorciatoie nelle Opzioni deve chiedere la descrizione alla
  // regola, non scriversela in casa.
  const altro = readFileSync(join(ROOT, 'src', 'pages', 'options', 'altro.js'), 'utf8');
  assert.match(altro, /descrizioneSaltoScheda/,
    'l\'elenco delle scorciatoie descrive il salto di scheda per conto suo: tornerà a mentire su Mac');

  // Il manifesto delle capacità è un file solo per tutti i sistemi: lì la
  // differenza va scritta, e deve nominare il tasto giusto.
  require(join(ROOT, 'src', 'shared', 'capabilities.js'));
  const cap = globalThis.SN_CAPABILITIES.CAPABILITIES.find((c) => c.id === 'switch-tab-by-number');
  assert.ok(cap, 'sparita la capacità del salto di scheda');
  assert.match(cap.invoke, /Cmd\+9/,
    'il manifesto non dice come si arriva all\'ultima scheda su Mac');
  assert.ok(!/Cmd\+0/.test(cap.invoke) || /100%/.test(cap.invoke),
    'il manifesto promette ancora una scheda su Cmd+0, che su Mac è lo zoom');
});

// ── Il collegamento d'invito filo:// (#651) ─────────────────────────────────
// Su Windows e Linux l'indirizzo arriva fra gli ARGOMENTI (primo avvio e
// `second-instance`); su Mac non ci arriva mai: lo consegna l'evento
// `open-url`, e può arrivare prima che l'app sia pronta. Un ramo solo dei due
// vuol dire che su una delle due piattaforme il link non fa niente, in
// silenzio — e nessuno se ne accorge senza quella piattaforma sotto mano.
test('il collegamento d\'invito arriva da tutte e due le strade: argomenti e open-url', () => {
  const main = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /app\.on\(\s*'open-url'/,
    'su Mac un link filo:// arriva solo con open-url: senza questo, chi apre l\'invito su Mac non vede succedere niente');
  assert.match(main, /app\.on\(\s*'second-instance'\s*,\s*\(\s*[^)]*,\s*argv/,
    'su Windows e Linux il link arriva negli argomenti della seconda istanza: `second-instance` deve riceverli');
  assert.match(main, /apriInvitoDaArgv\(\s*process\.argv\s*\)/,
    'e all\'avvio a freddo l\'indirizzo sta negli argomenti del processo');
  assert.match(main, /setAsDefaultProtocolClient\(\s*'filo'/,
    'senza dichiararsi al sistema, filo:// non arriva a Filo su nessuna piattaforma');

  // La ricetta del pacchetto: su Mac il protocollo vive nell'Info.plist, e lo
  // scrive electron-builder solo se `protocols` è dichiarato.
  const protocolli = (pkg.build && pkg.build.protocols) || [];
  const filo = protocolli.find((p) => Array.isArray(p.schemes) && p.schemes.includes('filo'));
  assert.ok(filo, 'senza build.protocols il .dmg non dichiara filo:// e su Mac il link non apre Filo');
});

test('un filo:// che arriva da fuori si legge cercando il prefisso, mai per posizione', () => {
  const main = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  // In sviluppo il secondo argomento è «.», nei test «.» è l'ultimo: chi
  // prende l'argomento per indice trova il link solo per caso. L'unico indice
  // ammesso è quello della dichiarazione al sistema in sviluppo, dove
  // argv[1] è il percorso del progetto e non un indirizzo.
  const perIndice = main.match(/argv\s*\[\s*\d+\s*\]/g) || [];
  assert.deepEqual(perIndice, ['argv[1]'],
    'l\'indirizzo si cerca fra gli argomenti (inviteCodeFromArgv), non si prende per indice');
  assert.match(main, /setAsDefaultProtocolClient\('filo', process\.execPath, \[path\.resolve\(process\.argv\[1\]\)\]\)/,
    'l\'unico argomento preso per indice è il percorso del progetto in sviluppo');
  assert.match(main, /apriInvitoDaArgv[\s\S]{0,200}filoUrlFromArgv/,
    'gli argomenti si leggono con la funzione che li scandisce tutti');
  require('../../src/shared/wallet.js');
  const W = globalThis.SN_WALLET;
  assert.equal(W.filoUrlFromArgv(['electron.exe', '.', 'filo://invito/ABCDEFGH']), 'filo://invito/ABCDEFGH');
  // Registrato come gestore, il sistema consegna QUALUNQUE filo://: una
  // pagina interna messa in un link da un sito qualsiasi non deve aprirsi.
  assert.equal(W.inviteCodeFromDeepLink('filo://credits/credits.html'), null);
});

// ── Batteria, rete e Bluetooth (#873) ────────────────────────────────────────

test('su Mac batteria, rete e Bluetooth si leggono senza chiedere permessi', async () => {
  const L = require(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'));
  const sorgente = readFileSync(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'), 'utf8');
  const mac = sorgente.slice(sorgente.indexOf('async function leggiMac'), sorgente.indexOf('// ── Windows'));
  // system_profiler e CoreBluetooth toccano il Bluetooth, che su macOS chiede il permesso a chi li lancia.
  assert.ok(!/system_profiler|blueutil|CoreBluetooth|airport\b/.test(mac));
  const chiesti = [];
  await L.leggiMac(async (file) => { chiesti.push(file); return null; });
  assert.deepEqual(chiesti.filter((f) => /powershell|cmd|bash|sh$/i.test(f)), [], 'su Mac non si lancia una shell');
  // Il volume da osascript e la radio del Wi-Fi da networksetup (#874): leggono e basta, senza permessi.
  assert.deepEqual(new Set(chiesti), new Set(['pmset', 'route', 'defaults', 'osascript', 'networksetup']));
  assert.ok(!/set volume|-setairport/.test(mac), 'il lettore non cambia niente');
});

// ── Volume, Bluetooth e Wi-Fi a comando (#874) ───────────────────────────────

test('su Mac il volume va con osascript, il Wi-Fi con networksetup, il Bluetooth con blueutil anche fuori dal PATH', () => {
  const C = require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));
  for (const [comando, script] of Object.entries(C.SCRIPT.darwin)) {
    assert.ok(!/\bsudo\b|powershell|nmcli|bluetoothctl|wpctl|pactl/i.test(script), `darwin/${comando}: programma di un altro sistema o con privilegi`);
  }
  assert.match(C.SCRIPT.darwin.volume, /osascript <<'FINE_APPLESCRIPT'/, 'l\'AppleScript non passa dalla shell: niente espansioni');
  assert.match(C.SCRIPT.darwin.volume, /system attribute "FILO_SIS_LIVELLO"/, 'il livello lo legge AppleScript dall\'ambiente');
  // Un'app aperta dal Finder ha il PATH di sistema: Homebrew non c'è, e blueutil si cerca dove lo mette lui.
  for (const c of ['radio', 'bt-elenco', 'bt-collega']) {
    assert.match(C.SCRIPT.darwin[c], /\/opt\/homebrew\/bin\/blueutil/);
    assert.match(C.SCRIPT.darwin[c], /\/usr\/local\/bin\/blueutil/);
  }
  assert.match(C.SCRIPT.darwin.radio, /networksetup -listallhardwareports/, 'il Wi-Fi non è sempre en0');
});

test('su Mac Filo dice perché usa il Bluetooth: senza la frase, macOS chiude blueutil al primo comando', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const frase = pkg.build && pkg.build.mac && pkg.build.mac.extendInfo && pkg.build.mac.extendInfo.NSBluetoothAlwaysUsageDescription;
  assert.ok(typeof frase === 'string' && /Bluetooth/.test(frase), 'manca NSBluetoothAlwaysUsageDescription in build.mac.extendInfo');
});

// La ricerca nei documenti (#947) elenca Documenti, Scrivania e Download: macOS chiede il permesso per ognuna, e senza
// la frase la richiesta non dice perché (e si nega più spesso). Un rifiuto lo gestisce la ricerca, che lo dice.
test('su Mac Filo dice perché legge Documenti, Scrivania e Download', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const info = (pkg.build && pkg.build.mac && pkg.build.mac.extendInfo) || {};
  for (const k of ['NSDocumentsFolderUsageDescription', 'NSDesktopFolderUsageDescription', 'NSDownloadsFolderUsageDescription']) {
    assert.ok(typeof info[k] === 'string' && /documenti/i.test(info[k]), `manca ${k} in build.mac.extendInfo`);
  }
});

// Le icone della Scrivania (#1617) le sposta il Finder, comandato da osascript: senza la frase macOS nega gli Apple
// Events senza chiedere, e l'utente non trova Filo da accendere in Privacy → Automazione.
test('su Mac Filo dice perché comanda il Finder', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const info = (pkg.build && pkg.build.mac && pkg.build.mac.extendInfo) || {};
  assert.ok(typeof info.NSAppleEventsUsageDescription === 'string' && /Finder/.test(info.NSAppleEventsUsageDescription),
    'manca NSAppleEventsUsageDescription in build.mac.extendInfo');
});

// Su Mac chiudere l'ultima finestra NON spegne Filo: resta nel Dock. Suono e
// pulsante che ferma vivono in una finestra, quindi senza garantirne una il
// timer scade vivo e muto e la notifica non porta da nessuna parte. È il caso
// che una macchina Windows non vede mai (lì l'ultima finestra chiusa spegne).
test('una scadenza che suona si fa garantire una finestra che la vede', () => {
  const watcher = stripComments(readFileSync(join(ROOT, 'src', 'main', 'services', 'alarmWatcher.js'), 'utf8'));
  assert.match(
    watcher, /assicuraFinestraNormale/,
    'il watcher delle scadenze deve garantire una finestra normale mentre qualcosa suona',
  );
  assert.doesNotMatch(
    watcher, /getAllWindows\(\)\.find\(\(w\) => !w\.isDestroyed\(\)\)/,
    'la finestra da mostrare non si pesca a caso: una incognito quella scadenza non la vede',
  );
  const window = stripComments(readFileSync(join(ROOT, 'src', 'main', 'window.js'), 'utf8'));
  assert.match(
    window, /function assicuraFinestraNormale/,
    'la garanzia vive in un posto solo, accanto a chi le finestre le crea',
  );
});

// #778 — guardare le finestre delle altre app vuole il permesso «Registrazione schermo»: senza, macOS dà immagini nere.
// Filo lo dice e apre il pannello giusto, e le sue finestre le fotografa da sé, senza permesso.
test('su Mac guardare lo schermo senza permesso apre il pannello giusto invece di dare un\'immagine nera', async () => {
  const Schermo = require(join(ROOT, 'src', 'main', 'services', 'schermo.js'));
  const C = require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));
  assert.match(C.uriImpostazioni(Schermo.PANNELLO_MAC), /^x-apple\.systempreferences:com\.apple\.preference\.security\?Privacy_ScreenCapture$/);
  const conti = { fonti: 0, pannello: 0 };
  const S = Schermo.crea({
    sistema: {
      piattaforma: () => 'darwin', wayland: () => false, permessoMac: () => 'denied',
      chiediPermessoMac: async () => {}, apriPannello: async () => { conti.pannello += 1; },
      fonti: async () => { conti.fonti += 1; return []; },
      finestreFilo: () => [], maniglieFilo: () => [], schermi: () => ({}), delicata: async () => '',
    },
  });
  const r = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Word' }, { settings: { schermo: { guarda: true } }, chiave: 't' });
  assert.equal(r.esito.output.permesso, 'mac');
  assert.equal(conti.pannello, 1);
  assert.equal(conti.fonti, 0, 'senza permesso non si chiede la cattura al sistema');
});

// #1435 — su Mac un file aperto con Filo arriva con `open-file`, anche prima che l'app sia pronta, mai fra gli
// argomenti: senza l'ascolto in cima a main.js il doppio clic su un .py aprirebbe Filo a mani vuote.
test('su Mac i file dati a Filo dal Finder arrivano con open-file, ascoltato prima di whenReady', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  const ascolto = src.indexOf("app.on('open-file'");
  assert.ok(ascolto > 0, 'manca app.on(\'open-file\')');
  assert.ok(ascolto < src.indexOf('app.whenReady()'), 'open-file va ascoltato prima di whenReady');
});

// #1982 — la tastiera su schermo si apre con Cmd+Shift+K su Mac: il tasto lo riconosce col Cmd, il nome lo dice, e la
// barra dei menu (che su Mac vede i tasti per prima) ha la voce che fa la stessa cosa.
test('su Mac la tastiera su schermo risponde a Cmd+Shift+K, e la barra dei menu la apre', () => {
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  assert.ok(T.comandoTastiera({ metaKey: true, shiftKey: true, code: 'KeyK', key: 'K' }));
  assert.ok(T.comandoTastiera({ meta: true, shift: true, code: 'KeyK', key: 'K' }), 'la forma di before-input-event');
  assert.equal(T.etichettaTastiera('darwin'), T.etichetta('Ctrl+Shift+K', 'darwin'));
  assert.doesNotMatch(T.etichettaTastiera('darwin'), /Ctrl/);
  assert.ok(T.riservato(T.ACCEL_TASTIERA, 'darwin'), 'nessuno può assegnarsi il tasto che apre la tastiera');
  const voce = vociDellaBarra('darwin').find((v) => v.label === 'Tastiera su schermo');
  assert.ok(voce && typeof voce.click === 'function', 'manca la voce «Tastiera su schermo» nella barra del Mac');
  assert.equal(voce.accelerator.replace('CommandOrControl', 'Ctrl'), T.ACCEL_TASTIERA);
  assert.notEqual(voce.registerAccelerator, false, 'su Mac la barra deve registrare il tasto, o se lo tiene lei');
});
