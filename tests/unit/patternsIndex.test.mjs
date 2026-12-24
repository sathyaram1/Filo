// Sentinella: PATTERNS.md è un INDICE, i racconti stanno in patterns/<slug>.md
//
// Dal 2026-09-06 (#562) PATTERNS.md non contiene più i racconti: per ogni
// pattern tiene una riga sola — titolo, link al file, regola operativa — e il
// racconto intero vive in un file suo dentro `patterns/`. Chi lavora legge
// l'indice sempre e apre solo il racconto della regola che sta per toccare.
//
// Perché questi assert (CLAUDE.md § Verifica): l'indice e la cartella possono
// divergere in silenzio, e una divergenza silenziosa è peggio dell'assenza —
// un pattern senza riga nell'indice non lo legge più nessuno, una riga senza
// file manda chi la segue contro un link morto. Diventa rossa se:
// una riga punta a un file che non c'è; un file non è citato dall'indice; il
// titolo dell'indice e l'`# H1` del file divergono; una riga resta senza
// regola; l'indice ricomincia a ingrassare fino a tornare il file di prima; un
// racconto non riporta all'indice; il nome di un file taglia la frase a metà.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INDICE = join(ROOT, 'PATTERNS.md');
const CARTELLA = join(ROOT, 'patterns');

// I racconti tornati nell'indice sono testo fuori dalle voci, o una voce lunga quanto un racconto: i tetti stanno lì.
// Un tetto sul file intero fermava il pattern nuovo a 146 voci da ~420 byte (#1623), che è un indice sano.
const TETTO_FUORI_DALLE_VOCI = 6 * 1024;
const TETTO_VOCE = 1500;

const testo = readFileSync(INDICE, 'utf8');

// Le righe si spezzano togliendo anche il ritorno a capo di Windows. Con un
// checkout a CRLF ogni riga finiva per `\r`, che per una regex è un fine riga
// e quindi `$` non ci arrivava: la sentinella non riconosceva NESSUNA voce e
// diventava rossa dicendo «l'indice è vuoto». Rossa per l'ambiente, non per i
// pattern — e la pubblicazione si ferma lì (feedback #565).
// Una riga dell'indice: - **[Titolo](patterns/<slug>.md)** — regola
const RIGA = /^- \*\*\[(.+)\]\(patterns\/([a-z0-9-]+)\.md\)\*\*\s+—\s+(.*)$/;

const voci = testo
  .split(/\r?\n/)
  .map((riga, i) => ({ riga, n: i + 1, m: riga.match(RIGA) }))
  .filter((v) => v.m)
  .map((v) => ({ n: v.n, titolo: v.m[1], slug: v.m[2], regola: v.m[3].trim() }));

const fileDellaCartella = readdirSync(CARTELLA)
  .filter((f) => f.endsWith('.md'))
  .map((f) => f.replace(/\.md$/, ''))
  .sort();

function titoloDelFile(slug) {
  const contenuto = readFileSync(join(CARTELLA, `${slug}.md`), 'utf8');
  const prima = contenuto.split(/\r?\n/)[0];
  return prima.startsWith('# ') ? prima.slice(2).trim() : null;
}

describe('gli indici ↔ patterns/', () => {
  test('ogni indice ha le sue voci e nessuna riga sfugge al formato', () => {
    for (const i of indici) assert.ok(vociDi(i.testo).length > 0, `${i.file} non contiene nessuna voce riconoscibile`);
    assert.deepEqual(
      indici.flatMap((i) => righeSospette(i.testo).map((r) => `${i.file} ${r}`)),
      [],
      'righe che sembrano voci ma non rispettano il formato "- **[Titolo](patterns/<slug>.md)** — regola"'
    );
  });

  test('ogni voce ha il suo file', () => {
    const mancanti = voci.filter((v) => !fileDellaCartella.includes(v.slug));
    assert.deepEqual(
      mancanti.map((v) => `${v.slug} (${v.file} riga ${v.n}: «${v.titolo}»)`),
      [],
      'voci senza file in patterns/'
    );
  });

  test('nessuna regola è persa: ogni racconto sta in un indice, in un rimando o sotto un altro', () => {
    const perse = doveStanno(ROOT).filter((r) => !r.dove).map((r) => (r.sotto ? `${r.slug} (unito a ${r.sotto}, che non sta da nessuna parte)` : r.slug));
    assert.deepEqual(perse, [], `racconti a cui non arriva nessuno: servono una voce in un indice, una riga in ${RIMANDI.join(', ')}, o «dove sta sotto [..](..)» nella riga di ritorno`);
  });

  test('un racconto unito e quello che tiene la sua regola si rimandano a vicenda', () => {
    const scollegati = doveStanno(ROOT)
      .filter((r) => r.sotto)
      .filter((r) => !new RegExp(`tiene anche .*\\(${r.slug}\\.md\\)`).test(readFileSync(join(CARTELLA, `${r.sotto}.md`), 'utf8').split(/\r?\n/).find((l) => l.includes('](../PATTERNS.md)')) || ''))
      .map((r) => `${r.sotto} non dice che tiene anche ${r.slug}`);
    assert.deepEqual(scollegati, []);
  });

  test('nessun pattern citato due volte, nemmeno fra i due indici', () => {
    const visti = new Set();
    const doppi = [];
    for (const v of voci) {
      if (visti.has(v.slug)) doppi.push(v.slug);
      visti.add(v.slug);
    }
    assert.deepEqual(doppi, [], 'slug ripetuti negli indici');
  });

  test('il titolo dell\'indice e l\'H1 del file dicono la stessa cosa', () => {
    const divergenti = [];
    for (const v of voci) {
      if (!fileDellaCartella.includes(v.slug)) continue; // già segnalato sopra
      const h1 = titoloDelFile(v.slug);
      if (h1 !== v.titolo) divergenti.push(`${v.slug}: indice «${v.titolo}» ≠ file «${h1}»`);
    }
    assert.deepEqual(divergenti, [], 'titoli divergenti fra indice e file');
  });

  test('ogni voce porta una regola; il solo titolo vale per quelle già in filo_design.txt', () => {
    const righe = indici[0].testo.split(/\r?\n/);
    const da = righe.findIndex((r) => r.startsWith('**Già in `filo_design.txt`**')) + 1;
    const a = righe.findIndex((r) => r === '**Le altre:**') + 1;
    assert.ok(da > 0 && a > da, 'mancano i due gruppi dell\'indice');
    const giaInDesign = (v) => v.file === 'PATTERNS.md' && v.n > da && v.n < a;
    assert.deepEqual(voci.filter((v) => !giaInDesign(v) && v.paroleFrase < 3).map((v) => `${v.slug} (${v.file} riga ${v.n})`), [], 'voci senza la frase con la regola');
    assert.deepEqual(voci.filter((v) => giaInDesign(v) && v.frase).map((v) => v.slug), [], 'la regola sta già in filo_design.txt: qui solo il titolo');
  });

  test('un controllo nominato da una voce esiste', () => {
    const nominati = voci.flatMap((v) => [...v.frase.matchAll(/`(tests\/[^`]+\.mjs)`/g)].map((m) => m[1]));
    assert.ok(nominati.length > 0);
    assert.deepEqual(nominati.filter((f) => !existsSync(join(ROOT, f))), []);
  });

  test('ogni racconto ha del contenuto sotto il titolo', () => {
    // Il corpo si misura SENZA il titolo e SENZA la riga che riporta
    // all'indice: quella riga la pretende il controllo qui sotto, quindi c'è
    // sempre, e contarla come contenuto rendeva questa verifica incapace di
    // diventare rossa — un racconto svuotato di tutto tranne titolo e ritorno
    // passava. Un controllo che non può fallire non è un controllo.
    const vuoti = fileDellaCartella.filter((slug) => {
      const contenuto = readFileSync(join(CARTELLA, `${slug}.md`), 'utf8');
      const corpo = contenuto
        .split(/\r?\n/)
        .slice(1)
        .filter((riga) => !riga.includes('](../PATTERNS.md)'))
        .join('\n');
      return corpo.trim().length === 0;
    });
    assert.deepEqual(vuoti, [], 'file in patterns/ con il solo titolo');
  });

  test('nessun rimando a un racconto che non esiste', () => {
    // Codice, spec e ruoli citano i pattern per percorso: un file rinominato
    // lascerebbe rimandi morti, e un rimando morto lo scopre solo chi lo segue.
    // La cartella dei racconti è dentro la battuta, non fuori: collegare il
    // racconto vicino è il modo naturale di legare due regole che si toccano,
    // e lì il rimando è relativo — `(<slug>.md)`, senza il prefisso — quindi va
    // cercato in tutte e due le forme o metà dei rimandi sfuggirebbe al
    // controllo proprio dove è più facile scriverne.
    const esistenti = new Set(fileDellaCartella);
    const salta = new Set(['node_modules', '.git', '.claude', 'dist', 'release']);
    const rimandi = [];
    const RIMANDO = /patterns\/([a-z0-9-]+)\.md/g;
    const RIMANDO_VICINO = /\]\(([a-z0-9-]+)\.md\)/g;
    const estensioni = ['.md', '.js', '.mjs', '.cjs', '.html', '.css', '.json', '.yml'];
    (function scendi(dir) {
      for (const voce of readdirSync(dir, { withFileTypes: true })) {
        if (voce.name.startsWith('.') || salta.has(voce.name)) continue;
        const percorso = join(dir, voce.name);
        if (voce.isDirectory()) { scendi(percorso); continue; }
        if (!estensioni.some((e) => voce.name.endsWith(e))) continue;
        const contenuto = readFileSync(percorso, 'utf8');
        const nome = percorso.slice(ROOT.length + 1);
        for (const m of contenuto.matchAll(RIMANDO)) {
          if (!esistenti.has(m[1])) rimandi.push(`${nome} → ${m[0]}`);
        }
        if (dir === CARTELLA) {
          for (const m of contenuto.matchAll(RIMANDO_VICINO)) {
            if (!esistenti.has(m[1])) rimandi.push(`${nome} → ${m[1]}.md (racconto vicino)`);
          }
        }
      }
    })(ROOT);
    assert.deepEqual(rimandi, [], 'rimandi a file di patterns/ che non esistono');
  });

  test('ogni racconto riporta all\'indice', () => {
    // Ai racconti si arriva anche di lato — da un commento nel codice, da una
    // ricerca — non solo dall'indice. Chi ci atterra così deve poter tornare
    // all'elenco delle altre regole senza sapere che esiste.
    const senzaRitorno = fileDellaCartella.filter((slug) => {
      const contenuto = readFileSync(join(CARTELLA, `${slug}.md`), 'utf8');
      return !contenuto.includes('](../PATTERNS.md)');
    });
    assert.deepEqual(senzaRitorno, [], 'racconti senza il rimando all\'indice');
  });

  test('nessun racconto rimanda a un altro per posizione', () => {
    // Finché i pattern stavano in un foglio solo, «il pattern qui sopra» si
    // seguiva scorrendo. Adesso ogni racconto è un file per conto suo: sopra e
    // sotto non c'è niente, e chi legge resta con un rimando che non può
    // seguire. Un pattern vicino si nomina e si linka.
    const POSIZIONALE = /(?:pattern|regola|sezione|racconto|rete di sicurezza)[^.]{0,60}?qui (?:sopra|sotto)|qui (?:sopra|sotto)[^.]{0,60}?(?:pattern|regola|sezione|racconto)/i;
    const colpevoli = [];
    for (const slug of fileDellaCartella) {
      const testoPiatto = readFileSync(join(CARTELLA, `${slug}.md`), 'utf8').replace(/\s+/g, ' ');
      const m = testoPiatto.match(POSIZIONALE);
      if (m) colpevoli.push(`${slug}: «${m[0].trim()}»`);
    }
    assert.deepEqual(colpevoli, [], 'rimandi per posizione fra racconti: nominali e linkali');
  });

  test('un racconto che nomina un altro pattern lo linka', () => {
    // Citare il titolo di un'altra regola senza il collegamento lascia il
    // lettore a cercarlo a mano nell'indice: il rimando c'è ma non si segue.
    const titoli = fileDellaCartella.map((slug) => ({ slug, titolo: titoloDelFile(slug) }));
    const scollegati = [];
    for (const { slug } of titoli) {
      const contenuto = readFileSync(join(CARTELLA, `${slug}.md`), 'utf8');
      for (const altro of titoli) {
        if (altro.slug === slug || !altro.titolo) continue;
        if (contenuto.includes(altro.titolo) && !contenuto.includes(`(${altro.slug}.md)`)) {
          scollegati.push(`${slug} nomina «${altro.titolo}» senza linkarlo`);
        }
      }
    }
    assert.deepEqual(scollegati, [], 'titoli di altri pattern citati senza collegamento');
  });

  test('i nomi dei file non tagliano una frase a metà', () => {
    // Il nome del file è quello che si legge nei commenti del codice e in
    // CLAUDE.md prima di aprirlo: è l'unica descrizione che arriva a chi passa
    // di lì. Tagliato a metà parola, o finito su «mai»/«non»/«che», si legge
    // come una regola rovesciata o monca.
    // La lista tiene dentro anche i verbi che da soli non dicono niente
    // ("deve", "puo", "vuole", "dire"…) e gli avverbi che reggono ciò che
    // segue ("solo", "sotto"): fermarsi ai soli articoli e congiunzioni
    // lasciava passare nomi come «…-il-menu-nativo-deve» o
    // «…-riportano-indietro-solo-cio», che sono frasi tagliate a metà.
    const APPESE = new Set(('e ed o od ma mai non che chi di da dal dallo dalla dai dagli dalle '
      + 'del dello della dei degli delle il lo la i gli le un uno una in con su per tra fra se si '
      + 'ci ne come quando dove al allo alla ai agli alle nel nello nella nei negli nelle sul '
      + 'sullo sulla sui sugli sulle a ad anche piu meno te ha va sta sono era '
      + 'deve devono puo possono vuole vogliono viene vengono resta restano stanno cio dire '
      + 'solo soltanto sotto sopra').split(' '));
    const male = [];
    for (const slug of fileDellaCartella) {
      const ultima = slug.split('-').pop();
      if (APPESE.has(ultima)) male.push(`${slug} (finisce su «${ultima}»)`);
      else if (ultima.length < 2) male.push(`${slug} (finisce su una lettera sola)`);
    }
    assert.deepEqual(male, [], 'nomi di file che lasciano la frase appesa');
  });

  test('gli indici restano corti, e il rosso dice quale voce accorciare', () => {
    assert.deepEqual(indici.flatMap((i) => troppoLungo(i)), [], 'indice troppo lungo');
    const sezioni = indici.flatMap((i) => i.testo.split(/\r?\n/).filter((riga) => /^#{2,6} /.test(riga)).map((r) => `${i.file}: ${r}`));
    assert.deepEqual(sezioni, [], 'un indice contiene sezioni: i racconti vanno in patterns/<slug>.md');
  });
});

describe('il controllo degli indici sa diventare rosso', () => {
  const riga = (slug, titolo, frase) => `- **[${titolo}](patterns/${slug}.md)**${frase ? ` — ${frase}` : ''}`;
  const parole = (n) => Array.from({ length: n }, (_, i) => `p${i}`).join(' ');
  const lungo = (righe, tetto = 2500) => troppoLungo({ file: 'X.md', testo: `# Indice\n\n${righe.join('\n')}\n`, tetto });

  test('una voce oltre 25 parole, o con una frase oltre 20, esce col nome', () => {
    assert.deepEqual(lungo([riga('a', 'Uno due tre quattro cinque', parole(20))]), []);
    assert.match(lungo([riga('a', 'Uno due tre quattro cinque sei', parole(20))])[0], /«Uno due tre quattro cinque sei»: 26 parole .*patterns\/a\.md/);
    assert.match(lungo([riga('b', 'Uno', parole(21))])[0], /«Uno»: 22 parole .*21 nella frase/);
  });

  test('sopra il tetto totale dice le voci più lunghe, e un\'introduzione da 120 parole non passa', () => {
    const r = lungo([riga('a', 'Corta'), riga('b', 'Lunga', parole(18))], 10);
    assert.match(r[0], /X\.md: 21 parole, tetto 10\..*«Lunga» \(19\), «Corta» \(1\)/);
    assert.match(lungo([parole(119)])[0], /120 parole fuori dalle voci/);
    assert.deepEqual(lungo([parole(118)]), []);
  });

  test('l\'indirizzo di un collegamento non conta, e un indice a CRLF ha le stesse voci', () => {
    assert.equal(contaParole('- **[Due parole](patterns/a-b-c.md)** — «ecco» = `x`'), 4);
    const t = `# I\n${riga('a', 'Uno', 'Fai così.')}\n${riga('b', 'Due')}\n`;
    assert.deepEqual(vociDi(t.replace(/\n/g, '\r\n')), vociDi(t));
    assert.deepEqual(vociDi(t).map((v) => [v.slug, v.titolo, v.frase]), [['a', 'Uno', 'Fai così.'], ['b', 'Due', '']]);
  });

  test('una voce scritta male si vede invece di sparire', () => {
    assert.equal(righeSospette('- [Senza grassetto](patterns/a.md) — x\n* **[Asterisco](patterns/b.md)** — x\n').length, 2);
  });
});

describe('scripts/pattern-dove.mjs', () => {
  // Una radice finta con ogni posto in cui può stare una regola, e una regola persa.
  const cartella = mkdtempSync(join(cartellaTemporanea(), 'pattern-dove-'));
  after(() => rmSync(cartella, { recursive: true, force: true }));
  const scrivi = (f, t) => { mkdirSync(dirname(join(cartella, f)), { recursive: true }); writeFileSync(join(cartella, f), t); };
  const racconto = (slug, titolo, ritorno = '') => scrivi(`patterns/${slug}.md`, `# ${titolo}\n\n[← Tutti i pattern](../PATTERNS.md)${ritorno}\n\nTesto.\n`);
  scrivi('PATTERNS.md', '# I\n\n- **[Nell\'indice](patterns/indice.md)** — Regola.\n');
  scrivi('PATTERNS-SICUREZZA.md', '# S\n\n- **[Di sicurezza](patterns/sicura.md)** — Regola.\n');
  scrivi('docs/sviluppo.md', '- [Una prova](../patterns/prova.md): regola.\n');
  racconto('indice', 'Nell\'indice', ', dove tiene anche [Unita](unita.md)');
  racconto('sicura', 'Di sicurezza');
  racconto('prova', 'Una prova');
  racconto('unita', 'Unita', ', dove sta sotto [Nell\'indice](indice.md)');
  racconto('unita-sicura', 'Unita sicura', '; nell\'indice di sicurezza sta sotto [Di sicurezza](sicura.md)');
  racconto('persa', 'Persa');
  racconto('unita-a-persa', 'Unita a persa', ', dove sta sotto [Persa](persa.md)');

  test('dice dove sta ognuna, e una che nessuno nomina è persa anche se ne tiene un\'altra', () => {
    const dove = Object.fromEntries(doveStanno(cartella).map((r) => [r.slug, r.sotto ? `${r.sotto}@${r.dove}` : r.dove]));
    assert.deepEqual(dove, {
      indice: 'PATTERNS.md', sicura: 'PATTERNS-SICUREZZA.md', prova: 'docs/sviluppo.md',
      unita: 'indice@PATTERNS.md', 'unita-sicura': 'sicura@PATTERNS-SICUREZZA.md', persa: null, 'unita-a-persa': 'persa@null',
    });
  });

  const lancia = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'pattern-dove.mjs'), ...args], { encoding: 'utf8' });

  test('dal comando: tutte quelle del repo, nessuna persa; con una parola solo quelle', () => {
    const tutte = lancia();
    assert.equal(tutte.status, 0, tutte.stdout.slice(-400) + tutte.stderr);
    assert.match(tutte.stdout, new RegExp(`\\n${fileDellaCartella.length} regole: `));
    const una = lancia('contenuto-di-un-utente-nel-prompt');
    assert.match(una.stdout, /→ unita a «Il canale fidato non trasporta testo di fuori», PATTERNS-SICUREZZA\.md\n\n1 regole/);
  });

  test('un commit che non c\'è o che manca non passa per «nessuna persa»', () => {
    assert.equal(lancia('--prima').status, 2);
    assert.equal(lancia('--prima', 'commit-che-non-c-e').status, 2);
  });
});
