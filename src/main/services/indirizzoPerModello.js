// L'indirizzo di una scheda come lo legge il modello che la giudica (#3254): il sito intero, e del resto solo le parole che
// non possono portare quello che l'utente ha scritto. Vale per costruzione: esce ciò che è in elenco, non «tutto tranne».
// Il giudizio sta in schedeGiudizio.js; prove in tests/unit/schedeGiudizio.test.mjs.

if (!globalThis.SN_STESSO_SITO) require('../../shared/stessoSito.js');

// Parole con cui i siti instradano, mai di contenuto: una parola di contenuto (una malattia, un gioco, una marca) qui
// dentro uscirebbe anche quando l'ha scritta l'utente.
const INSTRADAMENTO = new Set((
  'www web app apps api cdn static assets m mobile my account id user users admin portal home index default main start '
  + 'login signin signup register accesso registrati '
  + 'pay payment payments paga pagamento pagamenti checkout cart carrello cassa order orders ordine ordini invoice buy shop '
  + 'store negozio product products prodotto prodotti item itm dp catalog catalogo ticket tickets biglietti booking book '
  + 'prenota event events evento eventi inputform hpp paypalme donate dona donazione subscribe '
  + 'docs doc document documents documenti documento file files folder drive forms form viewform modulo view viewer edit '
  + 'preview embed spreadsheet spreadsheets presentation sheet slides ccc wiki guide guida help support blog post posts '
  + 'article articles articolo articoli page pages pagina pagine news notizie watch video videos player channel '
  + 'download downloads scarica release releases latest install setup mirror protected desktop windows mac linux android ios '
  + 'intent tweet share sharer sharing shareArticle send invite invito join meet meeting meetup call room chat contact '
  + 'contatti calendar render event maps map dir place directions '
  + 'search searchresults cerca ricerca find query results risultati '
  + 'landing land lander lp promo promos promotion promotions promozione promozioni offer offers offerta offerte deal deals '
  + 'bonus campaign campagna campagne adv ad ads adserver adclick adurl aclk pcs clk click clicks clicktrack track tracking '
  + 'tracker trc tc redirect redir rd out outbound exit go goto away jump link links url r ref referer referrer refer '
  + 'splash pop pops popup popunder pop-under banner banners bnr display native cpc cpm cpa ppc affiliate affiliates aff affid '
  + 'partner partners sponsor sponsored syndication zone zoneid idzone clickid subid sid cid pid tid lkid tag source medium '
  + 'content term utm serve script preurl continue transaction key token session code lang locale country type action text '
  + 'title via body dates name email phone to from next return callback state status '
  + 'html htm php asp aspx jsp cgi exe zip dmg apk msi pdf '
  + 'it en us uk gb de fr es pt br mx ca au jp eu int'
).toLowerCase().split(/\s+/));
// Dopo una di queste il percorso è quello che l'utente ha cercato: lì nemmeno una parola in elenco esce.
const RICERCA = /^(?:search|searchresults|cerca|ricerca|find|query|results|risultati|suche|recherche|buscar|q|s|k|tag)$/;
const CAMPAGNA = /^(?:utm_[a-z]+|ref|ref_?src|source|src|medium|campaign|type)$/i;

const piatta = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PAROLA = /[\p{L}\p{N}]+/gu;

// Le parole che il modello legge già nel resto della domanda: ripeterle nell'indirizzo non gli dice niente di nuovo.
const parole = (testi) => new Set(testi.flatMap((t) => piatta(t).match(PAROLA) || []).filter((p) => p.length > 1));

const leggibile = (p, dette) => p.length === 1 || INSTRADAMENTO.has(p) || dette.has(p);

// Un pezzo di indirizzo con le sue sole parole leggibili: «#» per un numero, «…» per tutto il resto.
function pezzo(grezzo, dette) {
  let t = grezzo;
  try { t = decodeURIComponent(grezzo); } catch (_) {}
  if (/[@\s]/.test(t)) return '…';
  const fatti = (t.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || []).map((x) => {
    if (!/[\p{L}\p{N}]/u.test(x)) return /^[-_.]$/.test(x) ? x : '-';
    if (leggibile(piatta(x), dette)) return x;
    if (/^\d+$/.test(x)) return '#';
    // shareArticle, paymentIntent: parole unite dal maiuscolo.
    const unite = x.split(/(?<=[a-z])(?=[A-Z])/);
    return unite.length > 1 && unite.every((y) => leggibile(piatta(y), dette)) ? x : '…';
  });
  return fatti.join('').replace(/…(?:[-_.]…)+/g, '…');
}

const sito = (url) => { try { return globalThis.SN_STESSO_SITO.sitoDi(url) || new URL(url).hostname; } catch (_) { return ''; } };

// Un rinvio porta la meta dentro un parametro: il suo sito dice dove si va davvero, ma potrebbe averlo scritto l'utente.
function altroIndirizzo(v, dette, pagina) {
  const suo = sito(v);
  if (!suo) return '…';
  if (pagina && suo === sito(pagina)) return '(il sito della pagina)';
  const punto = suo.indexOf('.');
  const nome = pezzo(punto > 0 ? suo.slice(0, punto) : suo, dette);
  return /[^…\-_#]/.test(nome) ? `(${nome}${punto > 0 ? suo.slice(punto) : ''})` : '(un altro sito)';
}

// `detto`: ciò che la domanda dice già (titolo, testo toccato, siti). PURA.
function indirizzoPerModello(url, { detto = [], pagina = '' } = {}) {
  let u = null;
  try { u = new URL(String(url || '')); } catch (_) { return ''; }
  if (!/^https?:$/.test(u.protocol)) return `${u.protocol}…`;
  const dette = parole([...detto, pagina ? sito(pagina) : '']);
  const suo = sito(u.href);
  const sopra = u.hostname.endsWith(`.${suo}`) ? u.hostname.slice(0, -suo.length - 1).split('.').map((p) => `${pezzo(p, dette)}.`).join('') : '';
  let cercato = false;
  const percorso = u.pathname.split('/').map((p) => {
    if (!p) return '';
    const v = cercato ? '…' : pezzo(p, dette);
    cercato = cercato || RICERCA.test(piatta(p));
    return v;
  }).join('/').replace(/…(?:\/…)+/g, '…');
  const INDIRIZZO = /^https?:\/\//i;
  const params = [...u.searchParams].slice(0, 12).map(([k, v]) => {
    if (INDIRIZZO.test(k)) return altroIndirizzo(k, dette, pagina);
    const valore = INDIRIZZO.test(v) ? altroIndirizzo(v, dette, pagina) : CAMPAGNA.test(k) && v ? pezzo(v, dette) : '…';
    return `${pezzo(k, dette)}=${valore}`;
  });
  const intero = `${u.protocol}//${sopra}${suo}${u.port ? `:${u.port}` : ''}${percorso}${params.length ? `?${params.join('&')}` : ''}`;
  return intero.length > 300 ? `${intero.slice(0, 299)}…` : intero;
}

module.exports = { indirizzoPerModello, INSTRADAMENTO, RICERCA, CAMPAGNA, piatta };
