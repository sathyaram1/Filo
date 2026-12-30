// Unit test per src/shared/filoMarkdown.js (#418) — la SORGENTE UNICA del
// rendering "testo di Filo -> HTML leggero" condivisa da chat della home, popup
// di risposta, riquadro "Spiega" e sidebar.
//
// Il bug #418: le risposte di Filo perdevano la formattazione (asterischi e
// parentesi quadre mostrati grezzi) e i link non erano cliccabili. Requisiti:
//   - i link diventano <a> cliccabili che aprono in nuova scheda;
//   - il testo e' NON FIDATO: un link non deve poter puntare alle pagine interne
//     dell'app (filo://), ne' essere javascript:/data:/relativo;
//   - grassetto/corsivo/codice/elenchi restano.
// Questi assert diventano ROSSI se si rimuove il rendering o il filtro di
// sicurezza sui link.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'filoMarkdown.js'));
const { render, safeLinkUrl, LINK_CLASS } = globalThis.SN_MARKDOWN;

// ─── formattazione leggera: il cuore del fix (prima si vedeva testo grezzo) ───

test('#418 grassetto/codice diventano HTML, non asterischi grezzi; l\'enfasi senza spiegazione esce dritta (#2388)', () => {
  const html = render('Vedi **grassetto**, *corsivo* e `codice`.');
  assert.match(html, /<strong>grassetto<\/strong>/);
  assert.match(html, /, corsivo e /);
  assert.doesNotMatch(html, /<em>|<i>|\*/);
  assert.match(html, /<code>codice<\/code>/);
});

// ─── #2388: spiegazioni al passaggio ───

const defsDi = (html) => {
  const tpl = /<template class="filo-spieghe">([\s\S]*)<\/template>/.exec(html);
  return tpl ? [...tpl[1].matchAll(/<div data-spiega-def="(\d+)" data-tipo="(\w+)" data-termine="([^"]*)">([\s\S]*?)<\/div>(?=<div data-spiega-def|$)/g)]
    .map((m) => ({ n: Number(m[1]), tipo: m[2], termine: m[3], html: m[4] })) : [];
};

test('#2388 {{termine|spiegazione}}: il termine si marca, la spiegazione viaggia nel template', () => {
  const html = render('Il {{DNS|Traduce i **nomi** dei siti in numeri.}} e l\'{{algoritmo|Una ricetta di passi.}} lavorano.');
  assert.match(html, /<p>Il <span class="filo-spiega" data-spiega="0" tabindex="0">DNS<\/span> e l&#39;<span class="filo-spiega" data-spiega="1" tabindex="0">algoritmo<\/span> lavorano\.<\/p>/);
  assert.deepEqual(defsDi(html), [
    { n: 0, tipo: 'testo', termine: 'DNS', html: 'Traduce i <strong>nomi</strong> dei siti in numeri.' },
    { n: 1, tipo: 'testo', termine: 'algoritmo', html: 'Una ricetta di passi.' },
  ]);
  assert.doesNotMatch(html, /\{\{|\}\}/);
  assert.equal(globalThis.SN_MARKDOWN.testo('Il {{DNS|Traduce i nomi.}} lavora.'), 'Il DNS lavora.');
});

test('#2388 una spiegazione dentro una spiegazione rimanda a un\'altra definizione dello stesso testo', () => {
  const html = render('Il {{DNS|Dà l\'indirizzo {{IP|Il numero di un computer in rete.}} di un sito.}} risponde.');
  const d = defsDi(html);
  assert.equal(d.length, 2);
  assert.match(d[0].html, /<span class="filo-spiega" data-spiega="1" tabindex="0">IP<\/span>/);
  assert.equal(d[1].html, 'Il numero di un computer in rete.');
});

test('#2388 il markdown normale non imita il marcatore: codice, graffe senza barra, enfasi', () => {
  for (const t of ['`{{a|b}}`', '```\n{{a|b}}\n```', 'Vue: {{ messaggio }}', '{{|vuoto}}', '{{solo|}}', '*enfasi*', '[a|b](https://x.it)']) {
    const html = render(t);
    assert.doesNotMatch(html, /filo-spiega/, t);
    assert.doesNotMatch(html, /<template/, t);
  }
  assert.match(render('`{{a|b}}`'), /<code>\{\{a\|b\}\}<\/code>/);
});

test('#2388 tipo pagina: previsto dal renderer, per ora mostrato come testo', () => {
  const d = defsDi(render('Prova il {{pagina:gioco|<b>clicca</b> qui}}.'));
  assert.equal(d[0].tipo, 'pagina');
  assert.equal(d[0].termine, 'gioco');
  assert.equal(d[0].html, '&lt;b&gt;clicca&lt;/b&gt; qui');
});

test('#2388 un SVG del modello diventa <img> con data:, mai SVG nel documento', () => {
  const svg = '<svg viewBox="0 0 10 10"><script>alert(1)</script><circle r="4" onload="alert(2)"/></svg>';
  const html = render('Un {{cerchio|La figura:\n' + svg + '}} tondo.');
  assert.doesNotMatch(html.replace(/src="[^"]*"/g, ''), /<svg|<script|onload/i);
  const src = /<img class="filo-md-img" alt="" src="(data:image\/svg\+xml;charset=utf-8,[^"]+)">/.exec(html);
  assert.ok(src, html);
  assert.match(decodeURIComponent(src[1].split(',')[1]), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox/);
  // Mostrato come codice resta codice.
  assert.match(render('```\n' + svg + '\n```'), /&lt;svg/);
  // Nessun indirizzo esterno: un'immagine del modello non si carica da fuori.
  assert.doesNotMatch(render('![x](https://example.com/a.png)'), /<img/);
});

test('#2388 mentre arriva: un marcatore aperto in coda mostra il termine, un SVG aperto non mostra il sorgente', () => {
  assert.equal(render('Il {{DNS|Traduce i no'), '<p>Il DNS</p>');
  assert.equal(render('Ecco:\n<svg viewBox="0 0 4 4"><rect'), '<p>Ecco:</p>');
  // Un'apertura vecchia, staccata da una riga vuota, resta testo.
  assert.match(render('<svg> è un tag\n\nfine'), /&lt;svg&gt; è un tag/);
});

test('#2388 resta lineare con mille graffe aperte', () => {
  // Tetto dieci volte sopra il costo visto (pattern un-test-chiede-al-sistema): le annidate ripassano il testo a ogni
  // livello fino a PROFONDITA_MAX e costano 6-10 unità, a 10 stavano sul filo su Windows (#3206); un quadratico ne costa migliaia.
  let annidati = '';
  for (const [nome, testo, tetto] of [
    ['aperte', '{{a|'.repeat(20000) + 'x', 10],
    ['appaiate', '{'.repeat(50000) + '|' + '}'.repeat(50000), 20],
    ['annidate', '{{a|'.repeat(20000) + 'b' + '}}'.repeat(20000), 100],
  ]) {
    const c = costoInUnita(() => { annidati = render(testo); }, { tetto });
    assert.ok(c.entro, `${nome}: ${c.come}`);
  }
  assert.equal(defsDi(annidati).length, 8);
  assert.match(annidati, /\{\{a\|/);
});

test('#418 gli elenchi diventano <ul>/<ol>', () => {
  const html = render('- uno\n- due');
  assert.match(html, /<ul>[\s\S]*<li>uno<\/li>[\s\S]*<li>due<\/li>[\s\S]*<\/ul>/);
  const ol = render('1. primo\n2. secondo');
  assert.match(ol, /<ol>[\s\S]*<li>primo<\/li>[\s\S]*<li>secondo<\/li>[\s\S]*<\/ol>/);
});

test('#703 un elenco numerato tiene i numeri scritti: voci staccate da righe vuote, o spezzate da un paragrafo', () => {
  const staccate = render('1. Dal sito\n\n2. Chiesto\n\n3. Misto');
  assert.equal((staccate.match(/<ol/g) || []).length, 1);
  assert.equal((staccate.match(/<li>/g) || []).length, 3);
  const spezzato = render('1. primo\n2. secondo\n\nUn paragrafo.\n\n3. terzo');
  assert.match(spezzato, /<ol start="3">\s*<li>terzo<\/li>/);
  // Una riga vuota prima di un elenco d'altro tipo o di un paragrafo lo chiude ancora.
  assert.match(render('1. uno\n\n- pallino'), /<\/ol>\s*<ul>/);
  assert.match(render('- a\n\n- b\n\nfine'), /<ul>\s*<li>a<\/li>\s*<li>b<\/li>\s*<\/ul>\s*<p>fine<\/p>/);
});

// ─── link: un link scritto da Filo deve diventare cliccabile ─────────────────

test('#418 un link markdown diventa <a> cliccabile in nuova scheda', () => {
  const html = render('Guarda [Example](https://example.com).');
  assert.match(html, new RegExp(`<a class="${LINK_CLASS}"[^>]*href="https://example\\.com"`));
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="[^"]*noopener[^"]*"/);
  assert.match(html, />Example<\/a>/);
});

test('#418 un URL nudo http(s) viene reso cliccabile (autolink)', () => {
  const html = render('Fonte: https://foo.com/path?q=1 e stop.');
  assert.match(html, new RegExp(`<a class="${LINK_CLASS}"[^>]*href="https://foo\\.com/path\\?q=1"`));
  // La punteggiatura finale non deve entrare nell'href.
  const html2 = render('Vedi https://foo.com/.');
  assert.match(html2, /href="https:\/\/foo\.com\/"/);
});

test('#853 un tag HTML nella risposta si legge com\'è: l\'URL nudo si ferma alle virgolette', () => {
  const html = render('Codice: <img src="https://x.invalid/a.png"> e <a href=\'https://y.it/?a=1&b=2\'>y</a> fine.');
  assert.doesNotMatch(html, /<img|<a href=/);
  // Testo mostrato = testo scritto, senza «;» rimasti da un'entità spezzata.
  const visibile = html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.equal(visibile, 'Codice: <img src="https://x.invalid/a.png"> e <a href=\'https://y.it/?a=1&b=2\'>y</a> fine.');
  assert.match(html, /href="https:\/\/x\.invalid\/a\.png"/);
  assert.match(html, /href="https:\/\/y\.it\/\?a=1&amp;b=2"/);
});

test('#853 l\'apostrofo dentro un URL nudo fa parte del link, quello in coda no', () => {
  const wiki = render("Vedi https://it.wikipedia.org/wiki/Valle_d'Aosta per la storia.");
  assert.match(wiki, />https:\/\/it\.wikipedia\.org\/wiki\/Valle_d&#39;Aosta<\/a> per la storia/);
  assert.match(wiki, /href="https:\/\/it\.wikipedia\.org\/wiki\/Valle_d&#39;Aosta"/);
  const fine = render("Vedi https://it.wikipedia.org/wiki/L'Aquila.");
  assert.match(fine, /href="https:\/\/it\.wikipedia\.org\/wiki\/L&#39;Aquila"[^>]*>[^<]*<\/a>\.<\/p>/);
  const apici = render("Apri 'https://example.com/guida'.");
  assert.match(apici, /&#39;<a [^>]*href="https:\/\/example\.com\/guida"[^>]*>https:\/\/example\.com\/guida<\/a>&#39;\.<\/p>/);
});

test('#853 dove finisce un URL: i segni attorno restano fuori, le parentesi dell\'URL dentro', () => {
  const href = (s) => [...render(s).matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  const casi = [
    ['Vedi **https://example.com/guida** qui.', 'https://example.com/guida'],
    ['Vedi *https://example.com/guida*.', 'https://example.com/guida'],
    ['La pagina «https://example.com/guida» spiega.', 'https://example.com/guida'],
    ['La pagina “https://example.com/guida”, poi.', 'https://example.com/guida'],
    ['Continua su https://example.com/guida…', 'https://example.com/guida'],
    ['Continua su https://example.com/guida’', 'https://example.com/guida'],
    ['Il pianeta: https://it.wikipedia.org/wiki/Mercurio_(astronomia).', 'https://it.wikipedia.org/wiki/Mercurio_(astronomia)'],
    ['(vedi https://it.wikipedia.org/wiki/Java_(linguaggio_di_programmazione))', 'https://it.wikipedia.org/wiki/Java_(linguaggio_di_programmazione)'],
    ['(vedi https://example.com/guida).', 'https://example.com/guida'],
    ['Il pianeta: [Mercurio](https://it.wikipedia.org/wiki/Mercurio_(astronomia)).', 'https://it.wikipedia.org/wiki/Mercurio_(astronomia)'],
    ['Dati: https://example.com/a?x=1&y=2.', 'https://example.com/a?x=1&amp;y=2'],
  ];
  for (const [testo, atteso] of casi) assert.deepEqual(href(testo), [atteso], testo);
  const grassetto = render('Vedi **https://example.com/guida** qui.');
  assert.match(grassetto, /<strong><a [^>]*>https:\/\/example\.com\/guida<\/a><\/strong>/);
  assert.match(render('La pagina «https://example.com/guida» spiega.'), /«<a [^>]*>https:\/\/example\.com\/guida<\/a>»/);
  assert.match(render('Il pianeta: [Mercurio](https://it.wikipedia.org/wiki/Mercurio_(astronomia)).'), /<\/a>\.<\/p>/);
});

// L'elenco di ciò che si stacca in coda è CHIUSO: un segno nuovo entra qui
// col suo perché, e ogni altro carattere ammesso in un URL resta nel link
// (#853: prima l'elenco cresceva a porte, e ha tagliato _ e ~).
const STACCATI = {
  '.': 'fine frase', ',': 'fine frase', ';': 'fine frase', ':': 'fine frase',
  '!': 'fine frase', '?': 'fine frase', '…': 'puntini di sospensione',
  "'": 'apostrofo di chiusura', '’': 'apostrofo tipografico di chiusura',
  '*': 'grassetto e corsivo, che Filo disegna',
};

test('#853 in coda a un URL nudo si stacca solo l\'elenco chiuso: ogni altro carattere da URL resta nel link', () => {
  const href = (s) => [...render(s).matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/'/g, '&#39;');
  // RFC 3986: non riservati, sotto-delimitatori e delimitatori ammessi nel percorso.
  const ALFABETO = "ABZabz09-._~!$&'()*+,;=:@/?#%[]" + '…’';
  for (const c of ALFABETO) {
    if (c === ')' || c === ']') continue; // parentesi: test qui sotto
    const url = 'https://example.com/a' + c;
    const atteso = c in STACCATI ? 'https://example.com/a' : esc(url);
    assert.deepEqual(href(`Vedi ${url} qui`), [atteso], `carattere ${JSON.stringify(c)}`);
  }
  assert.deepEqual(href('Vedi https://docs.python.org/3/reference/datamodel.html#object.__init__ qui.'),
    ['https://docs.python.org/3/reference/datamodel.html#object.__init__']);
  assert.deepEqual(href('Vedi https://example.com/a) e https://example.com/b(c) e https://example.com/d] qui'),
    ['https://example.com/a', 'https://example.com/b(c)', 'https://example.com/d']);
});

test('#853 una coda lunghissima dopo un URL nudo non blocca il disegno', () => {
  for (const coda of [')', '.', '*', '.)', "'"]) {
    const testo = 'Vedi https://example.com/pagina' + coda.repeat(50_000);
    let html;
    const c = costoInUnita(() => { html = render(testo); }, { tetto: 10 });
    assert.ok(c.entro, `coda ${JSON.stringify(coda)}: ${c.come}`);
    assert.match(html, /href="https:\/\/example\.com\/pagina"/);
  }
});

// #853.2 — codice e grassetto dentro il testo di un link uscivano come «0» e come **asterischi**; un URL attaccato a
// del codice si portava dietro il segnaposto nell'indirizzo.
const SEGNAPOSTI = /[\uE000\uE001]/;
const linkDi = (html) => [...html.matchAll(/<a class="filo-md-link" href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map((m) => ({ href: m[1], dentro: m[2] }));

test('#853 il testo di un link resta quello scritto, anche con codice o grassetto dentro', () => {
  const html = render('Vedi [`Array.prototype.map()`](https://developer.mozilla.org/x/map) e [**Wikipedia**](https://it.wikipedia.org/wiki/Roma).');
  assert.deepEqual(linkDi(html), [
    { href: 'https://developer.mozilla.org/x/map', dentro: '<code>Array.prototype.map()</code>' },
    { href: 'https://it.wikipedia.org/wiki/Roma', dentro: '<strong>Wikipedia</strong>' },
  ]);
  const misto = render('[*vedi* `x` e **y**](https://example.com/a_(b))');
  assert.deepEqual(linkDi(misto), [{ href: 'https://example.com/a_(b)', dentro: 'vedi <code>x</code> e <strong>y</strong>' }]);
  assert.doesNotMatch(html + misto, SEGNAPOSTI);
  // «Copia» porta lo stesso testo che si legge.
  assert.equal(globalThis.SN_MARKDOWN.testo('Vedi [`map()`](https://example.com/m) e [**Roma**](https://example.com/r).'), 'Vedi map() e Roma.');
});

test('#853 un URL nudo attaccato a del codice si ferma dove comincia il codice', () => {
  const html = render('Pagina: https://example.com/guida`index.html` fine.');
  assert.deepEqual(linkDi(html), [{ href: 'https://example.com/guida', dentro: 'https://example.com/guida' }]);
  assert.match(html, /<\/a><code>index\.html<\/code> fine\./);
  // Un indirizzo con del codice dentro le parentesi di un link non è un indirizzo: resta testo, col suo codice.
  const dentro = render('[x](https://example.com/`a`)');
  assert.match(dentro, /<code>a<\/code>/);
  assert.ok(linkDi(dentro).every((l) => !SEGNAPOSTI.test(l.href)));
  assert.doesNotMatch(html + dentro, SEGNAPOSTI);
});

test('#853 i caratteri dei segnaposto scritti dal modello non tirano fuori pezzi d\'altri', () => {
  const html = render('Prima `uno` poi \uE0000\uE001 e [\uE0000\uE001](https://example.com/\uE0000\uE001)');
  assert.doesNotMatch(html, SEGNAPOSTI);
  assert.equal((html.match(/<code>uno<\/code>/g) || []).length, 1, html);
});

test('#853 una fila di parentesi quadre aperte non blocca il disegno', () => {
  const file = {
    aperte: 'Vedi ' + '['.repeat(80_000) + ' fine della spiegazione',
    chiuse: 'Vedi ' + '['.repeat(80_000) + '] fine',
    spaziate: '[ '.repeat(40_000),
    senzaParentesi: '[a]'.repeat(30_000) + '(',
    linkAperti: '[a]('.repeat(30_000),
    parentesiNelLink: '[a](' + '(x)'.repeat(30_000),
    linkInFila: '[a]((x)'.repeat(20_000),
  };
  for (const [nome, testo] of Object.entries(file)) {
    let html;
    const c = costoInUnita(() => { html = render(testo); }, { tetto: 10 });
    assert.ok(c.entro, `${nome}: ${c.come}`);
    assert.ok(html.length > 0);
  }
  assert.match(render(file.aperte), /fine della spiegazione/);
  // La quadra più vicina al testo è quella del link, come in CommonMark: le altre restano testo.
  assert.deepEqual(linkDi(render('[a [b](https://example.com/b)')), [{ href: 'https://example.com/b', dentro: 'b' }]);
});

// ─── sicurezza: contenuto NON FIDATO, niente link verso l'interno dell'app ───

test('#418 un link filo:// (pagina interna) NON diventa cliccabile', () => {
  const html = render('Apri [Impostazioni](filo://preferences/preferences.html).');
  assert.doesNotMatch(html, /<a /);
  assert.doesNotMatch(html, /filo:\/\//);       // niente href interno
  assert.match(html, /Impostazioni/);            // il testo resta visibile
});

test('#418 javascript:/data:/relativi vengono scartati', () => {
  assert.equal(safeLinkUrl('javascript:alert(1)'), null);
  assert.equal(safeLinkUrl('data:text/html,x'), null);
  assert.equal(safeLinkUrl('/pages/manage'), null);      // relativo
  assert.equal(safeLinkUrl('//evil.com'), null);         // protocol-relative
  assert.equal(safeLinkUrl('file:///etc/passwd'), null);
  assert.equal(safeLinkUrl('filo://dashboard'), null);
  // Solo http/https/mailto sono ammessi.
  assert.equal(safeLinkUrl('https://ok.com'), 'https://ok.com');
  assert.equal(safeLinkUrl('http://ok.com'), 'http://ok.com');
  assert.equal(safeLinkUrl('mailto:a@b.com'), 'mailto:a@b.com');
  // Le parentesi ammesse nell'url di un link markdown non riaprono la porta.
  assert.doesNotMatch(render('[x](javascript:alert(1)) e [y](filo://manage/(a))'), /<a /);
});

test('#418 l\'HTML nel testo del modello viene neutralizzato (no XSS)', () => {
  const html = render('Un <script>alert(1)</script> e <img onerror=x>.');
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;script&gt;/);
});

test('#418 un innocente " T3 " nella prosa non viene mangiato dai segnaposto', () => {
  const html = render('La vitamina T3 e il livello T5 restano interi.');
  assert.match(html, /vitamina T3 e il livello T5/);
});

// ─── #846 «Copia» nel riquadro di Spiega e Traduci: il testo che si vede, senza marcature ───

const { testo } = globalThis.SN_MARKDOWN;

test('#846 il testo copiato non ha asterischi, cancelletti né parentesi dei link', () => {
  const t = testo('## Traduzione\n\nIl **gatto** è *sul* tetto, vedi [la voce](https://it.wikipedia.org/wiki/Gatto) e `codice`.');
  assert.equal(t, 'Traduzione\n\nIl gatto è sul tetto, vedi la voce e codice.');
  assert.doesNotMatch(t, /[*#`[\]]/);
});

test('#846 righe, paragrafi ed elenchi restano come si leggono a schermo', () => {
  assert.equal(testo('prima riga\nseconda riga\n\naltro paragrafo'), 'prima riga\nseconda riga\n\naltro paragrafo');
  assert.equal(testo('- uno\n* **due**'), '• uno\n• due');
  // La numerazione è quella che disegna l'elenco: «1. 1. 1.» a schermo si legge 1, 2, 3; uno spezzato riprende.
  assert.equal(testo('1. a\n1. b\n1. c'), '1. a\n2. b\n3. c');
  assert.equal(testo('3. tre\n\n4. quattro'), '3. tre\n4. quattro');
});

test('#846 i segni che a schermo restano (HTML scritto, &, apostrofi, codice) si copiano com\'erano', () => {
  assert.equal(testo('R&D <b>tag</b> l\'altro "quote" 5 * 3'), 'R&D <b>tag</b> l\'altro "quote" 5 * 3');
  assert.equal(testo('```\n  x = **y** &amp;\n```'), '  x = **y** &amp;');
  assert.equal(testo('Leggi https://example.com/a_(b).'), 'Leggi https://example.com/a_(b).');
  assert.equal(testo('[non sicuro](javascript:alert(1))'), 'non sicuro');
  assert.equal(testo(''), '');
  assert.equal(testo(null), '');
});

test('#846 testo e render leggono gli stessi blocchi: ogni blocco disegnato ha la sua riga copiata', () => {
  const sorgente = '# T\n\npara\n\n- a\n- b\n\n2. c\n\n```\ncod\n```\nfine';
  const html = render(sorgente);
  const blocchiDisegnati = (html.match(/<(p|h\d|ul|ol|pre)[ >]/g) || []).length;
  assert.equal(testo(sorgente).split('\n\n').length, blocchiDisegnati);
});

test('#2346.1 il velo copre quello che la bolla non mostra, e nient\'altro: il testo velato è quello disegnato', () => {
  const { velato, senzaVelo, disescapa } = globalThis.SN_MARKDOWN;
  const sorgente = [
    '## Orari & prezzi', 'Ne parla la [guida *ufficiale*](https://x.it/g?a=1&b=2) e poi il **forum**, vedi https://nudo.it/a*b*.',
    '- voce con `co*di*ce` e {{DNS|la rubrica di **rete**}}', '12. [non sicuro](filo://settings) e {{pagina: Roma|https://r.it}}',
    '', '```js', 'x = [a](https://b.it) {{c|d}}', '```', '<svg a="1">', '<text>ciao</text></svg> 5 * 3 {{aperto|che arriva',
  ].join('\n');
  const v = velato(sorgente);
  assert.equal(v.schermo.length, sorgente.length);
  assert.equal(v.letto.length, sorgente.length);
  const disegnato = disescapa(render(sorgente).replace(/<template[\s\S]*<\/template>/, '').replace(/<[^>]*>/g, ''));
  const stretto = (s) => s.replace(/\s+/g, '');
  assert.equal(stretto(senzaVelo(v.schermo)), stretto(disegnato));
  assert.match(senzaVelo(v.letto), /^• voce con co\*di\*ce e DNS\n12\. non sicuro e Roma$/m, 'pallini e numeri si leggono');
});

test('#2388.1 fuori dalla bolla il marcatore lascia il solo termine, anche annidato; il codice e le graffe senza barra restano', () => {
  const { senzaSpiegazioni } = globalThis.SN_MARKDOWN;
  assert.equal(senzaSpiegazioni('Il {{DNS|Traduce il nome di un sito nel suo {{indirizzo IP|…}}.}} risponde subito.'),
    'Il DNS risponde subito.');
  assert.equal(senzaSpiegazioni('**Il {{pagina:sinodo|Un\'assemblea.}}** e {{cache|copia}}.\nRiga due.'), '**Il sinodo** e cache.\nRiga due.');
  assert.equal(senzaSpiegazioni('`{{a|b}}` e {{solo graffe}}'), '`{{a|b}}` e {{solo graffe}}');
  assert.equal(senzaSpiegazioni('```\n{{a|b}}\n```\n{{a|b}}'), '```\n{{a|b}}\n```\na');
  assert.equal(senzaSpiegazioni('una {{parola|che arriva'), 'una {{parola|che arriva', 'un marcatore aperto resta com\'è');
  assert.equal(senzaSpiegazioni(null), '');
});
