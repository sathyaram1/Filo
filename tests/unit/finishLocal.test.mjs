// Chiusura di un lavoro locale — SPEC-RIDISEGNO-MAX.md §10
//
// Logica pura di `scripts/finish-local.mjs`. Tre cose:
//
//   · quali spec mirati lanciare per le aree toccate;
//   · la SENTINELLA sul fatto che questa macchina non scrive più sul ramo
//     principale. Da quando la fusione la fa il server, una riga che rimettesse
//     qui un `push origin main` (o un passaggio sul ramo principale per fondere
//     in locale) riaprirebbe esattamente il buco che la spec chiude — e nessun
//     test di comportamento se ne accorgerebbe, perché il lavoro arriverebbe su
//     main lo stesso.
//   · la DESTINAZIONE della spedizione. Le guardie qui sopra validano il NOME
//     del ramo di partenza; la destinazione, con `git push origin <ramo>`, la
//     sceglie la configurazione locale di git — che è un file non versionato.
//     Il test comportamentale qui sotto avvelena quella configurazione in un
//     repo usa-e-getta e pretende che il ramo principale non si muova.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { specsForChangedFiles, PROVE_DI_CHI_DECIDE, isProtectedBranch, pushArgs, resolveDiffBase, behindMainStop, behindMainNota, lottiPerRigaDiComando } from '../../scripts/finish-local.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SORGENTE = readFileSync(resolve(ROOT, 'scripts', 'finish-local.mjs'), 'utf8');

describe('quali spec lanciare', () => {
  test('una pagina toccata porta con sé il suo spec', () => {
    assert.deepEqual(specsForChangedFiles(['src/pages/manage/manage.js']), ['tests/manage']);
  });

  test('uno spec modificato a mano viene incluso così com’è', () => {
    assert.deepEqual(specsForChangedFiles(['tests/editor-chat.spec.mjs']), ['tests/editor-chat']);
  });

  test('una prova di un giro toccata NON entra nei controlli: si lancia per numero', () => {
    assert.deepEqual(specsForChangedFiles(['tests/verifica/514/verify-514-g6.spec.mjs']), [],
      'un ramo che ne sposta o ne ritocca qualcuna trascinerebbe centinaia di casi di giri passati');
  });

  test('niente duplicati quando più file portano allo stesso spec', () => {
    const out = specsForChangedFiles(['src/pages/manage/manage.js', 'src/pages/manage/manage.html']);
    assert.deepEqual(out, ['tests/manage']);
  });

  test('i file fuori dall’app non tirano dentro spec a caso', () => {
    assert.deepEqual(specsForChangedFiles(['README.md', 'scripts/dispatch.mjs', '.gitignore']), []);
  });

  test('lista vuota o non valida non esplode', () => {
    assert.deepEqual(specsForChangedFiles([]), []);
    assert.deepEqual(specsForChangedFiles(null), []);
  });

  // Gli spec portano il nome di una funzionalità (`tab-archive`), non del
  // modulo (`tabs`): col solo nome intero 12 file sorgente su 254 trovavano
  // uno spec, e toccare le opzioni non lanciava nessun `options-*` (giro 3 di
  // suite-locale).
  describe('con l’elenco degli spec tracciati si prendono anche quelli dell’area (nome-trattino)', () => {
    const tracked = [
      'tests/options.spec.mjs',
      'tests/options-default-models.spec.mjs',
      'tests/options-model-chain.spec.mjs',
      'tests/optionsx.spec.mjs',
      'tests/tab-archive.spec.mjs',
      'tests/tabs-bar.spec.mjs',
      'tests/table-view.spec.mjs',
      'tests/verifica/locale-suite-locale/giro1-x.spec.mjs',
      'tests/editor-chat.spec.mjs',
      'tests/adblock.spec.mjs',
      'tests/downloads-page.spec.mjs',
      'tests/download-image.spec.mjs',
      'tests/geo-block-rules.spec.mjs',
      'tests/popup-pose.spec.mjs',
    ];

    // Giro 4 di suite-locale: le regole per cartella saltavano i servizi che
    // stanno direttamente in src/main/services, gli stili, i preload e lo shim:
    // 19 dei 39 servizi non lanciavano niente pur avendo uno spec col loro nome.
    test('un servizio senza cartella sua trova lo spec col suo stesso nome e la sua famiglia', () => {
      assert.ok(specsForChangedFiles(['src/main/services/adblock.js'], tracked).includes('tests/adblock'));
      const out = specsForChangedFiles(['src/main/services/downloads.js'], tracked);
      assert.deepEqual(out.sort(), ['tests/download-image', 'tests/downloads-page']);
      const geo = specsForChangedFiles(['src/main/services/geoBlock.js'], tracked);
      assert.deepEqual(geo, ['tests/geo-block-rules']);
    });

    test('uno stile, un preload o lo shim valgono come area col nome del file', () => {
      assert.deepEqual(specsForChangedFiles(['src/styles/popup.css'], tracked), ['tests/popup-pose']);
      assert.deepEqual(specsForChangedFiles(['src/preload/popup-preload.js'], tracked), ['tests/popup-pose']);
      assert.deepEqual(specsForChangedFiles(['src/main/shim/tabs-shim.js'], tracked).sort(), ['tests/tab-archive', 'tests/tabs-bar']);
    });

    test('una pagina toccata porta i suoi spec per prefisso, e niente di simile per caso', () => {
      const out = specsForChangedFiles(['src/pages/options/options.js'], tracked);
      assert.deepEqual(out.sort(), ['tests/options', 'tests/options-default-models', 'tests/options-model-chain']);
    });

    test('un modulo al plurale trova gli spec al singolare (tabs → tab-*), non i falsi amici (table-*)', () => {
      const out = specsForChangedFiles(['src/main/tabs.js'], tracked);
      assert.deepEqual(out.sort(), ['tests/tab-archive', 'tests/tabs-bar']);
    });

    test('un handler ha un nome suo e vale come area', () => {
      const out = specsForChangedFiles(['src/main/services/handlers/editor.js'], tracked);
      assert.ok(out.includes('tests/editor-chat'), out.join(','));
    });

    // #600.1: il costo di «dimentica» cambiò nel registro (#872) e lo spec dell'autonomia arrivò rosso su main.
    test('il registro dei costi delle azioni porta lo spec dell’autonomia, che ne prova le conseguenze', () => {
      const conAutonomia = [...tracked, 'tests/autonomia.spec.mjs'];
      assert.ok(specsForChangedFiles(['src/shared/actionLevels.js'], conAutonomia).includes('tests/autonomia'));
      assert.ok(!specsForChangedFiles(['src/shared/actionLevels.js'], tracked).includes('tests/autonomia'),
        'con l’elenco non si inventa uno spec che non c’è');
      assert.deepEqual(specsForChangedFiles(['src/shared/constructor.js', 'src/shared/toString.js'], conAutonomia), []);
    });

    // #600.2, #600.3 e #600.4: chi decide se un'azione parte, chiede o è rifiutata (livelli, classificatore dei
    // comandi, freno sui collegamenti), e chi applica quella decisione, non portava nessuna prova nell'app. Un file
    // nuovo che la prende o la applica fa rosso qui finché non entra nella mappa; uno che ne prende più d'una porta
    // l'unione dei gruppi, quindi si controlla che il gruppo ci sia, non che sia l'unico.
    const sorgenti = (dir) => readdirSync(resolve(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? sorgenti(`${dir}/${d.name}`) : d.name.endsWith('.js') ? [`${dir}/${d.name}`] : []);
    const chiDecideLancia = (prove, sicuri, decide) => {
      const veri = readdirSync(resolve(ROOT, 'tests')).filter((f) => f.endsWith('.spec.mjs')).map((f) => `tests/${f}`);
      const decidono = sorgenti('src').filter((f) => decide(f, readFileSync(resolve(ROOT, f), 'utf8')));
      for (const s of sicuri) assert.ok(decidono.includes(s), `${s} non riconosciuto fra: ${decidono.join(',')}`);
      const mappati = [...PROVE_DI_CHI_DECIDE].filter(([, p]) => prove.every((x) => p.includes(x))).map(([f]) => f);
      for (const f of new Set([...decidono, ...mappati])) {
        assert.ok(existsSync(resolve(ROOT, f)), `${f} non c’è più: la mappa punta a un file che non esiste`);
        const gruppi = PROVE_DI_CHI_DECIDE.get(f) || [];
        for (const p of prove) assert.ok(gruppi.includes(p), `${f} manca nella mappa con ${p}`);
        const out = specsForChangedFiles([f], veri);
        for (const p of gruppi) assert.ok(out.includes(`tests/${p}`), `${f} → ${out.join(',')}: manca ${p}`);
        // Un gemello fuori mappa dà quello che il file porta per nome: la mappa aggiunge solo nomi esatti.
        const perNome = new Set(specsForChangedFiles([f.replace(/\.js$/, '.cjs')], veri));
        assert.deepEqual(out.filter((s) => !perNome.has(s)).sort(),
          gruppi.map((p) => `tests/${p}`).filter((s) => !perNome.has(s)).sort(), 'il nome esatto, non la famiglia filo-*');
      }
    };

    test('chi decide se un’azione parte, chiede o è rifiutata porta le prove dell’autonomia, sui file veri', () => {
      chiDecideLancia(['autonomia', 'filo-action-levels'], ['src/main/services/autonomiaFonti.js'],
        (f, s) => f !== 'src/shared/autonomia.js' && s.includes('SN_AUTONOMIA') && /\.decide(?:Dettaglio)?\(/.test(s));
    });

    // Il livello di un comando lo calcola il classificatore, ma lo applicano anche il registro dei costi e il punto che
    // giudica un comando scritto a mano nella home.
    test('chi decide il livello di un comando del terminale porta le prove del terminale, sui file veri', () => {
      chiDecideLancia(['filo-terminal-command', 'terminale-a-mano', 'terminale-sovrascrive'],
        ['src/shared/cmdSovrascritture.js', 'src/shared/actionLevels.js', 'src/main/services/autonomiaFonti.js'],
        (f, s) => /global\.SN_CMD_(?:CLASSIFY\s*=|PARTI\b)/.test(s)
          || (s.includes('SN_CMD_CLASSIFY') && /\.classify(?:Detail)?\(/.test(s)));
    });

    // Il verdetto lo calcola urlExfil; lo applicano la porta che chiude a guasto e chiede l'OK al clic, e chi la chiama
    // prima di lasciar uscire qualcosa (cookies.js ha un suo controllaUscita, che non c'entra).
    test('chi decide il freno sui collegamenti che portano fuori i dati porta le prove dell’esfiltrazione, sui file veri', () => {
      chiDecideLancia(['filo-naviga-exfil', 'uscite-segreti', 'uscite-verdetti'],
        ['src/main/services/porteUscita.js', 'src/main/services/verdettiUscite.js', 'src/main/services/handlers.js'],
        (f, s) => /global\.SN_URL_EXFIL\s*=|\.valutaUscita\(|\bfunction chiudiAGuasto\(|require\('\.\/verdettiUscite'\)/.test(s)
          || (/\bcontrollaUscita\(/.test(s) && /contaUscite\(|require\('\.\/porteUscita'\)/.test(s)));
    });

    // #3012: lo spec nomina la funzione, al singolare e dopo un'altra parola (`cookies-riquadro-rotto`); il servizio
    // `riquadriRotti.js` sceglieva 15 spec di altre aree e non lui.
    test('un nome composto si trova anche dentro il nome dello spec e al singolare, solo a parole intere', () => {
      const conRiquadri = [...tracked, 'tests/cookies-riquadro-rotto.spec.mjs', 'tests/cookies-riquadro-rottame.spec.mjs',
        'tests/riquadro-toccato.spec.mjs', 'tests/chat-tab-archive.spec.mjs', 'tests/guida-geo-block.spec.mjs'];
      for (const f of ['src/main/services/riquadriRotti.js', 'src/main/services/riquadriRottiRegole.js', 'src/content/riquadroRotto.js']) {
        const out = specsForChangedFiles([f], conRiquadri);
        assert.ok(out.includes('tests/cookies-riquadro-rotto'), `${f} → ${out.join(',')}`);
        assert.ok(!out.includes('tests/cookies-riquadro-rottame'), `${f}: «rottame» non è «rotto»`);
      }
      assert.ok(!specsForChangedFiles(['src/main/services/riquadriRotti.js'], conRiquadri).includes('tests/riquadro-toccato'),
        'una parola sola al singolare non diventa un’area: porterebbe tutta la famiglia riquadro-*');
      assert.ok(!specsForChangedFiles(['src/main/tabs.js'], conRiquadri).includes('tests/chat-tab-archive'),
        'un nome di una parola si cerca solo in testa');
      assert.ok(specsForChangedFiles(['src/main/services/geoBlock.js'], conRiquadri).includes('tests/guida-geo-block'));
    });

    test('sui file veri, il servizio dei riquadri rotti porta lo spec che lo prova', () => {
      const veri = readdirSync(resolve(ROOT, 'tests')).filter((f) => f.endsWith('.spec.mjs')).map((f) => `tests/${f}`);
      assert.ok(veri.includes('tests/cookies-riquadro-rotto.spec.mjs'), 'lo spec non c’è più: aggiorna la prova');
      assert.ok(specsForChangedFiles(['src/main/services/riquadriRotti.js'], veri).includes('tests/cookies-riquadro-rotto'));
    });

    // #3012.1: la ricerca girata al contrario, un modulo al singolare e lo spec al plurale.
    test('sui file veri, un modulo dal nome composto al singolare porta lo spec che lo nomina al plurale', () => {
      const veri = readdirSync(resolve(ROOT, 'tests')).filter((f) => f.endsWith('.spec.mjs')).map((f) => `tests/${f}`);
      for (const [f, spec] of [['src/main/services/chiamateModello.js', 'tests/chat-chiamate-modelli'],
        ['src/shared/tabColor.js', 'tests/tab-colors'],
        ['src/shared/deckImportExport.js', 'tests/audit-decks-import-header-count']]) {
        assert.ok(veri.includes(`${spec}.spec.mjs`) && existsSync(resolve(ROOT, f)), `${f} o ${spec} non c’è più: aggiorna la prova`);
        assert.ok(specsForChangedFiles([f], veri).includes(spec), `${f} → ${specsForChangedFiles([f], veri).join(',')}`);
      }
    });

    test('ogni plurale italiano e inglese vale nei due versi: modulo al plurale e spec al singolare, e il contrario', () => {
      const coppie = [
        ['blocchiRegole', 'bloccoRegola', 'chi, e femminile'],
        ['laghiSalati', 'lagoSalato', 'ghi'],
        ['bancheDati', 'bancaDato', 'che'],
        ['righeLunghe', 'rigaLunga', 'ghe'],
        ['pagineSalvate', 'paginaSalvata', 'femminile in e'],
        ['tabColors', 'tabColor', 'inglese in s'],
      ];
      const kebab = (n) => n.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
      const elenco = [...tracked, ...coppie.flatMap(([pl, sg]) => [`tests/zz-${kebab(pl)}.spec.mjs`, `tests/zz-${kebab(sg)}-x.spec.mjs`])];
      for (const [plurale, singolare, forma] of coppie) {
        assert.ok(specsForChangedFiles([`src/shared/${plurale}.js`], elenco).includes(`tests/zz-${kebab(singolare)}-x`),
          `${forma}: ${plurale} non trova lo spec al singolare`);
        assert.ok(specsForChangedFiles([`src/shared/${singolare}.js`], elenco).includes(`tests/zz-${kebab(plurale)}`),
          `${forma}: ${singolare} non trova lo spec al plurale`);
      }
      assert.ok(!specsForChangedFiles(['src/shared/laghiSalati.js'], elenco).includes('tests/zz-righe-lunghe'));
    });

    test('un nome composto conta per le sue prime due parole, che devono essere di almeno tre lettere', () => {
      const elenco = [...tracked, 'tests/cookies-riquadro-rotto.spec.mjs', 'tests/cerca-tab-di-sessione.spec.mjs',
        'tests/chat-to-do.spec.mjs'];
      assert.ok(specsForChangedFiles(['src/main/services/riquadriRottiRegoleNuoveCopie.js'], elenco)
        .includes('tests/cookies-riquadro-rotto'), 'un nome lungo trova lo spec che ne nomina l’inizio');
      assert.ok(!specsForChangedFiles(['src/shared/tabsDiProva.js'], elenco).includes('tests/cerca-tab-di-sessione'),
        '«di» non rende specifico «tabs»: porterebbe gli spec di altre funzioni');
      assert.ok(!specsForChangedFiles(['src/shared/toDoList.js'], elenco).includes('tests/chat-to-do'));
    });

    test('le prove dei giri (tests/verifica) non entrano per prefisso, e con l’elenco non si inventano nomi', () => {
      assert.deepEqual(specsForChangedFiles(['src/pages/giro1/giro1.js'], tracked), []);
    });

    test('senza l’elenco il comportamento resta quello di prima', () => {
      assert.deepEqual(specsForChangedFiles(['src/pages/options/options.js']), ['tests/options']);
    });

    test('la chiamata vera passa l’elenco degli spec tracciati', () => {
      assert.match(SORGENTE, /specsForChangedFiles\(\w[^,]*, \[\.\.\.tracked\]\)/);
    });
  });
});

describe('la base del confronto è la linea principale REMOTA (feedback #508)', () => {
  // Il difetto: `git diff main...HEAD` col ref LOCALE di main. Su una macchina
  // col main locale indietro (455 commit, caso vissuto) il diff include il
  // lavoro degli altri già pubblicato e il finish lancia 158 spec invece di 1,
  // inciampando nei rossi altrui.

  test('con la copia remota disponibile la base è origin/main, senza avvisi', () => {
    assert.deepEqual(resolveDiffBase({ fetchOk: true, remoteRefOk: true }), { base: 'origin/main', note: '' });
  });

  test('fetch fallito ma copia remota presente: si usa quella, DICENDOLO', () => {
    const r = resolveDiffBase({ fetchOk: false, remoteRefOk: true });
    assert.equal(r.base, 'origin/main');
    assert.ok(r.note.length > 0, 'un ripiego silenzioso è indistinguibile dal difetto');
  });

  test('senza copia remota: ripiego sul ref locale, mai in silenzio', () => {
    const r = resolveDiffBase({ fetchOk: false, remoteRefOk: false });
    assert.equal(r.base, 'main');
    assert.ok(r.note.length > 0);
  });

  test('il diff degli spec usa la base scelta, non il ref locale di main', () => {
    // Senza il fix questa sentinella è rossa: la funzione può essere giusta e
    // il diff continuare a partire dal ref locale.
    assert.ok(!SORGENTE.includes('${MAIN}...HEAD'),
      'il confronto non deve partire dal ref locale di main');
    assert.match(SORGENTE, /\$\{base\}\.\.\.HEAD/,
      'il confronto parte dalla base scelta (origin/main quando c\'è)');
  });
});

describe('la guardia sul ramo rimasto indietro (caso #500)', () => {
  test('ramo indietro → fermi subito, col rimedio scritto', () => {
    const msg = behindMainStop(3);
    assert.match(msg, /3 commit/);
    assert.match(msg, /verify-local\.mjs start/, 'il messaggio deve dire cosa fare adesso');
  });

  test('ramo pari (o solo avanti) → via libera', () => {
    assert.equal(behindMainStop(0), '');
    assert.equal(behindMainStop(-2), '');
  });

  test('conteggio illeggibile → via libera (la guardia non inventa conflitti)', () => {
    assert.equal(behindMainStop(NaN), '');
    assert.equal(behindMainStop('fatal: qualcosa'), '');
    assert.equal(behindMainStop(undefined), '');
  });

  // Con `--check` nessuna fusione segue: non c'è un conflitto da scoprire in
  // anticipo, e chi verifica in locale ha quel comando al posto della suite.
  // Fermarlo mentre la linea principale si muove lo mandava a far ripartire
  // la verifica già in corso (giro 3 di suite-locale).
  test('con --check il ramo indietro non ferma: diventa una nota', () => {
    assert.equal(behindMainStop(31, { checkOnly: true }), '');
    assert.match(behindMainStop(31, { checkOnly: false }), /31 commit/);
    const nota = behindMainNota(31);
    assert.match(nota, /31 commit/);
    assert.match(nota, /npm run finish/, 'la nota dice dove quel ramo indietro fermerebbe davvero');
    assert.match(nota, /conflitto/, 'e che fermerebbe solo su un conflitto');
    assert.equal(behindMainNota(0), '');
    assert.equal(behindMainNota('fatal'), '');
    assert.match(SORGENTE, /behindMainStop\(behind, \{ checkOnly, prova \}\)/, 'la chiamata vera passa la modalità e la prova');
  });

  // Con le routine accese main si muove di continuo: fermarsi per un ramo solo indietro non chiudeva mai.
  test('ramo indietro senza conflitto → prosegue con una nota; con un conflitto → fermo, coi file', () => {
    assert.equal(behindMainStop(12, { prova: { conflitti: [] } }), '');
    assert.match(behindMainNota(12, { checkOnly: false }), /12 commit[\s\S]*non va in conflitto: proseguo/);
    const fermo = behindMainStop(12, { prova: { conflitti: ['src/a.js', 'docs/b c.md'] } });
    assert.match(fermo, /12 commit[\s\S]*conflitto su:\n {2}· src\/a\.js\n {2}· docs\/b c\.md/);
    assert.match(fermo, /verify-local\.mjs start/);
    // Senza prova (git vecchio o prova fallita) ci si ferma come prima, e lo si dice.
    const vecchio = behindMainStop(12, { prova: { motivo: 'git version 2.30.1 non sa provarla' } });
    assert.match(vecchio, /12 commit/);
    assert.match(vecchio, /2\.30\.1 non sa provarla[\s\S]*Mi fermo/);
  });

  test('la versione di git e l\'uscita di merge-tree si leggono giuste', async () => {
    const { gitSaProvareFusione, leggiMergeTree } = await import('../../scripts/finish-local.mjs');
    assert.equal(gitSaProvareFusione('git version 2.44.0.windows.1'), true);
    assert.equal(gitSaProvareFusione('git version 2.38.0'), true);
    assert.equal(gitSaProvareFusione('git version 2.37.9'), false);
    assert.equal(gitSaProvareFusione('git version 3.0.0'), true);
    assert.equal(gitSaProvareFusione(''), false);
    assert.deepEqual(leggiMergeTree(0, 'abc123\n'), { conflitti: [] });
    assert.deepEqual(leggiMergeTree(1, 'abc123\nsrc/a.js\nsrc/a.js\nb.md\n\nmessaggi\n'), { conflitti: ['src/a.js', 'b.md'] });
    assert.ok(leggiMergeTree(128, 'fatal').motivo);
  });

  test('su un repo vero: indietro senza conflitto non ferma, indietro con conflitto sì', async () => {
    const { provaFusione } = await import('../../scripts/finish-local.mjs');
    const dir = cartellaTemporanea('finish-ramo-indietro-');
    const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const scrivi = (f, t) => writeFileSync(resolve(dir, f), t);
    try {
      g('init', '-q', '-b', 'main');
      g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
      scrivi('comune.txt', 'uno\ndue\ntre\n'); scrivi('altro.txt', 'x\n');
      g('add', '-A'); g('commit', '-qm', 'base');
      g('checkout', '-q', '-b', 'claude/lavoro');
      scrivi('comune.txt', 'uno\nDUE DEL RAMO\ntre\n'); g('commit', '-qam', 'ramo');
      g('checkout', '-q', 'main');
      scrivi('altro.txt', 'y\n'); g('commit', '-qam', 'main: altro file');
      g('checkout', '-q', 'claude/lavoro');
      const pulita = provaFusione('main', dir);
      assert.deepEqual(pulita, { conflitti: [] });
      assert.equal(behindMainStop(1, { prova: pulita }), '', 'un commit altrui su un altro file non ferma');
      g('checkout', '-q', 'main');
      scrivi('comune.txt', 'uno\nDUE DI MAIN\ntre\n'); g('commit', '-qam', 'main: stessa riga');
      g('checkout', '-q', 'claude/lavoro');
      const prima = g('rev-parse', 'HEAD');
      const sporca = provaFusione('main', dir);
      assert.deepEqual(sporca, { conflitti: ['comune.txt'] });
      assert.match(behindMainStop(2, { prova: sporca }), /conflitto su:\n {2}· comune\.txt/);
      assert.equal(g('rev-parse', 'HEAD'), prima, 'la prova non tocca il ramo');
      assert.equal(g('status', '--porcelain'), '', 'né l\'albero');
    } finally {
      togliCartella(dir);
    }
  });

  test('la guardia sta PRIMA dei controlli, non dopo', () => {
    // Meglio 5 secondi di errore chiaro che 15 minuti di controlli seguiti da
    // un conflitto. lastIndexOf: si guarda la CHIAMATA, non la definizione.
    const guardia = SORGENTE.lastIndexOf('behindMainStop(');
    const controlli = SORGENTE.indexOf("'run-unit-tests.mjs')], 'Controlli di logica'");
    assert.ok(guardia > 0 && controlli > 0);
    assert.ok(guardia < controlli, 'il conflitto di fusione va scoperto prima di pagare i controlli');
  });
});

describe('da qui sul ramo principale non si scrive', () => {
  // Le righe di commento raccontano la storia (e nominano main di continuo):
  // la sentinella deve guardare il CODICE. Vanno via anche i blocchi `/* */`,
  // non solo le righe `//`: un commento che spiega il buco nomina per forza
  // main, origin e push, e non deve poter far passare (né far fallire) una
  // sentinella che parla del codice.
  const codice = SORGENTE.split('\n')
    .filter((l) => {
      const t = l.trim();
      return !(t.startsWith('//') || t.startsWith('/*') || t.startsWith('*'));
    })
    .join('\n');

  test('nessuna spedizione verso il ramo principale', () => {
    assert.ok(!/push['"\s,\]]+.*MAIN/.test(codice) && !/push[^\n]*origin[^\n]*main/i.test(codice),
      'il finish locale non deve poter spingere sul ramo principale: la fusione la fa il server');
  });

  test('nessuna fusione fatta in locale', () => {
    assert.ok(!/'merge'/.test(codice) && !/"merge"/.test(codice),
      'nessun git merge da questa macchina: il diff da fondere lo guarda il server');
    assert.ok(!/checkout/.test(codice),
      'niente passaggi sul ramo principale per fondere: non serve più, e cambiare ramo sotto i piedi del lavoro è un rischio in sé');
  });

  test('la fusione si CHIEDE, e il ramo viene spedito prima', () => {
    assert.match(codice, /askServerMerge/, 'la fusione passa dal server');
    assert.match(codice, /push['"\s,\]]+.*branch/, 'il ramo va spedito, o il server non ha niente da guardare');
  });

  test('lavorare direttamente sul ramo principale si ferma subito', () => {
    assert.match(codice, /isProtectedBranch\(branch/,
      'un lavoro fatto sul ramo principale non ha più modo di arrivare agli utenti: va detto prima dei controlli');
  });

  test('la guardia non si sposta con una variabile d’ambiente', () => {
    // Il buco: con il ramo principale letto dall'ambiente bastava esportare un
    // nome diverso perché "sei sul ramo principale" diventasse falso — e la
    // riga che spedisce il ramo spedisse il ramo PRINCIPALE su origin con le
    // credenziali di questa macchina, prima ancora di parlare col server.
    assert.ok(!/process\.env\.FILO_MAIN_BRANCH/.test(SORGENTE),
      'il nome del ramo principale è una guardia: non si prende dall’ambiente');
    assert.match(codice, /const MAIN = 'main'/,
      'il ramo principale è un valore inchiodato, non configurabile');
  });

  test('la spedizione del ramo è protetta anche lei, non solo il controllo iniziale', () => {
    // Due guardie sulla stessa cosa: quella all'inizio serve a non far perdere
    // mezz'ora di controlli, questa a non spedire mai il ramo principale.
    // (Prima questa sentinella cercava la stringa `'push', 'origin'`; ora gli
    // argomenti del push li costruisce pushArgs — che dichiara anche la
    // destinazione — quindi il punto da sorvegliare è la CHIAMATA.)
    const push = codice.indexOf('git(pushArgs(branch))');
    assert.ok(push > 0, 'la spedizione del ramo deve esistere');
    const guardia = codice.lastIndexOf('isProtectedBranch(branch', push);
    assert.ok(guardia > 0, 'prima di spedire si controlla che non sia il ramo principale');
    assert.match(codice.slice(guardia, push), /exit\(1\)|return `'\$\{branch\}' è il ramo principale/, 'e il controllo deve FERMARE, non avvisare');
    assert.ok(push - guardia < 400, 'la guardia sta attaccata alla spedizione, non a mezzo file di distanza');
    // La spedizione vive in una funzione sola (anche il PC dell'owner spedisce prima della prova su GitHub): chi la
    // chiama si ferma sul suo rifiuto.
    const chiamate = [...codice.matchAll(/const fermo = spedisciIlRamo\(/g)].map((m) => m.index);
    assert.ok(chiamate.length >= 2, `spedisciIlRamo chiamata ${chiamate.length} volte`);
    for (const i of chiamate) assert.match(codice.slice(i, i + 320), /^[^\n]*\n\s*if \(fermo\) \{[\s\S]{0,220}?process\.exit\(1\)/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// La DESTINAZIONE della spedizione.
//
// `git push origin <ramo>` dice a git COSA spedire, mai DOVE: se manca la parte
// `:<destinazione>`, git la prende dalla configurazione locale. Con
// `push.default=upstream` (o `tracking`) e `branch.<ramo>.merge=refs/heads/main`
// — che git imposta DA SÉ quando un ramo nasce da origin/main, quindi è già così
// su ogni ramo di lavoro di questo repo — la spedizione atterra su
// refs/heads/main mentre il nome del ramo resta innocuo e TUTTE le guardie sul
// nome passano. Sono `git config`: un file non versionato, nessuna credenziale.

const temporanei = [];
function g(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** origin finto (bare) + un clone con un commit su main. */
function repoDiProva() {
  const base = cartellaTemporanea('filo-finish-');
  temporanei.push(base);
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(work);
  g(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['remote', 'add', 'origin', origin]);
  writeFileSync(resolve(work, 'README.md'), 'base\n', 'utf8');
  g(work, ['add', '-A']);
  g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'base']);
  g(work, ['push', '-q', 'origin', 'refs/heads/main:refs/heads/main']);
  return { origin, work };
}

test.after(() => {
  for (const d of temporanei) { try { togliCartella(d); } catch (_) {} }
});

describe('la spedizione dice DOVE, non solo cosa', () => {
  test('gli argomenti portano una destinazione pienamente qualificata', () => {
    assert.deepEqual(
      pushArgs('claude/ridisegno-max'),
      ['push', 'origin', 'refs/heads/claude/ridisegno-max:refs/heads/claude/ridisegno-max']
    );
  });

  test('il ramo principale non si spedisce nemmeno passando di qui', () => {
    for (const b of ['main', 'master', 'origin/main', '', null, 'HEAD']) {
      assert.throws(() => pushArgs(b), /spedizione rifiutata/, `"${b}" non deve essere spedibile`);
    }
  });

  test('con la configurazione di git avvelenata il ramo principale NON si muove', () => {
    const { origin, work } = repoDiProva();
    const ramo = 'claude/innocuo';

    // Il ramo nasce da origin/main: è git stesso a scrivere
    // branch.<ramo>.merge = refs/heads/main. Non serve nessun trucco.
    g(work, ['fetch', '-q', 'origin']);
    g(work, ['checkout', '-q', '-b', ramo, 'origin/main']);
    assert.equal(g(work, ['config', '--get', `branch.${ramo}.merge`]), 'refs/heads/main',
      'il presupposto del difetto: git punta il ramo di lavoro al ramo principale da sé');

    writeFileSync(resolve(work, 'lavoro.txt'), 'roba\n', 'utf8');
    g(work, ['add', '-A']);
    g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'lavoro']);
    const atteso = g(work, ['rev-parse', 'HEAD']);

    // IL VELENO: un `git config` qualunque, su un file che non sta su git.
    g(work, ['config', 'push.default', 'upstream']);
    const mainPrima = g(origin, ['rev-parse', 'refs/heads/main']);

    // La spedizione VERA, con gli argomenti che usa finish-local.
    g(work, pushArgs(ramo));

    // Successo dal punto di vista dell'owner: il lavoro è su origin sul SUO
    // ramo, pronto perché il server lo guardi — e il ramo principale è dove
    // l'ha lasciato il server, non dove l'ha spinto questa macchina.
    const suOrigin = (ref) => { try { return g(origin, ['rev-parse', ref]); } catch (_) { return '(non esiste)'; } };
    assert.equal(suOrigin('refs/heads/main'), mainPrima,
      'il ramo principale non si deve muovere: da questa macchina non ci scrive nessuno');
    assert.equal(suOrigin(`refs/heads/${ramo}`), atteso,
      'il ramo di lavoro deve arrivare su origin col suo nome');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('nessuno spedisce senza dire dove', () => {
  // Sentinella sul SORGENTE di tutti i cammini che pushano: uno solo corretto
  // non basta, perché il difetto è una forma — e la forma si ripropone da sola
  // ogni volta che qualcuno scrive `git push origin <ramo>` per abitudine.
  // L'hook di salvataggio è il caso peggiore: gira a OGNI modifica di file.
  const SORVEGLIATE = ['scripts', '.claude/hooks', '.github/workflows'];
  const ESTENSIONI = ['.mjs', '.js', '.sh', '.yml', '.yaml'];

  function fileSotto(dir, out = []) {
    if (!existsSync(dir)) return out;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules') continue;
      const p = resolve(dir, e.name);
      if (e.isDirectory()) fileSotto(p, out);
      else if (ESTENSIONI.some((x) => e.name.endsWith(x))) out.push(p);
    }
    return out;
  }

  /** Via i commenti: nominare il difetto non deve far scattare la sentinella. */
  function senzaCommenti(testo) {
    return testo.split('\n')
      .filter((l) => {
        const t = l.trim();
        return !(t.startsWith('#') || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
      })
      .join('\n');
  }

  // shell/yaml: `git push [-flag…] origin <arg>` — <arg> deve contenere ':'
  const SHELL = /git\s+push\s+(?:-[^\s]+\s+)*origin\s+("[^"]*"|'[^']*'|[^\s;|&)]+)/g;
  // javascript: `['push', [-flag…] 'origin', <arg>` — idem, e <arg> può essere
  // un identificatore: è proprio quella la forma che ha aperto il buco.
  const JS = /\[\s*'push'\s*,(?:\s*'-[^']*'\s*,)*\s*'origin'\s*,\s*([^\],]+)/g;

  test('negli script, negli hook e nei workflow ogni push dichiara la destinazione', () => {
    const colpevoli = [];
    for (const d of SORVEGLIATE) {
      for (const f of fileSotto(resolve(ROOT, d))) {
        const testo = senzaCommenti(readFileSync(f, 'utf8'));
        for (const re of [SHELL, JS]) {
          re.lastIndex = 0;
          let m;
          while ((m = re.exec(testo)) !== null) {
            const arg = m[1].trim().replace(/^[`'"]|[`'"]$/g, '');
            if (!arg.includes(':')) colpevoli.push(`${f.slice(ROOT.length + 1)}: ${m[0].trim()}`);
          }
        }
      }
    }
    assert.deepEqual(colpevoli, [],
      'un push senza `sorgente:destinazione` lascia scegliere l’arrivo alla configurazione locale di git, ' +
      'che è un file non versionato: con push.default=upstream il ramo atterra sul ramo principale');
  });
});

describe('quale ramo NON si spedisce mai', () => {
  test('il ramo principale non si spedisce, comunque si chiami', () => {
    for (const b of ['main', 'master', 'MAIN', ' main ', 'refs/heads/main', 'origin/main']) {
      assert.equal(isProtectedBranch(b), true, `"${b}" non deve essere spedibile`);
    }
  });

  test('anche il default dichiarato dal repo è protetto, oltre ai nomi inchiodati', () => {
    assert.equal(isProtectedBranch('produzione', 'origin/produzione'), true);
    // …ma il default non SOSTITUISCE i nomi inchiodati: se qualcuno riuscisse a
    // raccontare un default diverso, main resterebbe protetto lo stesso.
    assert.equal(isProtectedBranch('main', 'origin/qualcosaltro'), true);
  });

  test('un ramo di lavoro normale si spedisce', () => {
    for (const b of ['claude/ridisegno-max', 'worker/42', 'mainline', 'feature/main-menu']) {
      assert.equal(isProtectedBranch(b, 'origin/main'), false, `"${b}" deve essere spedibile`);
    }
  });

  test('un ramo che non si sa qual è conta come protetto (nel dubbio non si spedisce)', () => {
    for (const b of ['', null, undefined, '   ', 'HEAD']) {
      assert.equal(isProtectedBranch(b, 'origin/main'), true);
    }
  });
});

// ── Rossi noti: si vedono, non fermano ──────────────────────────────────────
// Un rosso d'ambiente (rosso anche su main su questa macchina) spacciato per
// regressione blocca la pubblicazione di un lavoro sano: l'elenco tracciato
// dice quali sono, e il cancello li separa da quelli che devono essere verdi.
import { splitKnownRed, esitoVerificaPerCheck, specDaRilanciare, esitoUnitDelRamo } from '../../scripts/finish-local.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

// `--check` promette solo i controlli: chi verifica lo lancia al posto della
// suite intera (decisione owner 2026-09-10) e per lui la verifica è per forza
// «avviata senza esito» — è la sua. Finire in rosso con «Non pubblico» dopo
// controlli verdi era un esito falso (verifica locale di suite-locale, giro 1).
test('--check non boccia per la verifica mancante: la stampa e prosegue', () => {
  const r = esitoVerificaPerCheck({ checkOnly: true, ok: false, reason: 'verifica avviata ma senza esito' });
  assert.equal(r.ferma, false);
  assert.match(r.nota, /avviata ma senza esito/);
  assert.match(r.nota, /npm run finish/);
});

test('senza --check la verifica mancante ferma la chiusura, come sempre', () => {
  assert.equal(esitoVerificaPerCheck({ checkOnly: false, ok: false, reason: 'x' }).ferma, true);
  assert.deepEqual(esitoVerificaPerCheck({ checkOnly: false, ok: true }), { ferma: false, nota: '' });
  assert.deepEqual(esitoVerificaPerCheck({ checkOnly: true, ok: true }), { ferma: false, nota: '' });
});

// Gli spec delle aree toccate sono la parte lunga della chiusura, e chi
// verifica li lancia in partenza per obbligo del suo ruolo: rifarli qui, sullo
// stesso commit, è la stessa ora pagata due volte (regola del 23/09/2026). Si
// salta solo con un verdetto valido in mano; senza, non cambia niente.
test('con la verifica superata gli spec delle aree non si rifanno, e si dice perché', () => {
  const r = specDaRilanciare({ checkOnly: false, ok: true, sha: 'a'.repeat(40) });
  assert.equal(r.rilancia, false);
  assert.match(r.nota, /aaaaaaaa/, 'si dice su quale contenuto li ha corsi');
  assert.match(r.nota, /logica pura/, 'e che gli unit test girano comunque');
  // Il verdetto che regge su un commit successivo (prove del giro tolte) dice
  // anche questo: un cancello che si apre in silenzio non si distingue da uno
  // che non c'è.
  assert.match(specDaRilanciare({ checkOnly: false, ok: true, sha: 'b'.repeat(40), tollerato: true }).nota, /prove del giro/);
});

test('senza verifica superata, o con --check, gli spec si rifanno come sempre', () => {
  assert.deepEqual(specDaRilanciare({ checkOnly: false, ok: false, sha: 'a'.repeat(40) }), { rilancia: true, nota: '' });
  // `--check` è il comando che lancia chi verifica: per lui la verifica è la
  // sua, ancora senza esito, e deve fare i controlli davvero.
  assert.deepEqual(specDaRilanciare({ checkOnly: true, ok: true, sha: 'a'.repeat(40) }), { rilancia: true, nota: '' });
  assert.deepEqual(specDaRilanciare({ checkOnly: true, ok: false }), { rilancia: true, nota: '' });
});

// Chi verifica lancia `--check` per avere gli spec delle aree: un unit rosso, anche uno rosso uguale su main, li
// saltava tutti e il controllo finiva prima di correrli (#874.1).
test('--check: un unit rosso del ramo non salta gli spec delle aree, e l\'esito finale resta rosso', () => {
  const delRamo = { esito: 'rosso_sulla_fusione', mainSha: 'b'.repeat(40), rossi: ['tests/unit/x.test.mjs › rotto'], rossiMain: 0 };
  const check = esitoUnitDelRamo({ checkOnly: true, prova: delRamo });
  assert.equal(check.ferma, false);
  assert.equal(check.rosso, true);
  assert.match(check.messaggio, /spec delle aree/);
  assert.match(check.messaggio, /rosso/);
  const finish = esitoUnitDelRamo({ checkOnly: false, prova: delRamo });
  assert.equal(finish.ferma, true, 'senza --check non si pubblica e non si paga il resto');
  assert.match(finish.messaggio, /non pubblico/);
  assert.match(finish.messaggio, /tests\/unit\/x\.test\.mjs › rotto/, 'si dice quale test ha rotto il ramo');

  const codice = SORGENTE.split('\n').filter((r) => !/^\s*\/\//.test(r)).join('\n');
  const unit = codice.indexOf("'run-unit-tests.mjs')], 'Controlli di logica'");
  const spec = codice.indexOf('runSpecsALotti(blocking');
  assert.ok(unit > 0 && spec > unit, 'gli spec delle aree vengono dopo gli unit');
  const fraIDue = codice.slice(unit, spec);
  assert.match(fraIDue, /esitoUnitDelRamo\(\{ checkOnly, prova \}\)/);
  assert.doesNotMatch(fraIDue.replace(/if \(esito\.ferma\) process\.exit\(1\);/, ''), /process\.exit\(/,
    'fra unit e spec l\'unica uscita è quella senza --check');
  const fineRossa = codice.indexOf('if (unitRossi)', spec);
  const verde = codice.indexOf('Controlli passati (--check');
  assert.ok(fineRossa > spec && fineRossa < verde, 'un unit rosso non arriva mai a «Controlli passati»');
  assert.match(codice.slice(fineRossa, verde), /process\.exit\(1\)/);
});

// Un rosso del ramo da solo già corretto su main fermava la chiusura, e l'unico rimedio (fondere main) faceva decadere
// il verdetto: un giro di verifica intero per un test che su main era già verde (#1009). La prova completa sta in
// finishUnitSulRamo.test.mjs.
describe('unit rossi sul ramo da solo: decide la prova come arriverebbero su main (#1009)', () => {
  const M = 'c'.repeat(40);
  test('verdi sulla fusione con main, o rossi uguali su main da solo: non sono del ramo, e non fermano nemmeno --check', () => {
    for (const prova of [
      { esito: 'verde', mainSha: M },
      { esito: 'verde', mainSha: M, contenuto: true },
      { esito: 'rosso_anche_su_main', mainSha: M, rossiMain: 2 },
      { esito: 'rosso_anche_su_main', mainSha: M, rossiMain: 2, contenuto: true },
    ]) {
      for (const checkOnly of [false, true]) {
        const e = esitoUnitDelRamo({ checkOnly, prova });
        assert.equal(e.ferma, false, JSON.stringify(prova));
        assert.equal(e.rosso, false, JSON.stringify(prova));
        assert.match(e.messaggio, /non sono del ramo, proseguo/);
        assert.doesNotMatch(e.messaggio, /non pubblico/);
      }
    }
    assert.match(esitoUnitDelRamo({ checkOnly: false, prova: { esito: 'verde', mainSha: M } }).messaggio, /fusione con main cccccccc/);
    // #1580.1: chi aveva riprovato il rosso sulla base del ramo lo trovava rosso «su main da solo» e credeva sbagliato questo messaggio.
    const vecchio = esitoUnitDelRamo({ checkOnly: false, prova: { esito: 'verde', mainSha: M, baseRamo: 'b'.repeat(40) } }).messaggio;
    assert.match(vecchio, /non sono del ramo, proseguo\. Il ramo parte da main bbbbbbbb, più vecchio: [^\n]*su main da solo si usa cccccccc, non la base del ramo\./);
    for (const prova of [{ esito: 'verde', mainSha: M }, { esito: 'verde', mainSha: M, contenuto: true }, { esito: 'rosso_anche_su_main', mainSha: M, baseRamo: 'b'.repeat(40) }]) {
      assert.doesNotMatch(esitoUnitDelRamo({ checkOnly: false, prova }).messaggio, /parte da main/, JSON.stringify(prova));
    }
    assert.match(esitoUnitDelRamo({ checkOnly: false, prova: { esito: 'rosso_anche_su_main', mainSha: M } }).messaggio, /anche su main da solo/);
    const instabili = esitoUnitDelRamo({ checkOnly: false, prova: { esito: 'verde', mainSha: M, instabili: ['tests/unit/a.test.mjs › lento'] } });
    assert.match(instabili.messaggio, /tests\/unit\/a\.test\.mjs › lento/, 'gli instabili si nominano');
  });

  test('rossi anche sulla fusione e verdi su main, o una prova che non si è potuta fare: si ferma come prima, col motivo', () => {
    const casi = [
      [{ esito: 'rosso_sulla_fusione', mainSha: M, rossi: ['tests/unit/v.test.mjs › valore'] }, /anche sulla fusione con main/],
      [{ esito: 'rosso_sulla_fusione', mainSha: M, rossi: ['tests/unit/v.test.mjs › valore'], contenuto: true }, /rossi sul ramo, che contiene già main, e su main da solo passano/],
      [{ errore: 'git giù', mainSha: M }, /non ho potuto provarli[\s\S]*git giù/],
      [{ saltata: true, motivo: 'nessun origin da cui prendere main' }, /nessun origin/],
      [{ esito: 'conflitto', mainSha: M, file: ['a.js'] }, /conflitto/],
      [{ esito: 'main_contenuto', mainSha: M }, /main_contenuto/],
      [null, /non ha dato un esito/],
    ];
    for (const [prova, motivo] of casi) {
      const e = esitoUnitDelRamo({ checkOnly: false, prova });
      assert.equal(e.ferma, true, JSON.stringify(prova));
      assert.equal(e.rosso, true);
      assert.match(e.messaggio, /non pubblico/);
      assert.match(e.messaggio, motivo);
      const c = esitoUnitDelRamo({ checkOnly: true, prova });
      assert.equal(c.ferma, false);
      assert.equal(c.rosso, true, '--check resta rosso alla fine');
    }
  });

  test('il rosso del ramo da solo passa dalla prova sul ramo vero, anche quando contiene già main', () => {
    const codice = SORGENTE.split('\n').filter((r) => !/^\s*\/\//.test(r)).join('\n');
    const unit = codice.indexOf("'run-unit-tests.mjs')], 'Controlli di logica'");
    const esito = codice.indexOf('esitoUnitDelRamo({ checkOnly, prova })', unit);
    assert.ok(unit > 0 && esito > unit);
    assert.match(codice.slice(unit, esito), /const puntaProvata = shaProvato;\s*const prova = provaUnitSullaFusione\(\{ root: ROOT, punta: puntaProvata, ancheContenuto: true \}\);/);
    assert.match(codice.slice(esito, codice.indexOf('runSpecsALotti(blocking', esito)), /unitRossi = esito\.rosso;/);
  });
});

test('splitKnownRed: i rossi noti escono dal gruppo bloccante, gli altri restano', () => {
  const r = splitKnownRed(['tests/a', 'tests/decks-chat-stress', 'tests/b'], ['tests/decks-chat-stress', 'tests/altro.spec.mjs']);
  assert.deepEqual(r.blocking, ['tests/a', 'tests/b']);
  assert.deepEqual(r.informative, ['tests/decks-chat-stress']);
  assert.deepEqual(splitKnownRed(['tests/a'], null), { blocking: ['tests/a'], informative: [] });
});

// L'elenco dei rossi noti è un elenco di controlli SPENTI: vuoto è lo stato
// giusto, e ci è tornato col feedback #563 risolvendo i rossi d'ambiente uno per
// uno. Quello che questa sentinella difende non è "che sia vuoto" — un'eccezione
// motivata può servire di nuovo — ma che non marcisca: niente voci fantasma per
// spec che non esistono più (starebbero lì a spegnere un controllo che nessuno
// ricorda) e una nota che dice sempre perché e con che numero si toglie.
test('l\'elenco dei rossi noti non marcisce: ogni voce è uno spec che esiste', () => {
  const j = JSON.parse(readFileSync(resolve(ROOT, 'tests', 'rossi-noti.json'), 'utf8'));
  assert.ok(Array.isArray(j.specs), 'rossi-noti.json deve avere un elenco `specs` (anche vuoto)');
  assert.match(j.nota, /#\d+/, 'la nota cita il feedback da cui l\'elenco dipende');
  for (const s of j.specs) assert.ok(existsSync(resolve(ROOT, `${s}.spec.mjs`)), `${s} non esiste più: toglilo dall'elenco`);
});

// Una voce senza motivo non la toglie nessuno, e un motivo rimasto senza voce racconta un rosso che non c'è più (#650).
test('ogni rosso noto della macchina dell\'owner ha il suo motivo, e nessun motivo resta senza voce', () => {
  const j = JSON.parse(readFileSync(resolve(ROOT, 'tests', 'rossi-noti.json'), 'utf8'));
  assert.ok(Array.isArray(j.specsMotivi), 'rossi-noti.json deve avere `specsMotivi` (anche vuoto)');
  const motivi = new Map(j.specsMotivi.map((m) => [m.spec, m]));
  for (const s of j.specs) {
    const m = motivi.get(s);
    assert.ok(m && m.perche && m.perche.length > 20, `${s}: manca il motivo in specsMotivi`);
    assert.match(String(m.feedback || ''), /#\d+/, `${s}: manca il feedback che lo farà togliere`);
  }
  for (const m of j.specsMotivi) assert.ok(j.specs.includes(m.spec), `${m.spec}: motivo senza voce in specs, toglilo`);
});

// I rossi dei contenitori senza schermo delle routine. Vivevano nella memoria di
// chi verificava, elencati a voce nelle sue istruzioni: nessun nome preciso,
// nessun motivo scritto, nessuna scadenza. Da lì a lasciar passare una
// regressione vera perché "assomiglia" a un rosso d'ambiente c'è un passo. Qui
// hanno un nome, un caso, un perché e un numero di feedback, e questa sentinella
// li tiene onesti.
test('i rossi del contenitore hanno nome, caso, motivo e un feedback', () => {
  const j = JSON.parse(readFileSync(resolve(ROOT, 'tests', 'rossi-noti.json'), 'utf8'));
  const c = j.contenitore;
  assert.ok(c && Array.isArray(c.specs), 'rossi-noti.json deve avere `contenitore.specs` (anche vuoto)');
  const bloccanti = new Set(j.specs.map(String));
  for (const v of c.specs) {
    assert.ok(existsSync(resolve(ROOT, `${v.spec}.spec.mjs`)), `${v.spec} non esiste più: toglilo dall'elenco`);
    // `caso` è il titolo del test (o un elenco di titoli, quando la voce copre
    // due test sorelle): è quello che scripts/suite-verdict.mjs confronta con
    // l'esito della suite in GitHub.
    const casi = Array.isArray(v.caso) ? v.caso : [v.caso];
    assert.ok(casi.length && casi.every((c) => typeof c === 'string' && c.length > 3),
      `${v.spec}: manca il caso preciso che è rosso (una stringa o un elenco di titoli)`);
    assert.ok(v.perche && v.perche.length > 20, `${v.spec}: manca il motivo, e senza motivo non si toglierà mai`);
    assert.match(String(v.feedback || ''), /#\d+/, `${v.spec}: manca il feedback che lo farà togliere`);
    // Di norma un rosso appartiene a UN ambiente, e trovarlo in tutti e due gli
    // elenchi è distrazione. Ma un rosso può esserlo davvero in tutti e due (il
    // caso dei quattro riquadri impilati: non dipende dall'ambiente, è il tetto
    // che il main si dà sulle rivendicazioni dell'Esc), e allora tenerlo in un
    // elenco solo fa mentire il file a chi consulta l'altro: nel secondo giro di
    // verifica del #581 stava fra i rossi della macchina di chi sviluppa Filo, e
    // chi verificava dal contenitore se lo ritrovava come regressione. La
    // doppia presenza si può fare, ma DICHIARATA: così resta una scelta e non
    // una svista.
    assert.ok(
      !bloccanti.has(v.spec) || v.ancheSullaMacchinaDellOwner === true,
      `${v.spec} sta in tutti e due gli elenchi: se è voluto scrivilo (ancheSullaMacchinaDellOwner: true), altrimenti decidi quale`);
  }
});

test('gli spec mirati si spezzano in lotti che stanno nella riga di comando di Windows', () => {
  const specs = Array.from({ length: 245 }, (_, i) => `tests/area-${String(i).padStart(3, '0')}-nome-lungo-quanto-basta.spec.mjs`);
  const lotti = lottiPerRigaDiComando(specs, 6000);
  assert.ok(lotti.length > 1, 'con 245 spec serve più di un lotto');
  assert.deepEqual(lotti.flat(), specs, 'nessuno spec perso o duplicato, stesso ordine');
  for (const l of lotti) assert.ok(l.join(' ').length <= 6000, 'ogni lotto sta nel tetto');
  assert.deepEqual(lottiPerRigaDiComando(['tests/a.spec.mjs', 'tests/b.spec.mjs'], 6000), [['tests/a.spec.mjs', 'tests/b.spec.mjs']], 'pochi spec: un lotto solo');
  assert.deepEqual(lottiPerRigaDiComando([], 6000), [], 'niente spec: nessun lotto');
  assert.deepEqual(lottiPerRigaDiComando(['x'.repeat(7000)], 6000), [['x'.repeat(7000)]], 'uno spec più lungo del tetto va da solo, non sparisce');
});

// Ogni lavoro locale arriva su main con la sua pratica (#908): senza, la chiusura non parte; i soli controlli sì.
import { senzaPraticaStop } from '../../scripts/finish-local.mjs';

test('senza pratica la chiusura si ferma e dice come aprirla; --check e una pratica passano', () => {
  const msg = senzaPraticaStop({ checkOnly: false, pratica: null });
  assert.match(msg, /npm run feedback:apri/);
  assert.match(msg, /--feedback <N>/);
  assert.match(msg, /Non ho toccato niente/);
  assert.equal(senzaPraticaStop({ checkOnly: true, pratica: null }), '');
  assert.equal(senzaPraticaStop({ checkOnly: false, pratica: { id: 'abc', seq: 908 } }), '');
});

// La durata dei controlli cresce con gli spec scelti (#2178): chi li aspetta la legge prima che partano, non da un
// intervallo fisso nei ruoli che un ramo largo supera.
import { stimaDurataControlli } from '../../scripts/finish-local.mjs';

test('la durata prevista cresce con gli spec, e un ramo largo passa l’ora', () => {
  const largo = stimaDurataControlli(192);
  assert.ok(largo.da >= 60, `192 spec: da ${largo.da} minuti`);
  assert.ok(largo.a > largo.da);
  assert.match(largo.testo, /da \d+ a \d+ minuti/);
  assert.match(largo.testo, /192 spec/);
  const pochi = stimaDurataControlli(4);
  assert.ok(pochi.a < largo.da, 'quattro spec durano meno di duecento');
  const niente = stimaDurataControlli(0);
  assert.ok(niente.da > 0, 'gli unit girano anche senza spec');
  assert.ok(niente.a < pochi.a, 'un riallineamento senza file risolti dura meno di uno con quattro spec');
  assert.match(niente.testo, /solo unit/, 'chi lo lancia legge prima di partire che corrono i soli unit (#2237)');
  assert.deepEqual(stimaDurataControlli(undefined), niente);
});

test('la durata prevista si stampa dopo la scelta degli spec e prima degli unit', () => {
  const src = readFileSync(resolve(ROOT, 'scripts', 'finish-local.mjs'), 'utf8');
  const main = src.slice(src.indexOf('async function main('));
  const scelta = main.indexOf('specDellaScelta({ changed');
  const stima = main.indexOf('stimaDurataControlli([blocking.length, informative.length]');
  const unit = main.indexOf("'run-unit-tests.mjs'");
  assert.ok(scelta > 0 && stima > scelta && unit > stima, `scelta ${scelta}, stima ${stima}, unit ${unit}`);
});

test('i ruoli non promettono più una durata fissa ai controlli', () => {
  const ruoli = resolve(ROOT, 'routines', 'roles');
  for (const f of readdirSync(ruoli).filter((n) => n.endsWith('.md'))) {
    const testo = readFileSync(resolve(ruoli, f), 'utf8');
    assert.doesNotMatch(testo, /finish:check[^.]{0,120}\d+\s*(?:-|a)\s*\d+\s*minuti|quarantacinque minuti/, f);
  }
});
