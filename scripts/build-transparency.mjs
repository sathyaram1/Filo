// Genera le tre rese dei documenti di trasparenza da UNA sola sorgente.
//
// PERCHÉ ESISTE
//   I documenti di trasparenza (politica sui modelli, privacy, sicurezza,
//   modello di business) devono comparire in tre posti: la pagina dentro Filo
//   (che deve funzionare anche offline), la pagina pubblica sul sito, e il testo
//   che Filo stesso legge quando l'utente gli chiede "che modelli usi e perché".
//   Tre copie mantenute a mano divergono nel giro di due revisioni, e un
//   documento di trasparenza che dice cose diverse in due posti è peggio che non
//   averlo. Quindi: si scrive UN markdown in `transparency/`, e da lì si genera
//   tutto il resto.
//
//   Le fonti diventano NUMERI in apice con l'elenco in fondo (non link inline):
//   l'elenco è esso stesso un argomento — un documento che finisce con trenta
//   riferimenti si vede che è documentato prima ancora di leggerlo — e la prosa
//   resta leggibile. URL identici condividono lo stesso numero.
//
//   I termini del glossario condiviso vengono resi in CORSIVO con una spiegazione
//   di una riga che compare al passaggio del mouse o al tocco. Il corsivo NON si
//   usa per altro nei documenti: è l'unica affordance della glossa.
//
// USO:
//   node scripts/build-transparency.mjs            # genera
//   node scripts/build-transparency.mjs --check    # verifica che sia allineato
//                                                  # (exit 1 se va rigenerato)
//   node scripts/build-transparency.mjs --site-out "<cartella>"
//                                                  # scrive le pagine pubbliche
//                                                  # anche fuori dal repo (la
//                                                  # cartella del sito), oltre
//                                                  # che in site/

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SRC_DIR = join(ROOT, 'transparency');
const OUT_MODULE = join(ROOT, 'src', 'shared', 'transparency.js');
const OUT_UI_MODULE = join(ROOT, 'src', 'shared', 'transparencyUi.js');
const OUT_SITE = join(ROOT, 'site', 'transparency');
const CSS_FILE = join(ROOT, 'src', 'styles', 'transparency.css');

// ── Markdown minimale ────────────────────────────────────────────────────────
// Volutamente NON un parser generale: l'input è markdown che scriviamo noi, con
// un sottoinsieme fisso (titoli h2, paragrafi, liste, grassetto, link, `comandi`,
// riga orizzontale). Ogni voce di lista sta su UNA riga: la riga dopo apre un
// paragrafo. Un parser generale qui aggiungerebbe superficie di bug senza
// servire nessun caso reale.

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// Inverso esatto di escapeHtml, in una passata sola (così «&amp;quot;» torna
// «&quot;» e non «"»).
function unescapeHtml(s) {
  return String(s).replace(/&(amp|lt|gt|quot|#39);/g, (_m, e) => ({
    amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'",
  })[e]);
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Front matter `--- chiave: valore ---` in testa al file.
function parseFrontMatter(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: raw.slice(m[0].length) };
}

// Inline: link → nota numerata, poi grassetto. L'ordine conta: si escapa PRIMA
// (così il testo del documento non può iniettare HTML), poi si applicano i
// pattern, che sopravvivono all'escape perché usano solo [ ] ( ) e *.
// Un link fra documenti si scrive col solo id del documento, `[testo](models)` o `[testo](privacy#sezione)`:
// diventa un link alla pagina, non una fonte numerata. Un id che non esiste ferma la generazione.
const LINK_INTERNO = /^([a-z0-9][a-z0-9-]*)(#[a-z0-9-]+)?$/;
function linkInterno(url, docIds) {
  const m = LINK_INTERNO.exec(url);
  if (!m) return null;
  if (!docIds.has(m[1])) throw new Error(`link a un documento che non esiste: «${url}» (documenti: ${[...docIds].join(', ')})`);
  return { id: m[1], ancora: m[2] || '' };
}

// `{modello:<funzione>|<id>|<nome>}`: il modello che una funzione usa di serie oggi. Il predefinito cambia sul server senza
// passare di qui, quindi dentro Filo pagina e chat dicono quello in uso; il sito, che non lo sa, tiene il nome scritto.
const MODELLO_IN_USO = /\{modello:([a-z_]+)\|([^|{}]+)\|([^|{}]+)\}/g;
function modelliNominati(body) {
  const voci = new Map([...body.matchAll(MODELLO_IN_USO)].map(([tutto, funzione, diSerie, nome]) => [tutto, { funzione, diSerie, nome }]));
  return [...voci.values()];
}

// La pagina dentro Filo sceglie il documento con la query, il sito con un file per documento.
function htmlPerSito(html) {
  return html.replace(/<span data-modello="[^"]*" data-di-serie="[^"]*">([^<]*)<\/span>/g, '$1').replace(/ href="\?doc=([a-z0-9-]+)(#[a-z0-9-]+)?"/g, (_a, id, ancora) => ` href="./${id}.html${ancora || ''}"`);
}

function renderInline(text, sources, docIds) {
  let out = escapeHtml(text);

  // Un comando da copiare (`…`) si mette da parte prima di link e grassetto: dentro non vale nessun altro segno.
  const codici = [];
  out = out.replace(/`([^`]+)`/g, (_all, c) => `${codici.push(c) - 1}`);

  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_all, label, url) => {
    const interno = linkInterno(url, docIds);
    if (interno) {
      return `<a class="sn-doc-link" href="?doc=${interno.id}${interno.ancora}">${label}</a>`;
    }
    const clean = url.replace(/&amp;/g, '&');
    let idx = sources.findIndex((s) => s.url === clean);
    if (idx === -1) {
      // L'etichetta si conserva IN CHIARO: la catturiamo dal testo già escapato,
      // e l'elenco delle fonti la escapa di nuovo (sulla pagina «&quot;» si
      // leggeva così com'è) mentre il testo per l'agente la prende tale e quale.
      sources.push({ url: clean, label: unescapeHtml(label.replace(/\*\*/g, '')), domain: domainOf(clean) });
      idx = sources.length - 1;
    }
    const n = idx + 1;
    return `${label}<sup class="sn-ref"><a href="#fonte-${n}" aria-label="fonte ${n}">${n}</a></sup>`;
  });

  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(MODELLO_IN_USO, '<span data-modello="$1" data-di-serie="$2">$3</span>');
  return out.replace(/(\d+)/g, (_all, i) => `<code>${codici[Number(i)]}</code>`);
}

function renderBody(body, sources, docIds) {
  const lines = body.split(/\r?\n/);
  const html = [];
  const sections = [];
  let list = null;      // 'ul' | 'ol' | null
  let para = [];

  const flushPara = () => {
    if (!para.length) return;
    html.push(`<p>${renderInline(para.join(' '), sources, docIds)}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    html.push(`</${list}>`);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();

    if (!line) { flushPara(); flushList(); continue; }

    if (line === '---') { flushPara(); flushList(); html.push('<hr />'); continue; }

    const h2 = /^##\s+(.*)$/.exec(line);
    if (h2) {
      flushPara(); flushList();
      const title = h2[1].trim();
      const id = slugify(title);
      sections.push({ id, title });
      html.push(`<h2 id="${id}">${renderInline(title, sources, docIds)}</h2>`);
      continue;
    }

    const ol = /^(\d+)\.\s+(.*)$/.exec(line);
    if (ol) {
      flushPara();
      if (list !== 'ol') { flushList(); html.push('<ol>'); list = 'ol'; }
      html.push(`<li>${renderInline(ol[2], sources, docIds)}</li>`);
      continue;
    }

    const ul = /^-\s+(.*)$/.exec(line);
    if (ul) {
      flushPara();
      if (list !== 'ul') { flushList(); html.push('<ul>'); list = 'ul'; }
      html.push(`<li>${renderInline(ul[1], sources, docIds)}</li>`);
      continue;
    }

    flushList();
    para.push(line);
  }
  flushPara(); flushList();

  return { html: html.join('\n'), sections };
}

// Testo piano per l'agente: niente marcatori, i numeri delle fonti restano come
// [1] così se Filo cita un passaggio può dire anche da dove viene.
function renderPlain(body, sources, docIds) {
  const seen = [];
  let out = body
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_a, label, url) => {
      const interno = linkInterno(url, docIds);
      if (interno) return `${label} (documento «${interno.id}»)`;
      let idx = seen.indexOf(url);
      if (idx === -1) { seen.push(url); idx = seen.length - 1; }
      return `${label} [${idx + 1}]`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(MODELLO_IN_USO, '$3')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^##\s+/gm, '\n')
    .replace(/^---$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (sources.length) {
    out += '\n\nFonti:\n' + sources.map((s, i) => `[${i + 1}] ${s.label} — ${s.url}`).join('\n');
  }
  return out;
}

function renderSources(sources) {
  if (!sources.length) return '';
  const items = sources.map((s, i) => {
    const n = i + 1;
    return `<li id="fonte-${n}"><span class="sn-fonte-n">${n}</span> `
      + `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)}</a>`
      + (s.domain ? ` <span class="sn-fonte-dom">${escapeHtml(s.domain)}</span>` : '')
      + `</li>`;
  }).join('\n');
  return `<section class="sn-fonti"><h2 id="fonti">Fonti</h2><ol class="sn-fonti-list">\n${items}\n</ol></section>`;
}

// ── Runtime del glossario + tooltip ──────────────────────────────────────────
// Sorgente UNICA del comportamento interattivo, emessa in due posti: come file
// `src/shared/transparencyUi.js` per la pagina dentro Filo (dove la CSP vieta
// gli script inline) e inlineata nella pagina pubblica. Scritta una volta, così
// le due superfici non possono comportarsi in modo diverso.
//
// Il glossario si applica sul DOM (non sull'HTML come stringa): lavorare sui
// nodi di testo è l'unico modo sicuro di non corrompere tag e attributi. Una
// sola occorrenza per termine — la prima — perché una pagina in cui ogni
// ripetizione è in corsivo diventa illeggibile. Mai dentro titoli, link o note.
const UI_RUNTIME = `
  function applyGlossary(root, glossary) {
    if (!root || !glossary) return;
    var terms = Object.keys(glossary).filter(function (t) { return t.charAt(0) !== '_'; });
    terms.sort(function (a, b) { return b.length - a.length; });
    var done = Object.create(null);
    var walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var p = node.parentElement;
        while (p && p !== root) {
          var tag = p.tagName;
          if (tag === 'A' || tag === 'SUP' || tag === 'H1' || tag === 'H2' || tag === 'I' || tag === 'CODE') {
            return NodeFilter.FILTER_REJECT;
          }
          p = p.parentElement;
        }
        return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var pending = [];
    var node;
    while ((node = walker.nextNode())) pending.push(node);

    // Si glossa la prima occorrenza nell'ordine di lettura; a pari posto vince la chiave più lunga, così
    // «fornitori dei modelli» non lo copre una chiave «fornitori». Solo parole intere: «server» non glossa «serverless».
    var LETTERA = /[a-z0-9à-öø-ÿ]/;
    function trova(testo, parola) {
      for (var da = 0; ;) {
        var pos = testo.indexOf(parola, da);
        if (pos === -1) return -1;
        if (!LETTERA.test(testo.charAt(pos - 1)) && !LETTERA.test(testo.charAt(pos + parola.length))) return pos;
        da = pos + 1;
      }
    }
    for (var i = 0; i < pending.length; i++) {
      var textNode = pending[i];
      while (textNode) {
        var value = textNode.nodeValue;
        var lower = value.toLowerCase();
        var at = -1;
        var term = null;
        for (var t = 0; t < terms.length; t++) {
          if (done[terms[t]]) continue;
          var pos = trova(lower, terms[t].toLowerCase());
          if (pos !== -1 && (at === -1 || pos < at)) { at = pos; term = terms[t]; }
        }
        if (!term) break;
        var before = value.slice(0, at);
        var match = value.slice(at, at + term.length);
        var after = value.slice(at + term.length);
        var el = textNode.ownerDocument.createElement('i');
        el.className = 'sn-gloss';
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
        el.setAttribute('data-gloss', glossary[term]);
        el.textContent = match;
        var frag = textNode.ownerDocument.createDocumentFragment();
        if (before) frag.appendChild(textNode.ownerDocument.createTextNode(before));
        frag.appendChild(el);
        var tail = null;
        if (after) { tail = textNode.ownerDocument.createTextNode(after); frag.appendChild(tail); }
        textNode.parentNode.replaceChild(frag, textNode);
        done[term] = true;
        textNode = tail;
      }
    }
  }

  // Tooltip: hover col mouse, tocco e tastiera ovunque. Il riquadro è UNO solo,
  // riposizionato — così il testo delle glosse non resta nel documento come
  // testo fantasma che il Ctrl+F della pagina troverebbe senza mostrarlo.
  function mountGlossaryUi(root, pop) {
    if (!root || !pop) return;
    function show(el) {
      pop.textContent = el.getAttribute('data-gloss') || '';
      pop.hidden = false;
      var r = el.getBoundingClientRect();
      pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
      pop.style.left = '0px';
      var left = r.left + window.scrollX;
      var max = document.documentElement.clientWidth - 12;
      if (left + pop.offsetWidth > max) left = Math.max(12, max - pop.offsetWidth);
      pop.style.left = left + 'px';
    }
    function hide() { pop.hidden = true; }
    function target(e) {
      return e.target && e.target.closest ? e.target.closest('.sn-gloss') : null;
    }
    document.addEventListener('mouseover', function (e) { var el = target(e); if (el) show(el); });
    document.addEventListener('mouseout', function (e) { if (target(e)) hide(); });
    document.addEventListener('click', function (e) {
      var el = target(e);
      if (el) { show(el); e.stopPropagation(); } else { hide(); }
    });
    document.addEventListener('focusin', function (e) { var el = target(e); if (el) show(el); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    window.addEventListener('scroll', hide, { passive: true });
  }
`;

// ── Build ────────────────────────────────────────────────────────────────────

function buildDocs() {
  const glossaryRaw = JSON.parse(readFileSync(join(SRC_DIR, 'glossary.json'), 'utf8'));
  const glossary = {};
  for (const [k, v] of Object.entries(glossaryRaw)) if (k.charAt(0) !== '_') glossary[k] = v;

  const files = readdirSync(SRC_DIR).filter((f) => f.endsWith('.md')).sort();
  // Fine riga normalizzati SUBITO: su Windows git riscrive i .md in CRLF, e
  // il testo generato veniva diverso a seconda di come il file era stato
  // estratto dal repo (la riga `---` sopravviveva alla ripulitura perché
  // `$` non passa il `\r`). Risultato: il controllo di allineamento diventava
  // rosso dopo un rebase senza che nessuno avesse toccato il documento.
  const letti = files.map((file) => ({ file, ...parseFrontMatter(readFileSync(join(SRC_DIR, file), 'utf8').replace(/\r\n/g, '\n')) }));
  // Un link può portare a ogni documento scritto e a ogni area annunciata, che ha già la sua pagina.
  const docIds = new Set([...letti.map(({ file, meta }) => meta.id || file.replace(/\.md$/, '')), ...AREE_ANNUNCIATE.map((a) => a.id)]);
  const docs = letti.map(({ file, meta, body }) => {
    const sources = [];
    const { html, sections } = renderBody(body, sources, docIds);
    const plain = renderPlain(body, sources, docIds);
    return {
      id: meta.id || file.replace(/\.md$/, ''),
      title: meta.title || file,
      nav: meta.nav || '',
      subtitle: meta.subtitle || '',
      updated: meta.updated || '',
      order: Number(meta.order || 99),
      ordineDichiarato: !!meta.order,
      sections,
      sources,
      html: html + '\n' + renderSources(sources),
      text: plain,
      modelli: modelliNominati(body),
    };
  }).sort((a, b) => a.order - b.order);

  return { docs, glossary };
}

// Le aree ANNUNCIATE: compaiono nella barra anche senza documento, perché dire
// "in arrivo" è più onesto che far finta che la sezione non esista.
// `nota`: le parole dell'owner su com'è oggi, finché il documento non c'è. La
// leggono pagina, sito, chat e manifesto; sparisce da sola col markdown (#888).
const AREE_ANNUNCIATE = [
  { id: 'models', label: 'Modelli', order: 1 },
  { id: 'privacy', label: 'Privacy', order: 2 },
  { id: 'security', label: 'Sicurezza', order: 3 },
  {
    id: 'business', label: 'Come si sostiene', order: 4,
    nota: 'Questa pagina la scrivo quando Filo comincerà a chiedere pagamenti: dirà quanto costa, dove vanno i soldi e quanto ci guadagno. Fino ad allora è tutto offerto. Se usi una tua chiave OpenRouter, paghi solo quella.',
  },
];

// La barra: OGNI documento scritto, più le aree annunciate che non ne hanno
// ancora uno. Un documento decide lui nome corto (`nav`) e posto (`order`);
// l'area annunciata è solo il segnaposto finché il documento non c'è (#515).
function buildNav(docs) {
  const voci = AREE_ANNUNCIATE.filter((a) => !docs.some((d) => d.id === a.id))
    .map(({ id, label, order, nota }) => ({ id, label, order, ...(nota ? { nota } : {}) }));
  for (const d of docs) {
    const area = AREE_ANNUNCIATE.find((a) => a.id === d.id);
    voci.push({
      id: d.id,
      label: d.nav || (area ? area.label : d.title),
      order: d.ordineDichiarato || !area ? d.order : area.order,
    });
  }
  return voci.sort((a, b) => a.order - b.order).map(({ order, ...v }) => v);
}

// Un testo a più righe si scrive una riga per riga: in un solo letterale una frase cambiata rifà nel diff una riga
// da 80.000 caratteri, che chi controlla deve ricostruire a mano (#2236).
const SEGNAPOSTO_RIGHE = /^( *)(.*)"@@righe:(\d+)@@"/gm;
function aRighe(testi, sorgente) {
  return sorgente.replace(SEGNAPOSTO_RIGHE, (_, rientro, prima, i) => {
    const righe = testi[Number(i)].split(/(?<=\n)/);
    if (righe.length < 2) return `${rientro}${prima}${JSON.stringify(testi[Number(i)])}`;
    return `${rientro}${prima}[\n${righe.map((r) => `${rientro}  ${JSON.stringify(r)}`).join(',\n')}\n${rientro}].join('')`;
  });
}

function emitModule({ docs, glossary }) {
  const NAV = buildNav(docs);
  const testi = [];
  const segna = (s) => `@@righe:${testi.push(String(s)) - 1}@@`;
  const payload = docs.map((d) => ({
    id: d.id, title: d.title, subtitle: d.subtitle, updated: d.updated,
    sections: d.sections, sources: d.sources, ...(d.modelli.length ? { modelli: d.modelli } : {}), html: segna(d.html), text: segna(d.text),
  }));
  return `// GENERATO da scripts/build-transparency.mjs — NON modificare a mano.
// La sorgente sono i markdown in transparency/. Per rigenerare:
//   node scripts/build-transparency.mjs
//
// Contiene i documenti di trasparenza in due forme: \`html\` per la pagina
// (dentro Filo e sul sito) e \`text\` per l'agente, che lo legge on-demand
// quando l'utente chiede conto di una scelta (azione LEGGI_TRASPARENZA).

(function (global) {
  'use strict';

  const NAV = ${JSON.stringify(NAV, null, 2).replace(/\n/g, '\n  ')};
  const GLOSSARY = ${JSON.stringify(glossary, null, 2).replace(/\n/g, '\n  ')};
  const DOCS = ${aRighe(testi, JSON.stringify(payload, null, 2).replace(/\n/g, '\n  '))};

  function all() { return DOCS.slice(); }
  // Una sezione si chiede col nome interno, con quello della barra o col titolo:
  // il modello ripete spesso quello che legge, e «Come si sostiene» non è un altro documento (#888).
  function idDi(nome) {
    const key = String(nome == null ? '' : nome).replace(/\\s+/g, ' ').trim()
      .replace(/^["'«“‘]+|["'»”’]+$/g, '').trim().toLowerCase();
    if (!key) return '';
    const voce = NAV.find((n) => n.id === key || String(n.label).toLowerCase() === key)
      || DOCS.find((d) => d.id === key || String(d.title || '').toLowerCase() === key);
    return voce ? voce.id : '';
  }
  function get(id) { const key = idDi(id); return DOCS.find((d) => d.id === key) || null; }
  function ids() { return DOCS.map((d) => d.id); }
  // La nota di una sezione annunciata e non ancora scritta: '' se non ce l'ha.
  function nota(id) {
    const key = idDi(id);
    const voce = NAV.find((n) => n.id === key);
    return (voce && voce.nota) || '';
  }
  function conNota() { return NAV.filter((n) => n.nota).map((n) => ({ ...n })); }

  // Come si chiama il modello di una funzione nominata in un documento: il nome scritto finché è quello di serie, se no
  // l'id di quello in uso, come lo mostrano le Opzioni.
  function nomeModello(voce, inUso) {
    const id = String(inUso || '').trim();
    return !id || id.toLowerCase().indexOf(String(voce.diSerie).toLowerCase()) === 0 ? voce.nome : id;
  }

  // Testo per l'agente. Senza id torna l'indice dei documenti disponibili, così
  // può scegliere quale leggere invece di indovinare. Con un id che NON esiste
  // lo dice in chiaro, nominandolo: prima tornava l'elenco e basta, che a valle
  // si legge come una risposta qualunque — l'agente chiedeva «privacy», riceveva
  // «disponibili: models» e rispondeva lo stesso, a memoria (#515).
  // \`inUso\` ({ funzione: id }): i modelli di adesso, per le funzioni che il documento nomina (\`doc.modelli\`).
  function asText(id, inUso = {}) {
    const key = String(id == null ? '' : id).replace(/\\s+/g, ' ').trim().toLowerCase().slice(0, 120);
    const doc = get(key);
    if (doc) {
      const testo = (doc.modelli || []).reduce((t, m) => t.split(m.nome).join(nomeModello(m, inUso[m.funzione])), doc.text);
      return doc.title + (doc.updated ? ' — aggiornato ' + doc.updated : '') + '\\n\\n' + testo;
    }
    // La nota è la risposta voluta dall'owner: va riferita com'è, perché sui
    // numeri non vuole impegni prima dei pagamenti (#888).
    const voce = NAV.find((n) => n.id === idDi(key) && n.nota);
    if (voce) {
      return voce.label + ' — sezione non ancora scritta. Per ora l\\'autore di Filo dice solo questo: '
        + 'riferiscilo all\\'utente così com\\'è, senza aggiungere cifre, motivazioni o promesse tue.\\n\\n' + voce.nota;
    }
    const note = conNota();
    const elenco = DOCS.map((d) => d.id + ' (' + d.title + ')').join(', ')
      + (note.length ? '. Sezioni non ancora scritte, con una nota su com\\'è oggi: '
        + note.map((n) => n.id + ' (' + n.label + ')').join(', ') : '');
    if (!key) return 'Documenti di trasparenza disponibili: ' + elenco + '.';
    const previsto = !!idDi(key);
    return 'Il documento "' + key + '" NON esiste'
      + (previsto ? ' ancora: è una sezione prevista, ma non è stata scritta' : '')
      + '. Non c\\'è niente da citare, e non va ricostruito a memoria: dillo all\\'utente. '
      + 'Documenti di trasparenza disponibili: ' + elenco + '.';
  }

  global.SN_TRANSPARENCY = { NAV, GLOSSARY, all, get, ids, idDi, nota, conNota, nomeModello, asText };
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;
}

function emitUiModule() {
  return `// GENERATO da scripts/build-transparency.mjs — NON modificare a mano.
// Lo stesso codice è inlineato nelle pagine pubbliche del sito: si scrive una
// volta sola in scripts/build-transparency.mjs, così la pagina dentro Filo e
// quella sul sito non possono comportarsi in modo diverso.

(function (global) {
  'use strict';
${UI_RUNTIME}
  global.SN_TRANSPARENCY_UI = { applyGlossary, mountGlossaryUi };
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;
}

// La barra: una VOCE PER OGNI area, anche quelle senza documento. Anche lì si
// clicca, e si finisce su una pagina che dice che la sezione non è scritta e
// dove andare invece. Un elemento spento che al clic non fa niente non è
// un'informazione, è un vicolo cieco (#515).
function navSito(voceAttiva, docs) {
  return buildNav(docs).map((n) => {
    const scritto = docs.some((d) => d.id === n.id);
    const active = n.id === voceAttiva ? ' is-active' : '';
    const soon = scritto ? '' : ' is-soon';
    const etichetta = scritto ? '' : ` title="in arrivo" aria-label="${escapeHtml(n.label)}: non ancora scritta"`;
    return `<a class="sn-nav-item${active}${soon}" href="./${n.id}.html"${etichetta}>${n.label}</a>`;
  }).join('\n      ');
}

function emitSitePage(doc, { docs, glossary }, css) {
  const navHtml = navSito(doc.id, docs);

  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Filo — ${escapeHtml(doc.title)}</title>
<meta name="description" content="${escapeHtml(doc.subtitle)}" />
<style>
${css}
</style>
</head>
<body>
<main class="sn-doc">
  <header class="sn-doc-head">
    <a class="sn-doc-brand" href="../">Filo</a>
    <nav class="sn-nav">
      ${navHtml}
    </nav>
  </header>
  <h1>${escapeHtml(doc.title)}</h1>
  <p class="sn-doc-sub">${escapeHtml(doc.subtitle)}</p>
  <p class="sn-doc-meta">Ultima revisione: ${escapeHtml(doc.updated)}</p>
  <article id="doc-body">
${htmlPerSito(doc.html)}
  </article>
</main>
<div class="sn-gloss-pop" id="gloss-pop" hidden></div>
<script>
(function () {
  'use strict';
  var GLOSSARY = ${JSON.stringify(glossary)};
${UI_RUNTIME}
  var body = document.getElementById('doc-body');
  applyGlossary(body, GLOSSARY);
  mountGlossaryUi(body, document.getElementById('gloss-pop'));
})();
</script>
</body>
</html>
`;
}

// La pagina di un'area annunciata ma non ancora scritta. Sul sito una voce
// senza pagina sarebbe un 404; dentro Filo la stessa sezione si spiega già.
// Con una nota, la nota prende il posto di «non ancora scritta»: lo dice già lei.
function emitSiteSoonPage(voce, { docs }, css) {
  const elenco = docs.length
    ? (voce.nota ? 'Intanto puoi leggere: ' : 'Quello che c’è scritto: ')
      + docs.map((d) => `<a href="./${d.id}.html">${escapeHtml(d.title)}</a>`).join(', ') + '.'
    : 'Non c’è ancora nessun documento di trasparenza.';
  const descrizione = voce.nota || 'Questa sezione non è ancora scritta.';
  const sotto = voce.nota ? '' : '\n  <p class="sn-doc-sub">Questa sezione non è ancora scritta.</p>';
  const nota = voce.nota ? `<p>${escapeHtml(voce.nota)}</p>\n` : '';
  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Filo — ${escapeHtml(voce.label)}</title>
<meta name="description" content="${escapeHtml(descrizione)}" />
<style>
${css}
</style>
</head>
<body>
<main class="sn-doc">
  <header class="sn-doc-head">
    <a class="sn-doc-brand" href="../">Filo</a>
    <nav class="sn-nav">
      ${navSito(voce.id, docs)}
    </nav>
  </header>
  <h1>${escapeHtml(voce.label)}</h1>${sotto}
  <article id="doc-body">
${nota}<p>${elenco}</p>
  </article>
</main>
</body>
</html>
`;
}

function main() {
  const check = process.argv.includes('--check');
  const built = buildDocs();
  const css = existsSync(CSS_FILE) ? readFileSync(CSS_FILE, 'utf8') : '';

  const outputs = [
    [OUT_MODULE, emitModule(built)],
    [OUT_UI_MODULE, emitUiModule()],
  ];
  // `site/` è sempre generata (è quella che i test controllano). Con --site-out
  // le stesse pagine finiscono anche nella cartella del sito, che vive fuori dal
  // repo: senza, resterebbe un passaggio di copia a mano — cioè il modo in cui
  // le due versioni finiscono per divergere.
  const extraOutIdx = process.argv.indexOf('--site-out');
  const extraOut = extraOutIdx !== -1 ? process.argv[extraOutIdx + 1] : '';
  const siteDirs = [OUT_SITE].concat(extraOut ? [resolve(extraOut)] : []);
  for (const doc of built.docs) {
    const page = emitSitePage(doc, built, css);
    for (const dir of siteDirs) outputs.push([join(dir, `${doc.id}.html`), page]);
  }
  for (const voce of buildNav(built.docs)) {
    if (built.docs.some((d) => d.id === voce.id)) continue;
    const page = emitSiteSoonPage(voce, built, css);
    for (const dir of siteDirs) outputs.push([join(dir, `${voce.id}.html`), page]);
  }

  let stale = 0;
  // Il confronto ignora i fine-riga. Il generatore scrive sempre LF, ma git su
  // Windows materializza i file con CRLF: confrontandoli byte a byte, ogni
  // checkout (o una nuova cartella di lavoro) faceva risultare "da rigenerare"
  // file identici nel contenuto — e il test che sorveglia l'allineamento
  // restava rosso per sempre su Windows e verde in cloud. Qui interessa se il
  // contenuto è derivato dal markdown, non con che carattere va a capo.
  const soloContenuto = (s) => String(s).replace(/\r\n/g, '\n');
  for (const [path, content] of outputs) {
    const prev = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (prev !== null && soloContenuto(prev) === soloContenuto(content)) continue;
    stale++;
    if (check) {
      console.error(`  ✗ non allineato: ${path.replace(ROOT, '.')}`);
      continue;
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, 'utf8');
    console.log(`  ✓ ${path.replace(ROOT, '.')}`);
  }

  if (check) {
    if (stale) {
      console.error(`\n${stale} file da rigenerare: node scripts/build-transparency.mjs`);
      process.exit(1);
    }
    console.log('Trasparenza allineata.');
    return;
  }

  const totalSources = built.docs.reduce((n, d) => n + d.sources.length, 0);
  console.log(`\n${built.docs.length} documento/i, ${totalSources} fonti, ${Object.keys(built.glossary).length} voci di glossario.`);
}

main();
