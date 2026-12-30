// Le vie per cui una pagina fa nascere o raggiunge la finestra di un riquadro, la regola sul riquadro in arrivo che non
// si tocca e quella su quale documento riceve il preload: un elenco solo per chi prepara i riquadri e chi avvia il
// preload. Una via nuova si aggiunge qui e vale per tutti; sentinella in tests/unit/fingerprintRiquadri.test.mjs.

const CON_NODI = ['Element', 'Document', 'DocumentFragment', 'CharacterData', 'DocumentType', 'ShadowRoot'];
// [costruttore, metodo, tipo]. 'nodi': i nodi negli argomenti entrano (o rientrano, e ricaricano) nel documento;
// 'gamma': lo stesso da un Range; 'sposta': moveBefore, che sposta tenendo il documento del riquadro.
// Un metodo che un prototipo non ha come suo si salta: lo eredita da uno già avvolto.
const VIE_NODI = [
  ['Node', 'appendChild', 'nodi'], ['Node', 'insertBefore', 'nodi'], ['Node', 'replaceChild', 'nodi'],
  ...CON_NODI.flatMap((c) => ['append', 'prepend', 'replaceChildren', 'before', 'after', 'replaceWith',
    'insertAdjacentElement'].map((m) => [c, m, 'nodi']).concat([[c, 'moveBefore', 'sposta']])),
  ['Range', 'insertNode', 'gamma'], ['Range', 'surroundContents', 'gamma'],
];
// [costruttore, nome, argomento col testo HTML (-1: la riscrittura del documento, sempre), dove nascono i riquadri].
// innerHTML e outerHTML sono proprietà: si avvolge il setter. Dove: 'se' dentro chi la riceve, 'genitore' nel suo
// genitore, 'genitoreOSe' nel genitore se c'è (insertAdjacentHTML), altrimenti dentro.
const VIE_TESTO = [
  ...CON_NODI.filter((c) => c !== 'Document').flatMap((c) => [[c, 'innerHTML', 0, 'se'], [c, 'outerHTML', 0, 'genitore']]),
  ...CON_NODI.flatMap((c) => [[c, 'insertAdjacentHTML', 1, 'genitoreOSe'], [c, 'setHTMLUnsafe', 0, 'se'], [c, 'setHTML', 0, 'se']]),
  ['Document', 'write', -1, 'se'], ['Document', 'writeln', -1, 'se'], ['Document', 'open', -1, 'se'],
  ['Document', 'execCommand', 2, 'se'],
];
// Le vie della riscrittura da capo: toglie gli ascolti del documento e, se è quello della finestra, della finestra.
const RISCRIVONO = ['open', 'write', 'writeln'];
// Gli elementi che danno la finestra del riquadro, e i getter o metodi che la danno.
const CORNICI = ['HTMLIFrameElement', 'HTMLFrameElement', 'HTMLObjectElement'];
const GETTER_FINESTRA = ['contentWindow', 'contentDocument'];
const CON_SVG = ['HTMLIFrameElement', 'HTMLObjectElement', 'HTMLEmbedElement'];
// I getter della finestra da cui una pagina conta o indicizza i riquadri: un riquadro entrato per una via che non si vede
// (un'opzione assegnata per posizione a un menu, #798.4) si prepara qui. window[i] e globalThis[i] non passano da niente.
const CONTANO_FINESTRE = ['length', 'frames', 'self', 'parent'];

// Dove il preload entra da sé in un riquadro: un indirizzo d'inizio o uno intero. Ogni altro documento (about:blank,
// comunque scritto) Filo l'ha solo se glielo prepara da fuori chi lo ospita. Una regola sola per l'avvio del preload,
// per chi prepara da fuori e per chi lo fa partire nei riquadri che ereditano la finestra.
const CON_PRELOAD = Object.freeze({ inizi: ['http:', 'https:', 'data:', 'blob:'], interi: ['about:srcdoc'] });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE_CON_PRELOAD = new RegExp(`^(${CON_PRELOAD.inizi.map(esc).join('|')})|^(${CON_PRELOAD.interi.map(esc).join('|')})$`, 'i');
// Lo stesso nel mondo della pagina, senza espressioni regolari: exec lo può riscrivere lei.
function sorgenteSenzaPreload() {
  return `(function () {
    var R = Reflect.apply, SP = String.prototype, minuscolo = SP.toLowerCase, taglia = SP.slice;
    var INIZI = ${JSON.stringify(CON_PRELOAD.inizi)}, INTERI = ${JSON.stringify(CON_PRELOAD.interi)};
    return function senzaPreload(u) {
      var s = R(minuscolo, '' + u, []), i;
      for (i = 0; i < INIZI.length; i++) if (R(taglia, s, [0, INIZI[i].length]) === INIZI[i]) return false;
      for (i = 0; i < INTERI.length; i++) if (s === INTERI[i]) return false;
      return true;
    };
  })()`;
}

// Un riquadro che caricherà un documento della stessa origine del suo (srcdoc, o un indirizzo che vi si risolve):
// toccato prima del load quel documento eredita la finestra e non riceve il preload, quindi Filo lì dentro sparisce.
// Le copie native si prendono qui, prima della pagina. Un indirizzo che non si legge non porta da nessuna parte: il
// riquadro resta la finestra vuota della pagina, e si tocca.
function sorgenteInArrivo() {
  return `(function () {
    var R = Reflect.apply, gd = Object.getOwnPropertyDescriptor, nuovo = Reflect.construct;
    var nomeDi = gd(Element.prototype, 'localName').get, haAttr = Element.prototype.hasAttribute;
    var attr = Element.prototype.getAttribute, baseDi = gd(Node.prototype, 'baseURI').get;
    var docDi = gd(Node.prototype, 'ownerDocument').get, Indirizzo = URL, origineUrl = gd(URL.prototype, 'origin').get;
    var interoUrl = gd(URL.prototype, 'href').get;
    // Niente espressioni regolari né String(): exec e il costruttore li può riscrivere la pagina.
    var trim = String.prototype.trim, senzaPreload = ${sorgenteSenzaPreload()};
    return function inArrivo(el) {
      try {
        var n = R(nomeDi, el, []);
        if (n === 'iframe' && R(haAttr, el, ['srcdoc'])) return true;
        var a = n === 'object' ? 'data' : 'src';
        if (!R(haAttr, el, [a])) return false;
        var v = R(trim, '' + R(attr, el, [a]), []);
        if (!v) return false;
        var u = nuovo(Indirizzo, [v, R(baseDi, el, [])]);
        // Senza preload suo (about:blank) resta la finestra vuota della pagina, anche se l'origine è opaca.
        if (senzaPreload(R(interoUrl, u, []))) return false;
        var d = R(docDi, el, []);
        return R(origineUrl, u, []) === d.location.origin;
      } catch (e) { return false; }
    };
  })()`;
}

// Chi conta le finestre (CONTANO_FINESTRE) ripassa i riquadri solo se dall'ultima foto della finestra che la pagina
// indicizzerà ne è entrata o uscita una (#1883.1): sono letture caldissime. Un'uscita la dice `closed` delle finestre
// prese, il conto un'entrata; per indice non si prende niente, toccherebbe un riquadro in arrivo.
// ripassa(t): false se il giro non è partito, true se ha già fotografato, altrimenti le finestre figlie prese.
function sorgenteFoto() {
  return `(function () {
    var R = Reflect.apply, gd = Object.getOwnPropertyDescriptor;
    var dw = function (n) { return gd(window, n) || gd(Window.prototype, n) || {}; };
    var quante = dw('length').get, chiusa = dw('closed').get;
    var foto = new WeakMap(), prendi = WeakMap.prototype.get, metti = WeakMap.prototype.set;
    // Argomenti riusati: ogni lettura di self ne creerebbe due.
    var NIENTE = [], UNO = [null];
    function scatta(w, prese) {
      try { R(metti, foto, [w, { __proto__: null, n: R(quante, w, NIENTE), f: prese || { __proto__: null, length: 0 } }]); } catch (e) {}
    }
    function uguale(w) {
      try {
        UNO[0] = w;
        var p = R(prendi, foto, UNO);
        UNO[0] = null;
        if (!p || R(quante, w, NIENTE) !== p.n) return false;
        for (var i = 0, f = p.f, n = f.length; i < n; i++) if (R(chiusa, f[i], NIENTE)) return false;
        return true;
      } catch (e) { return false; }
    }
    // length dà un numero e si indicizza la finestra letta; gli altri danno la finestra che si indicizzerà.
    function attuale(r, questa, ripassa) {
      var t = typeof r === 'number' ? questa : r;
      if (!t || typeof t !== 'object' || uguale(t)) return;
      var p = false;
      try { p = ripassa(t); } catch (e) {}
      if (p === false) return;
      if (p !== true) scatta(t, p);
      else if (!uguale(t)) scatta(t, null);
    }
    return { __proto__: null, scatta: scatta, attuale: attuale };
  })()`;
}

module.exports = {
  VIE_NODI, VIE_TESTO, RISCRIVONO, CORNICI, GETTER_FINESTRA, CON_SVG, CON_PRELOAD, RE_CON_PRELOAD, sorgenteSenzaPreload,
  sorgenteInArrivo, CONTANO_FINESTRE, sorgenteFoto,
};
