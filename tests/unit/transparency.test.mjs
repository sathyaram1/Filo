// I documenti di trasparenza hanno una proprietà che il resto del codice non ha:
// se derivano dalla realtà, mentono su cosa fa Filo — ed è peggio che non
// averli. Questi test sorvegliano i modi in cui possono derivare.
//
// Il primo è il più importante: la sorgente sono i markdown in transparency/, e
// tutto il resto è generato. Se qualcuno tocca un .md e dimentica di rigenerare,
// la pagina dentro Filo e quella pubblica continuano a mostrare la versione
// vecchia — senza nessun segnale.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, cpSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { dirname, resolve, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function loadModules() {
  delete globalThis.SN_TRANSPARENCY;
  delete globalThis.SN_TRANSPARENCY_UI;
  const req = (p) => {
    const src = readFileSync(join(ROOT, p), 'utf8');
    // eslint-disable-next-line no-new-func
    new Function(src).call(globalThis);
  };
  req('src/shared/transparency.js');
  req('src/shared/transparencyUi.js');
  return { T: globalThis.SN_TRANSPARENCY, UI: globalThis.SN_TRANSPARENCY_UI };
}

test('i file generati sono allineati alla sorgente markdown', () => {
  // --check esce 1 se rigenerando cambierebbe qualcosa.
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-transparency.mjs'), '--check'], {
    cwd: ROOT, stdio: 'pipe',
  });
});

// #2236: html e testo stavano in una riga da 80.000 caratteri, e un diff la ripeteva intera per una frase cambiata.
test('nel modulo generato ogni riga di un documento sta su una riga sua', () => {
  const { T } = loadModules();
  const piuLunga = Math.max(...T.all().flatMap((d) => [d.html, d.text])
    .flatMap((s) => s.split('\n')).map((r) => JSON.stringify(`${r}\n`).length));
  const modulo = readFileSync(join(ROOT, 'src', 'shared', 'transparency.js'), 'utf8').split('\n');
  const lunghe = modulo.map((r, i) => [i + 1, r.length]).filter(([, n]) => n > piuLunga + 20);
  assert.deepEqual(lunghe, [], `righe più lunghe della riga più lunga di un documento (${piuLunga})`);
  const privacy = T.get('privacy');
  assert.ok(privacy.text.split('\n').length > 20 && privacy.html.includes('\n<'), 'il testo ricomposto ha perso gli a capo');
});

test('il modulo espone i documenti con i campi che le tre superfici usano', () => {
  const { T, UI } = loadModules();
  assert.ok(T, 'SN_TRANSPARENCY non registrato');
  assert.ok(UI && typeof UI.applyGlossary === 'function', 'SN_TRANSPARENCY_UI incompleto');
  assert.ok(T.ids().includes('models'), 'manca il documento sui modelli');

  for (const doc of T.all()) {
    assert.ok(doc.title, `${doc.id}: manca il titolo`);
    assert.ok(doc.updated, `${doc.id}: manca la data di revisione`);
    assert.ok(doc.html.length > 500, `${doc.id}: html sospettosamente corto`);
    assert.ok(doc.text.length > 500, `${doc.id}: testo per l'agente sospettosamente corto`);
    assert.ok(doc.sections.length > 0, `${doc.id}: nessuna sezione con ancora`);
    // Il testo per l'agente non deve portarsi dietro i fine riga di Windows né i
    // separatori del markdown: su una macchina con git in CRLF il generatore
    // produceva un testo diverso dalla stessa sorgente, e il controllo di
    // allineamento diventava rosso dopo un rebase senza che nessuno avesse
    // toccato il documento.
    assert.ok(!doc.text.includes('\r'), `${doc.id}: fine riga Windows nel testo per l'agente`);
    assert.ok(!/^---\s*$/m.test(doc.text), `${doc.id}: separatore markdown rimasto nel testo per l'agente`);
  }
});

test('ogni riferimento nel testo ha una voce nell\'elenco delle fonti', () => {
  const { T } = loadModules();
  for (const doc of T.all()) {
    const refs = [...doc.html.matchAll(/href="#fonte-(\d+)"/g)].map((m) => Number(m[1]));
    assert.ok(refs.length > 0, `${doc.id}: nessun riferimento numerato`);
    const max = Math.max(...refs);
    assert.equal(doc.sources.length, max,
      `${doc.id}: il testo cita fino alla fonte ${max} ma l'elenco ne ha ${doc.sources.length}`);
    for (let n = 1; n <= doc.sources.length; n++) {
      assert.ok(doc.html.includes(`id="fonte-${n}"`), `${doc.id}: manca l'ancora della fonte ${n}`);
    }
  }
});

test('le fonti sono URL http(s) e URL uguali condividono lo stesso numero', () => {
  const { T } = loadModules();
  for (const doc of T.all()) {
    const seen = new Set();
    for (const s of doc.sources) {
      assert.match(s.url, /^https?:\/\//, `${doc.id}: fonte non http(s): ${s.url}`);
      assert.ok(!seen.has(s.url), `${doc.id}: ${s.url} compare due volte con numeri diversi`);
      seen.add(s.url);
      assert.ok(s.label.trim(), `${doc.id}: fonte senza etichetta (${s.url})`);
    }
  }
});

test('il corsivo è riservato alle glosse: i documenti non ne usano altro', () => {
  // L'affordance della glossa è il corsivo. Se il markdown usa il corsivo per
  // altro (titoli di paper, citazioni), il lettore passa il mouse e non succede
  // niente: l'affordance mente. Vedi transparency/glossary.json.
  const md = readFileSync(join(ROOT, 'transparency', 'models.md'), 'utf8')
    .replace(/^---[\s\S]*?^---$/m, '');   // via il front matter
  const italics = md.match(/(^|[^*])\*[^*\n][^\n]*?\*($|[^*])/g) || [];
  assert.equal(italics.length, 0,
    `il documento usa il corsivo per altro (${italics.length} occorrenze): ${italics.slice(0, 3).join(' / ')}`);
});

test('ogni voce del glossario è spiegata in una riga sola', () => {
  const { T } = loadModules();
  const entries = Object.entries(T.GLOSSARY);
  assert.ok(entries.length >= 5, 'glossario troppo scarno per essere utile');
  for (const [term, gloss] of entries) {
    assert.ok(!term.startsWith('_'), `la chiave interna "${term}" è finita nel glossario pubblico`);
    assert.ok(gloss.length > 20, `"${term}": glossa troppo corta per spiegare qualcosa`);
    assert.ok(gloss.length < 320, `"${term}": glossa troppo lunga per un riquadro al passaggio del mouse`);
    assert.ok(!/\n/.test(gloss), `"${term}": la glossa deve stare su una riga`);
  }
});

test('asText dà all\'agente il documento intero, e l\'indice se non sa quale chiedere', () => {
  const { T } = loadModules();
  const text = T.asText('models');
  assert.match(text, /Politica sui modelli/);
  assert.match(text, /Anthropic/);
  assert.match(text, /Fonti:/, 'l\'agente deve vedere anche da dove vengono le affermazioni');
  // Senza id (o con uno inventato) torna l'indice, non una stringa vuota: così
  // l'agente sceglie invece di rispondere a memoria.
  for (const q of ['', 'inesistente']) {
    const idx = T.asText(q);
    assert.match(idx, /models/, `asText(${JSON.stringify(q)}) deve elencare i documenti disponibili`);
  }
});

// #3271: la privacy diceva un modello e il testo andava a un altro, cambiato fra i predefiniti senza toccare la pagina.
test('il modello della corsia veloce si nomina dove il documento ne parla, e se quello in uso è un altro si dice l\'altro', () => {
  const { T } = loadModules();
  for (const id of ['models', 'privacy', 'privacy-completa']) {
    const doc = T.get(id);
    const voce = (doc.modelli || []).find((m) => m.funzione === 'filo_chat_corsia');
    assert.ok(voce, `«${id}» non nomina il modello della corsia veloce`);
    assert.ok(doc.html.includes(`data-modello="${voce.funzione}"`) && T.asText(id).includes(voce.nome));
    assert.equal(T.asText(id, { filo_chat_corsia: voce.diSerie }), T.asText(id));
    const altro = T.asText(id, { filo_chat_corsia: 'typesafe/jev-1.14' });
    assert.ok(altro.includes('typesafe/jev-1.14') && !altro.includes(voce.nome), `«${id}» dice ancora ${voce.nome}`);
    // Fuori da Filo non c'è un modello in uso da chiedere: resta il nome, senza segni.
    const sito = readFileSync(join(ROOT, 'site', 'transparency', `${id}.html`), 'utf8');
    assert.ok(sito.includes(voce.nome) && !sito.includes('data-modello'));
  }
  // Il nome scritto a mano accanto alla corsia è la porta da cui la pagina invecchia.
  for (const id of ['privacy', 'privacy-completa']) assert.doesNotMatch(T.asText(id), /\bJev\b|TypeSafe/);
});

test('la pagina pubblica è autonoma: niente richieste a domini esterni per rendersi', () => {
  const p = join(ROOT, 'site', 'transparency', 'models.html');
  assert.ok(existsSync(p), 'la pagina pubblica non è stata generata');
  const html = readFileSync(p, 'utf8');
  assert.ok(!/<link[^>]+href="https?:/i.test(html), 'la pagina carica un foglio di stile esterno');
  assert.ok(!/<script[^>]+src=/i.test(html), 'la pagina carica uno script esterno');
  assert.match(html, /viewport/, 'manca il meta viewport: sul telefono sarebbe illeggibile');
  // Le fonti sono link veri e verificabili, non testo morto.
  assert.match(html, /rel="noopener noreferrer"/);
});

test('la navigazione elenca tutte e quattro le aree, anche quelle non ancora scritte', () => {
  const { T } = loadModules();
  const ids = T.NAV.map((n) => n.id);
  assert.deepEqual(ids, ['models', 'privacy', 'privacy-completa', 'security', 'business']);
  // Nascondere le aree mancanti darebbe l'impressione che Filo non abbia niente
  // da dire su privacy o sicurezza: restano visibili e spente finché non ci sono.
  const html = readFileSync(join(ROOT, 'site', 'transparency', 'models.html'), 'utf8');
  for (const n of T.NAV) assert.ok(html.includes(n.label), `la navigazione non mostra "${n.label}"`);
  assert.match(html, /is-soon/, 'le aree non ancora scritte devono comparire spente');
});

// #515 — La barra è l'unica strada per scoprire che un documento esiste senza
// che qualcuno ti passi l'indirizzo. Era un elenco di quattro nomi scritto a
// mano: un documento su un tema non previsto sarebbe esistito in chat, avrebbe
// avuto la sua pagina, e sfogliando non l'avrebbe trovato nessuno.
test('un documento scritto ha sempre la sua voce nella barra', () => {
  const { T } = loadModules();
  const voci = T.NAV.map((n) => n.id);
  for (const id of T.ids()) {
    assert.ok(voci.includes(id), `il documento "${id}" esiste ma non compare nella barra`);
  }
});

test('nessuna voce della barra è un vicolo cieco: anche le aree non scritte hanno la loro pagina', () => {
  const { T } = loadModules();
  for (const n of T.NAV) {
    const pagina = join(ROOT, 'site', 'transparency', `${n.id}.html`);
    assert.ok(existsSync(pagina), `"${n.label}" è nella barra ma sul sito non ha nessuna pagina: 404`);
  }
  const mancante = T.NAV.find((n) => !T.ids().includes(n.id));
  if (!mancante) return;
  const vuota = readFileSync(join(ROOT, 'site', 'transparency', `${mancante.id}.html`), 'utf8');
  if (mancante.nota) assert.ok(vuota.includes(mancante.nota), 'la pagina di un\'area non scritta non porta la sua nota');
  else assert.match(vuota, /non è ancora scritta/, 'la pagina di un\'area non scritta non lo dice');
  assert.match(vuota, /models\.html/, 'la pagina di un\'area non scritta non porta a quello che c\'è');
});

// #951 — Privacy e Sicurezza sono scritte: la loro pagina pubblica ha il documento, non il segnaposto.
test('privacy e sicurezza hanno il loro documento, sulla pagina e per l\'agente', () => {
  const { T } = loadModules();
  for (const [id, titolo] of [['privacy', 'Privacy'], ['privacy-completa', 'Privacy, tutti i dettagli'], ['security', 'Sicurezza']]) {
    const doc = T.get(id);
    assert.ok(doc, `il documento "${id}" non esiste`);
    assert.equal(doc.title, titolo);
    assert.ok(doc.sections.some((s) => s.title === 'I punti deboli'), `"${id}": manca la sezione dei punti deboli`);
    const pagina = readFileSync(join(ROOT, 'site', 'transparency', `${id}.html`), 'utf8');
    assert.doesNotMatch(pagina, /non è ancora scritta/, `"${id}": la pagina pubblica è ancora il segnaposto`);
    assert.match(pagina, /id="i-punti-deboli"/, `"${id}": la pagina pubblica non ha il documento`);
    assert.doesNotMatch(T.asText(id), /NON esiste/, `"${id}": l'agente riceve un no`);
    assert.doesNotMatch(doc.text, /NOTE DI LAVORO|BOZZA|\[NOTA/, `"${id}": è rimasto un pezzo della bozza`);
  }
  assert.match(T.asText('security'), /SHA-256/, 'il documento sulla sicurezza non dice come controllare il file scaricato');
});

// #1407: la sezione diceva solo dove gira il codice, e chi leggeva credeva in Europa anche i dati.
test('la privacy dice dove sta ogni parte del server', () => {
  const { T } = loadModules();
  const t = T.get('privacy-completa').text;
  const sezione = t.slice(t.indexOf('\nIl server di Filo\n'), t.indexOf('\nI feedback\n'));
  const dove = { 'Il codice': /Belgio/, 'Il database': /Stati Uniti|Europa/, 'Gli allegati dei feedback': /Stati Uniti.*Carolina del Sud.*us-east1/, 'Le identità': /Stati Uniti/ };
  for (const [parte, posto] of Object.entries(dove)) {
    const voce = sezione.split('\n').find((r) => r.startsWith(`- ${parte} `));
    assert.ok(voce, `la sezione sul server non ha la voce «${parte}»`);
    assert.match(voce, posto, `«${parte}»: la voce non dice dove sta`);
  }
});

test('un comando fra apici inversi si legge come codice sulla pagina e senza segni per l\'agente', () => {
  const { tmp, leggi } = generaCopia({
    'zz-codice.md': [
      '---', 'id: zz-codice', 'title: Codice', 'order: 50', '---',
      '', 'Scrivi `certutil -hashfile <file> SHA256` e poi **guarda** [qui](https://example.com/x).', '',
    ],
  });
  const html = leggi('site', 'transparency', 'zz-codice.html');
  assert.ok(html.includes('<code>certutil -hashfile &lt;file&gt; SHA256</code>'), 'il comando non è reso come codice');
  assert.ok(!html.includes('`'), 'sulla pagina sono rimasti gli apici inversi');
  const testo = leggi('src', 'shared', 'transparency.js');
  assert.ok(testo.includes('Scrivi certutil -hashfile <file> SHA256 e poi guarda qui [1]'), 'il testo per il modello non è pulito');
  togliCartella(tmp);
});

test('la barra si deriva dai documenti: uno nuovo e non previsto ci finisce da sé', () => {
  // La prova gira il generatore su una COPIA, con un documento su un tema che
  // nessuno aveva annunciato: se la barra tornasse un elenco fisso, quel
  // documento sparirebbe dalla navigazione senza che niente lo dica.
  const tmp = cartellaTemporanea('filo-trasparenza-');
  mkdirSync(join(tmp, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'scripts', 'build-transparency.mjs'), join(tmp, 'scripts', 'build-transparency.mjs'));
  cpSync(join(ROOT, 'transparency'), join(tmp, 'transparency'), { recursive: true });
  mkdirSync(join(tmp, 'src', 'styles'), { recursive: true });
  cpSync(join(ROOT, 'src', 'styles', 'transparency.css'), join(tmp, 'src', 'styles', 'transparency.css'));
  writeFileSync(join(tmp, 'transparency', 'dati.md'), [
    '---', 'id: dati', 'title: I tuoi dati', 'nav: Dati',
    'subtitle: Dove finiscono i dati di chi usa Filo.', 'updated: 2026-09-22', 'order: 5', '---',
    '', 'Filo tiene i tuoi dati sul tuo computer.', '', '## Cosa esce da qui', '', 'Solo quello che chiedi tu.', '',
  ].join('\n'), 'utf8');

  execFileSync(process.execPath, [join(tmp, 'scripts', 'build-transparency.mjs')], { encoding: 'utf8' });

  const modulo = readFileSync(join(tmp, 'src', 'shared', 'transparency.js'), 'utf8');
  assert.match(modulo, /"label": "Dati"/, 'un documento nuovo non entra nella barra');
  const barra = readFileSync(join(tmp, 'site', 'transparency', 'models.html'), 'utf8')
    .split('<nav class="sn-nav">')[1].split('</nav>')[0];
  assert.ok(barra.includes('dati.html'), 'sul sito la barra non porta al documento nuovo');
  togliCartella(tmp);
});

// #515 — Terza copia dello stesso elenco: il manifesto che l'assistente consulta quando gli si chiede
// cosa sa fare è scritto a mano, quindi si confronta coi documenti scritti e con le aree annunciate.
function voceManifesto() {
  delete globalThis.SN_CAPABILITIES;
  // eslint-disable-next-line no-new-func
  new Function(readFileSync(join(ROOT, 'src', 'shared', 'capabilities.js'), 'utf8')).call(globalThis);
  const voce = globalThis.SN_CAPABILITIES.all().find((c) => c.id === 'transparency-docs');
  assert.ok(voce, 'il manifesto non parla più dei documenti di trasparenza: aggiorna questo test');
  return voce;
}

// La parola più lunga dell'etichetta riconosce l'area senza imporre come è scritta la frase.
const parolaDi = (label) => label.split(/\s+/).sort((a, b) => b.length - a.length)[0].toLowerCase();

// Vuoto se il manifesto dice il vero: dopo l'indirizzo della pagina le sezioni scritte, nell'ordine
// della barra; la frase «in arrivo» nomina tutte e sole le mancanti; le citazioni sono le note di oggi.
function divergenzeManifesto(T, voce) {
  const problemi = [];
  const scritte = T.NAV.filter((n) => T.ids().includes(n.id));
  const mancanti = T.NAV.filter((n) => !T.ids().includes(n.id));
  const elenco = /transparency\.html \(([^)]*)\)/.exec(voce.invoke);
  // Un nome con la virgola dentro («Privacy, tutti i dettagli») si scrive fra caporali.
  const dichiarate = elenco ? (elenco[1].match(/«[^»]*»|[^,«]+/g) || []).flatMap((s) => (/^\s*«/.test(s) ? [s] : s.split(/\s+e\s+/)))
    .map((s) => s.trim().replace(/^«|»$/g, '')).filter(Boolean) : [];
  const attese = scritte.map((n) => n.label);
  if (dichiarate.join('|') !== attese.join('|')) {
    problemi.push(`«invoke» elenca le sezioni (${dichiarate.join(', ')}), quelle scritte sono (${attese.join(', ')})`);
  }
  const frase = ((/([^.]*\bin arrivo\b[^.]*)\./.exec(voce.desc) || [])[1] || '').toLowerCase();
  for (const n of mancanti) {
    if (!frase.includes(parolaDi(n.label))) problemi.push(`«desc» non dice che "${n.label}" è in arrivo`);
  }
  for (const n of scritte) {
    if (frase.includes(parolaDi(n.label))) problemi.push(`«desc» annuncia in arrivo "${n.label}", che è scritta`);
  }
  if (frase && !mancanti.length) problemi.push('«desc» annuncia sezioni in arrivo, e sono tutte scritte');
  const note = T.conNota().map((n) => n.nota);
  for (const nota of note) {
    if (!voce.desc.includes(`«${nota}»`)) problemi.push(`«desc» non riporta la nota com'è: «${nota}»`);
  }
  for (const [, c] of voce.desc.matchAll(/«([^»]+)»/g)) {
    if (!note.includes(c)) problemi.push(`«desc» cita «${c}», che non è più la nota di nessuna sezione`);
  }
  return problemi;
}

test('il manifesto delle capacità nomina le sezioni scritte e annuncia le mancanti', () => {
  const { T } = loadModules();
  const problemi = divergenzeManifesto(T, voceManifesto());
  assert.deepEqual(problemi, [], 'la voce transparency-docs del manifesto non segue i documenti: '
    + 'aggiorna l\'elenco delle sezioni e il racconto di cosa c\'è in ognuna');
});

// Il manifesto fermo e i documenti che cambiano: il confronto deve accorgersene in ogni verso.
test('il confronto col manifesto si accorge di un documento scritto o tolto', () => {
  const { T } = loadModules();
  const voce = voceManifesto();
  const doc = (id, titolo, ...meta) => ['---', `id: ${id}`, `title: ${titolo}`, ...meta, 'updated: 2026-12-01', '---',
    '', 'Testo.', '', '## Una sezione', '', 'Altro testo.', ''];
  const ultimo = T.all()[T.all().length - 1];
  const fileDi = (id) => readdirSync(join(ROOT, 'transparency')).filter((f) => f.endsWith('.md'))
    .find((f) => (/^id:\s*(\S+)/m.exec(readFileSync(join(ROOT, 'transparency', f), 'utf8')) || [])[1] === id);
  const casi = [
    { cosa: 'scritto un documento che nessuno aveva annunciato', etichetta: 'Dati',
      extra: { 'zz-dati.md': doc('zz-dati', 'I tuoi dati', 'nav: Dati', 'order: 50') } },
    { cosa: `tolto il documento "${ultimo.id}"`, etichetta: T.NAV.find((n) => n.id === ultimo.id).label,
      togli: [fileDi(ultimo.id)] },
  ];
  const annunciata = T.NAV.find((n) => !T.ids().includes(n.id));
  if (annunciata) {
    casi.push({ cosa: `scritta la sezione annunciata "${annunciata.label}"`, etichetta: annunciata.label,
      extra: { [`zz-${annunciata.id}.md`]: doc(annunciata.id, annunciata.label) } });
  }
  for (const c of casi) {
    const { tmp, leggi } = generaCopia(c.extra || {}, c.togli);
    const ctx = {};
    vm.runInNewContext(leggi('src', 'shared', 'transparency.js'), ctx);
    togliCartella(tmp);
    const problemi = divergenzeManifesto(ctx.SN_TRANSPARENCY, voce);
    assert.ok(problemi.some((p) => p.includes(c.etichetta)),
      `${c.cosa} e il manifesto è rimasto com'era, ma il confronto non se ne accorge: ${problemi.join('; ') || 'nessuna divergenza'}`);
  }
});

// #515 — La bugia non stava nella pagina (che le quattro aree le mostra, e
// spegne quelle non scritte) ma nel PROMPT: lo strumento LEGGI_TRASPARENZA
// dichiarava al modello quattro documenti quando ne esisteva uno. A «che fine
// fanno i miei dati?» l'agente chiedeva «privacy» e tornava a mani vuote.
// L'elenco adesso lo deriva da qui, e questi due test sorvegliano la derivazione
// nei due versi: niente di promesso in più, niente di scritto dimenticato.
function loadTools() {
  delete globalThis.SN_ACTION_TOOLS;
  const src = readFileSync(join(ROOT, 'src', 'shared', 'actionTools.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(src).call(globalThis);
  return globalThis.SN_ACTION_TOOLS;
}

// filo_su_di_se(documento): la sua riga nella descrizione dello strumento e il parametro `doc`.
function toolTrasparenza() {
  const Tools = loadTools();
  const def = Tools.definitions().find((d) => d.function.name === 'filo_su_di_se');
  assert.ok(def, 'filo_su_di_se non è più uno strumento del modello');
  const riga = def.function.description.split('\n').find((r) => r.startsWith('- documento('));
  assert.ok(riga, 'filo_su_di_se(documento) non c\'è più');
  return { description: riga, parameters: { properties: { doc: { description: '', ...def.function.parameters.properties.doc } } } };
}

test('lo strumento della chat promette esattamente i documenti che esistono', () => {
  const { T } = loadModules();
  const fn = toolTrasparenza();
  const ids = T.ids();
  assert.ok(ids.length, 'nessun documento di trasparenza: il test non prova niente');
  // Una sezione non scritta con la sua nota si legge come un documento (#888).
  const leggibili = ids.concat(T.conNota().map((n) => n.id));
  assert.deepEqual(fn.parameters.properties.doc.enum, leggibili,
    'i valori ammessi dello strumento non sono i documenti che esistono più le sezioni con una nota');

  const promesso = `${fn.description} ${fn.parameters.properties.doc.description}`;
  for (const n of T.NAV) {
    const re = new RegExp(`(^|[^a-z0-9_-])${n.id}([^a-z0-9_-]|$)`, 'i');
    if (leggibili.includes(n.id)) {
      assert.match(promesso, re, `il documento "${n.id}" si può leggere ma il prompt non lo nomina`);
    } else {
      assert.doesNotMatch(promesso, re,
        `il prompt promette il documento "${n.id}", che nessuno ha scritto: l'agente lo chiederà e tornerà a mani vuote`);
    }
  }
});

test('un documento previsto ma non scritto: asText lo dice, e lo dice col suo nome', () => {
  const { T } = loadModules();
  const mancanti = T.NAV.filter((n) => !n.nota).map((n) => n.id).filter((id) => !T.ids().includes(id));
  // Senza sezioni mute resta da provare il nome che nessuno ha previsto: anche lì un no esplicito.
  for (const id of mancanti.length ? mancanti : ['bilancio']) {
    const risposta = T.asText(id);
    assert.match(risposta, new RegExp(id), `la risposta non nomina "${id}": l'agente non sa cosa è mancato`);
    assert.match(risposta, /NON esiste/, `"${id}": la risposta non dice che il documento non c'è`);
    assert.match(risposta, /memoria/, `"${id}": manca l'istruzione a non ricostruirlo a memoria`);
  }
  // L'indice (nessun id chiesto) resta un esito legittimo, non un errore.
  assert.doesNotMatch(T.asText(''), /NON esiste/);
});

// #888 — A «quanto costa Filo?» la chat rispondeva «non esiste ancora», mentre
// l'owner ha una risposta: arriverà coi pagamenti, intanto è tutto offerto.
// La nota sta in un posto solo e arriva identica a pagina, sito, chat e manifesto.
test('una sezione non scritta con la sua nota: la chat riceve la nota, non un «non esiste»', () => {
  const { T } = loadModules();
  const conNota = T.conNota();
  assert.deepEqual(conNota.map((n) => n.id), ['business'], 'la nota su come si sostiene non c\'è più: aggiorna questo test');
  for (const n of conNota) {
    assert.ok(!T.ids().includes(n.id), `"${n.id}" ha un documento scritto e porta ancora la nota`);
    assert.equal(T.nota(n.id), n.nota);
    assert.equal(T.nota(` ${n.id.toUpperCase()} `), n.nota, 'la nota non si trova col nome scritto come lo scrive il modello');
    const risposta = T.asText(n.id);
    assert.ok(risposta.includes(n.nota), `"${n.id}": la chat non riceve la nota intera`);
    assert.doesNotMatch(risposta, /NON esiste/, `"${n.id}": la chat riceve ancora «non esiste»`);
    assert.match(risposta, /così com'è/, `"${n.id}": manca l'istruzione a riferirla senza aggiungere`);
  }
  for (const n of T.NAV.filter((v) => !v.nota)) assert.equal(T.nota(n.id), '', `"${n.id}" ha una nota che nessuno ha scritto`);
  assert.equal(T.nota('inesistente'), '');
  // L'indice dice che la sezione con la nota si può leggere.
  assert.match(T.asText(''), /business \(Come si sostiene\)/);
});

// Il modello ripete il nome che legge nella barra: chiesto così, non è un documento che «non esiste».
test('una sezione chiesta col nome della barra o col titolo è la stessa sezione', () => {
  const { T } = loadModules();
  for (const v of T.NAV) {
    for (const nome of [v.label, ` ${v.label.toUpperCase()} `, `«${v.label}»`]) {
      assert.equal(T.idDi(nome), v.id, `«${nome}» non porta a "${v.id}"`);
      assert.doesNotMatch(T.asText(nome), /NON esiste/, `chiesto «${nome}», la chat riceve «non esiste»`);
      if (v.nota) assert.ok(T.asText(nome).includes(v.nota), `chiesto «${nome}», la chat non riceve la nota`);
      else if (T.get(v.id)) assert.equal(T.get(nome), T.get(v.id));
    }
  }
  for (const d of T.all()) assert.equal(T.get(d.title), d, `il titolo «${d.title}» non porta al suo documento`);
  assert.equal(T.idDi('costi'), '');
  assert.match(T.asText('costi'), /NON esiste/);
});

test('la nota sul sito: al posto di «non ancora scritta», escapata, e privacy e sicurezza restano com\'erano', () => {
  const { T } = loadModules();
  for (const n of T.NAV.filter((v) => !T.ids().includes(v.id))) {
    const html = readFileSync(join(ROOT, 'site', 'transparency', `${n.id}.html`), 'utf8');
    const corpo = html.split('<h1>')[1];
    if (n.nota) {
      const resa = n.nota.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      assert.ok(corpo.includes(`<p>${resa}</p>`), `"${n.id}": sul sito la nota non c'è`);
      assert.ok(html.includes(`<meta name="description" content="${resa}" />`), `"${n.id}": l'anteprima del link non porta la nota`);
      assert.doesNotMatch(corpo, /non è ancora scritta/, `"${n.id}": la pagina dice ancora solo «non ancora scritta»`);
    } else {
      assert.match(corpo, /<p class="sn-doc-sub">Questa sezione non è ancora scritta\.<\/p>/, `"${n.id}": la pagina è cambiata`);
      assert.match(corpo, /Quello che c’è scritto: /);
    }
    assert.match(corpo, /models\.html/, `"${n.id}": la pagina non porta più a quello che c'è scritto`);
  }
});

test('quando il documento arriva, la nota sparisce da sola', () => {
  const { tmp, leggi } = generaCopia({
    'business.md': [
      '---', 'id: business', 'title: Come si sostiene Filo', 'updated: 2026-12-01', '---',
      '', 'Filo costa tanto così.', '', '## Dove vanno i soldi', '', 'Qui.', '',
    ],
  });
  const modulo = leggi('src', 'shared', 'transparency.js');
  const nav = JSON.parse(/const NAV = (\[[\s\S]*?\]);/.exec(modulo)[1]);
  assert.ok(nav.every((n) => !n.nota), 'il documento è scritto ma la barra si porta dietro la nota');
  const pagina = leggi('site', 'transparency', 'business.html');
  assert.match(pagina, /Filo costa tanto così/);
  assert.doesNotMatch(pagina, /Fino ad allora è tutto offerto/);
  togliCartella(tmp);
});

test('i documenti citati per nome nel prompt di accoglienza esistono', () => {
  // Stessa classe di bug da un'altra porta: l'accoglienza dice all'agente di
  // leggere il documento "models" prima di rispondere. Un documento rinominato
  // lascerebbe l'istruzione a puntare nel vuoto, in silenzio.
  const { T } = loadModules();
  const src = readFileSync(join(ROOT, 'src', 'shared', 'onboarding.js'), 'utf8');
  const citati = [...src.matchAll(/filo_su_di_se\(documento\)\s+doc\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(citati.length, 'l\'accoglienza non cita più nessun documento: aggiorna questo test');
  for (const id of citati) {
    assert.ok(T.ids().includes(id), `l'accoglienza manda l'agente a leggere "${id}", che non esiste`);
  }
});

// Genera su una COPIA del repo, coi markdown in più (e senza quelli tolti) che la prova vuole.
function generaCopia(extra, togli = []) {
  const tmp = cartellaTemporanea('filo-trasparenza-');
  mkdirSync(join(tmp, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'scripts', 'build-transparency.mjs'), join(tmp, 'scripts', 'build-transparency.mjs'));
  cpSync(join(ROOT, 'transparency'), join(tmp, 'transparency'), { recursive: true });
  mkdirSync(join(tmp, 'src', 'styles'), { recursive: true });
  cpSync(join(ROOT, 'src', 'styles', 'transparency.css'), join(tmp, 'src', 'styles', 'transparency.css'));
  for (const [nome, righe] of Object.entries(extra)) {
    writeFileSync(join(tmp, 'transparency', nome), righe.join('\n'), 'utf8');
  }
  for (const nome of togli) rmSync(join(tmp, 'transparency', nome));
  execFileSync(process.execPath, [join(tmp, 'scripts', 'build-transparency.mjs')], { encoding: 'utf8' });
  const leggi = (...p) => readFileSync(join(tmp, ...p), 'utf8');
  return { tmp, leggi };
}

// #515 — Un documento scritto in un'area annunciata decide lui nome corto e
// posto nella barra: l'area era solo il segnaposto.
test('un documento scritto in un\'area annunciata porta nella barra il suo nome e il suo posto', () => {
  const { tmp, leggi } = generaCopia({
    'privacy.md': [
      '---', 'id: privacy', 'title: Dove finiscono i tuoi dati', 'nav: I tuoi dati',
      'subtitle: Cosa esce dal tuo computer.', 'updated: 2026-09-26', 'order: 9', '---',
      '', 'Filo tiene i tuoi dati sul tuo computer.', '', '## Cosa esce da qui', '', 'Solo quello che chiedi tu.', '',
    ],
  });
  const modulo = leggi('src', 'shared', 'transparency.js');
  const nav = JSON.parse(/const NAV = (\[[\s\S]*?\]);/.exec(modulo)[1]);
  assert.deepEqual(nav.map((n) => n.label), ['Modelli', 'Privacy, tutti i dettagli', 'Sicurezza', 'Come si sostiene', 'I tuoi dati'],
    'la barra non usa il nome corto e l\'ordine che il documento si dà');
  const barra = leggi('site', 'transparency', 'models.html').split('<nav class="sn-nav">')[1].split('</nav>')[0];
  assert.ok(barra.includes('>I tuoi dati<'), 'sul sito la barra tiene il nome dell\'area invece di quello del documento');
  togliCartella(tmp);
});

// #515 — L'etichetta di una fonte veniva presa dal testo già escapato: sulla
// pagina si leggeva «&quot;», e il modello la citava così.
test('le fonti si leggono come testo, sulla pagina e per il modello', () => {
  const { T } = loadModules();
  const entita = /&(quot|amp|lt|gt|apos|nbsp|#\d+|#x[0-9a-f]+);/i;
  for (const d of T.all()) {
    assert.doesNotMatch(d.text, entita, `"${d.id}": il testo per il modello contiene entità HTML`);
    assert.doesNotMatch(d.html, /&amp;(quot|#39|lt|gt|amp);/, `"${d.id}": sulla pagina un'entità escapata due volte`);
  }
  // L'escape resta: un'etichetta con dentro del markup non diventa markup.
  const { tmp, leggi } = generaCopia({
    'zz-prova.md': [
      '---', 'id: zz-prova', 'title: Prova', 'order: 50', '---',
      '', 'Un [titolo "tra virgolette" con <b>markup</b> e l\'apostrofo](https://example.com/a?x=1&y=2).', '',
    ],
  });
  const html = leggi('site', 'transparency', 'zz-prova.html');
  const voce = html.split('id="fonte-1"')[1].split('</li>')[0];
  assert.ok(voce.includes('&quot;tra virgolette&quot; con &lt;b&gt;markup&lt;/b&gt; e l&#39;apostrofo'), `fonte resa male: ${voce}`);
  assert.ok(voce.includes('href="https://example.com/a?x=1&amp;y=2"'), `indirizzo della fonte reso male: ${voce}`);
  const testo = leggi('src', 'shared', 'transparency.js');
  assert.ok(testo.includes('[1] titolo \\"tra virgolette\\" con <b>markup</b> e l\'apostrofo — https://example.com/a?x=1&y=2'),
    'il testo per il modello non riporta la fonte com\'è scritta');
  togliCartella(tmp);
});

// #515 — Presentato col sottotitolo («le motivazioni etiche…»), il documento
// sui modelli sembrava non rispondere a «che fine fanno i miei dati?».
// Da #1564 i titoli delle sezioni non stanno nello strumento (tetto degli strumenti): ogni documento ci sta col suo
// titolo, dal registro; una frase scritta a mano sugli argomenti lasciava fuori la Sicurezza.
test('lo strumento dice al modello di cosa parlano i documenti, e di leggerli prima di rispondere', () => {
  const { T } = loadModules();
  const fn = toolTrasparenza();
  for (const d of T.all()) {
    if (d.subtitle) {
      assert.ok(!fn.description.includes(d.subtitle), `"${d.id}": presentato con la frase scritta per la pagina`);
    }
    assert.ok(fn.description.includes(`${d.id} «${d.title}»`), `"${d.id}": manca il suo titolo`);
  }
  assert.match(fn.description, /security «Sicurezza»/);
  assert.match(fn.description, /leggilo prima di rispondere/);
});

// #1483 — Un link fra documenti si scrive col solo id: dentro Filo cambia la query, sul sito il file, per
// l'agente dice quale documento leggere. Non è una fonte numerata.
test('i link della Privacy breve portano alla politica sui modelli e alla pagina completa, in app, sul sito e per l\'agente', () => {
  const { T } = loadModules();
  const breve = T.get('privacy');
  assert.match(breve.html, /<a class="sn-doc-link" href="\?doc=models">politica sui modelli<\/a>/);
  assert.match(breve.html, /<a class="sn-doc-link" href="\?doc=privacy-completa">Tutti i dettagli<\/a>/);
  assert.ok(!breve.sources.some((s) => /^(models|privacy-completa)$/.test(s.url)), 'un link interno è finito fra le fonti');
  assert.match(breve.text, /politica sui modelli \(documento «models»\)/);
  assert.match(breve.text, /Tutti i dettagli \(documento «privacy-completa»\)/);
  const sito = readFileSync(join(ROOT, 'site', 'transparency', 'privacy.html'), 'utf8');
  assert.match(sito, /href="\.\/models\.html">politica sui modelli</);
  assert.match(sito, /href="\.\/privacy-completa\.html">Tutti i dettagli</);
  assert.doesNotMatch(sito, /href="\?doc=/, 'sul sito un link resta nella forma della pagina interna');
  assert.ok(existsSync(join(ROOT, 'site', 'transparency', 'privacy-completa.html')));
  assert.equal(T.get('privacy-completa').title, 'Privacy, tutti i dettagli');
  assert.deepEqual(T.NAV.slice(1, 3).map((n) => n.label), ['Privacy', 'Privacy, tutti i dettagli']);
});

test('un link a un documento che non esiste ferma la generazione, un\'ancora resta attaccata al link', () => {
  const { tmp, leggi } = generaCopia({
    'zz-link.md': ['---', 'id: zz-link', 'title: Link', 'order: 50', '---', '', 'Vedi [i punti deboli](privacy-completa#i-punti-deboli).', ''],
  });
  assert.match(leggi('site', 'transparency', 'zz-link.html'), /href="\.\/privacy-completa\.html#i-punti-deboli"/);
  assert.match(leggi('src', 'shared', 'transparency.js'), /href=\\"\?doc=privacy-completa#i-punti-deboli\\"/);
  writeFileSync(join(tmp, 'transparency', 'zz-link.md'), ['---', 'id: zz-link', 'title: Link', '---', '', 'Vedi [qui](nessuno).', ''].join('\n'));
  assert.throws(() => execFileSync(process.execPath, [join(tmp, 'scripts', 'build-transparency.mjs')], { encoding: 'utf8', stdio: 'pipe' }),
    /documento che non esiste: «nessuno»/);
  togliCartella(tmp);
});

// #1829: il nome sensato legge anche i video, e quello che ne parte verso il modello va detto.
test('«Il nome dei file» dice che di un video parte un fotogramma, o data e durata', () => {
  const md = readFileSync(join(ROOT, 'transparency', 'privacy-completa.md'), 'utf8');
  const voce = (md.match(/\*\*Il nome dei file\.\*\*[^\n]*/) || [''])[0];
  assert.match(voce, /per i video un loro fotogramma/);
  assert.match(voce, /data e la sua durata/);
});
