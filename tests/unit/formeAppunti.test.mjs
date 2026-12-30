// Le forme di una copia e quale prende un campo (#2557).

import '../helpers/senzaSessione.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/i18n.js');
require('../../src/shared/formeAppunti.js');
const F = globalThis.SN_FORME;
const { RICCO, INDIRIZZO, SEMPLICE } = F.CAMPO;
const incolla = (campo, appunti) => { const d = F.leggi(appunti); return F.contenutoDi(d, F.scegli(campo, d)); };
const altre = (campo, appunti) => F.altre(campo, F.leggi(appunti));

const URL_LINK = 'https://esempio.it/articolo?a=1&b=2';
const LINK = { testo: URL_LINK, html: F.diLink(URL_LINK, 'leggi di più') };
const FOTO = { testo: 'https://esempio.it/foto.png', html: F.diImmagine('https://esempio.it/foto.png', 'Un gatto', URL_LINK), immagine: true };

test('un collegamento copiato: testo col link nel campo formattato, solo l\'indirizzo negli altri due', () => {
  const ricco = incolla(RICCO, LINK);
  assert.equal(ricco.html, '<a href="https://esempio.it/articolo?a=1&amp;b=2">leggi di più</a>');
  assert.equal(ricco.testo, 'leggi di più');
  assert.equal(incolla(INDIRIZZO, LINK).testo, URL_LINK);
  assert.deepEqual(incolla(SEMPLICE, LINK), { testo: URL_LINK, html: '', immagine: false });
});

test('un\'immagine dentro un collegamento: immagine nel campo formattato, il suo indirizzo negli altri due', () => {
  assert.equal(incolla(RICCO, FOTO).immagine, true);
  assert.match(incolla(RICCO, FOTO).html, /<a href=.*<img src="https:\/\/esempio\.it\/foto\.png" alt="Un gatto"><\/a>/);
  assert.equal(incolla(INDIRIZZO, FOTO).testo, FOTO.testo);
  assert.equal(incolla(SEMPLICE, FOTO).testo, FOTO.testo);
});

test('«Incolla come» offre le altre forme, solo quelle che ci sono', () => {
  assert.deepEqual(altre(SEMPLICE, LINK), ['testo', 'parentesi']);
  assert.deepEqual(altre(RICCO, LINK), ['testo', 'indirizzo', 'parentesi']);
  assert.deepEqual(altre(RICCO, FOTO), ['indirizzo', 'indirizzoLink']);
  assert.deepEqual(altre(SEMPLICE, FOTO), ['indirizzoLink']);
  assert.deepEqual(altre(SEMPLICE, { testo: 'ciao' }), []);
  assert.deepEqual(altre(RICCO, { testo: 'https://a.it' }), []);
  assert.deepEqual(altre(RICCO, {}), []);
  for (const f of ['testo', 'indirizzo', 'indirizzoLink', 'parentesi', 'immagine']) assert.ok(F.nome(f) && !/^incolla_/.test(F.nome(f)), f);
});

test('una selezione: il testo com\'è, gli indirizzi restano nella forma formattata e fra parentesi', () => {
  const a = { testo: 'Vedi la guida e il sito.', html: '<p>Vedi <a href="https://a.it/g">la guida</a> e <a href="https://b.it/">il sito</a>.</p>' };
  assert.equal(incolla(SEMPLICE, a).testo, a.testo);
  assert.equal(incolla(INDIRIZZO, a).testo, a.testo, 'due indirizzi: non ne ha uno suo');
  assert.equal(F.contenutoDi(F.leggi(a), 'parentesi').testo, 'Vedi la guida (https://a.it/g) e il sito (https://b.it/).');
  assert.deepEqual(altre(SEMPLICE, a), ['parentesi']);
  const uno = { testo: 'Vedi la guida', html: 'Vedi <a href="https://a.it/g">la guida</a>' };
  assert.equal(incolla(INDIRIZZO, uno).testo, 'https://a.it/g');
  assert.equal(incolla(SEMPLICE, uno).testo, 'Vedi la guida');
});

test('un indirizzo già scritto non si ripete fra parentesi', () => {
  assert.equal(F.testo('<a href="https://a.it/">https://a.it</a>', { indirizzi: true }), 'https://a.it');
  assert.equal(F.testo('<a href="mailto:x@a.it">x@a.it</a>', { indirizzi: true }), 'x@a.it');
});

test('per il documento dell\'editor: righe con solo i collegamenti, anche a cavallo di un a capo, e niente segni finti', () => {
  assert.deepEqual(F.conCollegamenti('<p>Leggi <b><a href="https://a.it?x=1&amp;y=2">que<br>sto</a></b> &lt;ora&gt;</p><p>fine</p>'), [
    'Leggi <a href="https://a.it?x=1&amp;y=2">que</a>', '<a href="https://a.it?x=1&amp;y=2">sto</a> &lt;ora&gt;', 'fine']);
  assert.deepEqual(F.conCollegamenti('<a href="mailto:x@a.it">posta</a> e <a href="https://b.it">web</a>', { buono: (u) => /^https/.test(u) }), [
    'posta e <a href="https://b.it">web</a>']);
});

test('un foglio di calcolo mette testo e immagine: vale il testo, l\'immagine si offre', () => {
  const foglio = { testo: 'A\tB\n1\t2', html: '<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>', immagine: true };
  assert.equal(incolla(SEMPLICE, foglio).testo, foglio.testo);
  assert.match(incolla(RICCO, foglio).html, /^<table>/);
  assert.deepEqual(altre(RICCO, foglio), ['testo', 'immagine']);
});

test('uno screenshot (solo pixel) si incolla dove si può, e non inventa un indirizzo', () => {
  assert.deepEqual(incolla(RICCO, { immagine: true }), { testo: '', html: '', immagine: true });
  assert.equal(F.scegli(SEMPLICE, F.leggi({ immagine: true })), 'immagine');
  assert.deepEqual(altre(RICCO, { immagine: true }), []);
});

test('l\'aspetto del testo resta, com\'è scritto da Google Documenti, un editor di codice, Word, Excel e LibreOffice', () => {
  const google = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38;"><span style="font-size:11pt;font-family:Arial,sans-serif;background-color:transparent;font-weight:400;">normale </span><span style="font-weight:700;">forte</span></p></b>';
  assert.equal(F.pulisci(google), '<b style="font-weight:normal"><p dir="ltr" style="line-height:1.38"><span style="font-size:11pt;font-family:Arial,sans-serif;background-color:transparent;font-weight:400">normale </span><span style="font-weight:700">forte</span></p></b>');
  assert.equal(F.pulisci('<div style="font-family:&quot;Fira Code&quot;, monospace;white-space:pre;"><div>  <span>a</span></div></div>'),
    '<div style="font-family:&quot;Fira Code&quot;, monospace;white-space:pre"><div>  a</div></div>');
  const excel = '<html><head><style><!--\ntable {mso-displayed-decimal-separator:",";}\n@page {margin:.75in}\ntd {color:black; /* } */ font-weight:400}\n.xl65 {font-weight:700; background:yellow}\n--></style></head>'
    + '<body><table><tr><td class=xl65 colspan=2>Totale</td><td>1</td></tr></table></body></html>';
  assert.equal(F.pulisci(excel), '<table><tr><td colspan="2" style="color:black;font-weight:700;background:yellow">Totale</td><td style="color:black;font-weight:400">1</td></tr></table>');
  assert.equal(F.pulisci('<style>p.MsoNormal, li.MsoNormal {margin:0cm; font-size:11.0pt}</style><p class=MsoNormal>a<span style="mso-spacerun:yes">b</span></p>'), '<p style="margin:0cm;font-size:11.0pt">ab</p>');
  assert.equal(F.pulisci('<font color="#ff0000" onclick="x()">rosso</font><ol start="3"><li>c</li></ol>'), '<font color="#ff0000">rosso</font><ol start="3"><li>c</li></ol>');
  assert.equal(F.pulisci('<span style="color:red">a<span>b</span>c</span>'), '<span style="color:red">abc</span>');
});

test('di uno stile non esce ciò che carica, sposta o scappa dall\'attributo', () => {
  for (const s of ['background:url(https://spia.it/x)', 'background-color:u\\72l(x)', 'color:expression(alert(1))', 'position:fixed', 'color:var(--x)', 'z-index:9;top:0', 'background:image-set("x" 1x)', 'behavior:url(x)', 'color:red}</style>']) {
    assert.equal(F.pulisci(`<b style="${s.replace(/"/g, '&quot;')}">x</b>`), '<b>x</b>', s);
  }
  assert.equal(F.pulisci('<b style="font-family:&quot;a&quot; onclick=&quot;x&quot;">x</b>'), '<b style="font-family:&quot;a&quot; onclick=&quot;x&quot;">x</b>');
});

test('un indirizzo è quello delle voci Copia: anche magnet, ftp e file, mai uno che esegue; una frase coi due punti resta una frase', () => {
  for (const [u, semplice = u] of [['magnet:?xt=urn:btih:abc&dn=x'], ['ftp://a.it/f.zip'], ['file:///home/x/y.pdf'],
    ['tel:+39', '+39'], ['sms:+39', '+39'], ['mailto:Anna%20B%40a@a.it?subject=Ciao&body=x', 'Anna B@a@a.it']]) {
    assert.ok(F.eIndirizzo(u), u);
    assert.equal(F.nudo(u), semplice);
    // `testo: u`: un altro programma può scrivere l'indirizzo con lo schema.
    for (const testo of new Set([semplice, u])) {
      const a = { testo, html: F.diLink(u, 'le sue parole') };
      assert.ok(incolla(RICCO, a).html.startsWith(`<a href="${u.replace(/&/g, '&amp;')}">le sue parole`), u);
      assert.equal(incolla(INDIRIZZO, a).testo, semplice);
    }
    assert.equal(incolla(SEMPLICE, { testo: semplice, html: F.diLink(u, 'le sue parole') }).testo, semplice);
    assert.equal(F.contenutoDi(F.leggi({ testo: 'vedi qui', html: `vedi <a href="${u.replace(/&/g, '&amp;')}">qui</a>` }), 'indirizzo').testo, semplice);
  }
  for (const u of ['javascript:alert(1)', 'java\nscript:alert(1)', 'vbscript:x', 'data:text/html,x', 'blob:https://a.it/1', 'relativo', '']) assert.ok(!F.eIndirizzo(u), u);
  assert.equal(F.pulisci('<a href="&#106;avascript:x">a</a><a href="java&#10;script:x">b</a>'), 'ab');
  assert.equal(F.contenutoDi(F.leggi({ testo: 'ricetta:pasta' }), 'indirizzo'), null);
});

test('l\'HTML esce pulito: niente script, gestori, o indirizzi che eseguono', () => {
  const sporco = '<meta charset="utf-8"><style>a{}</style><script>alert(1)</script><b onclick="x()" style="color:red">forte</b>'
    + '<img src=x onerror=alert(1)><img src="javascript:alert(1)"><a href="javascript:alert(1)">no</a><a href="https://a.it" onmouseover=\'x\'>sì</a>'
    + '<svg><script>1</script></svg><iframe src="https://b.it">dentro</iframe><img src="data:image/svg+xml,<svg onload=1>">';
  assert.equal(F.pulisci(sporco), '<b style="color:red">forte</b>no<a href="https://a.it">sì</a>');
  assert.equal(F.pulisci('<a href="https://a.it/&quot;onmouseover=&quot;x">q</a>'), '<a href="https://a.it/&quot;onmouseover=&quot;x">q</a>');
  assert.equal(F.pulisci('<!--StartFragment--><i>a<b>c</i>d</b><!--EndFragment-->'), '<i>a<b>c</b></i>d');
  assert.equal(F.pulisci('1 < 2 & 3 <'), '1 &lt; 2 &amp; 3 &lt;');
  assert.equal(F.pulisci('<b>x</b><a href="https://a.it'), '<b>x</b>');
  assert.equal(F.diLink('javascript:alert(1)', 'x'), '');
  assert.equal(F.diLink('https://a.it', '<b>&'), '<a href="https://a.it">&lt;b&gt;&amp;</a>');
});

test('HTML enorme o malato: tempo lineare', () => {
  const malati = ['<'.repeat(400000), '<a href="'.repeat(60000), '<b>'.repeat(150000), `<a ${'x '.repeat(200000)}>y</a>`, '<!--'.repeat(100000), '&amp'.repeat(200000),
    `<b style="${';'.repeat(200000)}">`, `<b style="${'color:'.repeat(60000)}">`, `<style>${'/*'.repeat(100000)}</style>`, `<style>${'a,'.repeat(60000)}b{color:red}${'}{'.repeat(60000)}</style>`, '<style>'.repeat(50000)];
  const c = costoInUnita(() => { for (const h of malati) F.leggi({ testo: 'x', html: h }); }, { tetto: 200 });
  assert.ok(c.entro, c.come);
});

test('il testo dell\'HTML tiene righe e spazi come si leggono', () => {
  assert.equal(F.testo('<h1>Titolo</h1>\n<p>uno  <b>due</b>\n tre</p><ul><li>a</li><li>b</li></ul>x<br>y'), 'Titolo\nuno due tre\na\nb\nx\ny');
  assert.equal(F.testo('<pre>a\n  b</pre>'), 'a\n  b');
  assert.equal(F.testo('perch&eacute;&nbsp;s&#236; M&uuml;ller&trade; &frac12; &boh;'), 'perché sì Müller™ ½ &boh;');
});
