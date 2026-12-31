// Gli appunti di sistema per le voci di Filo (#2557): chi copia scrive tutte le forme insieme, e la guardia sa che la
// copia è nostra; chi incolla ne riceve una sola. Le forme e la loro regola stanno in src/shared/formeAppunti.js. Prove: tests/unit/copiaUnica.test.mjs.
'use strict';

require('../../shared/formeAppunti.js');

const forme = () => globalThis.SN_FORME;

const blob = (dati, type) => new Blob([dati], { type });

/** `testo` è la forma semplice; `html` quella formattata; `immagine` i byte di un PNG. true se gli appunti l'hanno presa. */
async function scrivi({ testo = '', html = '', immagine = null, riservata = false } = {}) {
  const { clipboard, ClipboardItem } = require('electron');
  if (!testo && !html && !immagine) return false;
  return require('./guardiaAppunti').mentreScrivo(async () => {
    try {
      if (testo && !html && !immagine && !riservata) { await clipboard.writeText(testo); return true; }
      const parti = {};
      if (testo) parti['text/plain'] = blob(testo, 'text/plain');
      if (html) parti['text/html'] = blob(html, 'text/html');
      if (immagine) parti['image/png'] = blob(immagine, 'image/png');
      if (riservata) { const s = require('./guardiaAppunti').segnoRiservato(); parti[s] = blob('secret', s); }
      await clipboard.write([new ClipboardItem(parti)]);
      return true;
    } catch (e) {
      console.warn('[appunti] copia non scritta:', e?.message || e);
      if (!riservata || !testo) return false;
      try { await clipboard.writeText(testo); return true; } catch (_) { return false; }
    }
  });
}

/** Un collegamento copiato puntandolo: l'indirizzo, e la forma formattata con le sue parole. */
function link(url, nome = '') {
  return { testo: forme().nudo(url), html: forme().diLink(url, nome) };
}

/** Un'immagine: i pixel, il suo indirizzo se ne ha uno, e la forma formattata che porta anche il collegamento attorno. */
function immagine(png, { src = '', alt = '', dentro = '' } = {}) {
  const html = forme().diImmagine(src, alt, dentro);
  return { testo: html ? String(src).trim() : '', html, immagine: png };
}

/** Una copia fatta da una voce del main (barra, avvisi, menu di riserva): negli appunti e nella cronologia di quella finestra. */
async function copia(contenuto, win = null) {
  if (!(await scrivi(contenuto))) return false;
  const { testo = '', html = '', immagine: png = null } = contenuto;
  const voce = png ? { type: 'image', dataUrl: `data:image/png;base64,${png.toString('base64')}`, description: '', html } : { type: 'text', text: testo, html };
  try { await require('./guardiaAppunti').registra(voce, win); } catch (e) { console.warn('[appunti] cronologia:', e?.message || e); }
  return true;
}

/** Una voce della cronologia, con le forme che aveva: ciò che `scrivi` rimette negli appunti. null se non si può. */
function daVoce(voce) {
  const { type, text = '', html = '', dataUrl = '' } = voce || {};
  if (type === 'text') return text ? { testo: String(text), html: String(html) } : null;
  if (type !== 'image' || !String(dataUrl).startsWith('data:image/')) return null;
  const img = require('electron').nativeImage.createFromDataURL(dataUrl);
  if (img.isEmpty()) return null;
  // Un PNG torna com'era; gli altri formati gli appunti non li prendono.
  const png = /^data:image\/png;base64,/i.test(dataUrl) ? Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64') : img.toPNG();
  const f = forme();
  return { testo: f.indirizzoDi(f.leggi({ html, immagine: true })), html, immagine: png };
}

const COPIA_NATIVA_MS = 1000;
const fra = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * «Copia immagine» fatta dal browser (il menu di riserva, dove il content script non c'è): non dice quando ha finito e
 * non mette l'indirizzo. Si aspetta che gli appunti cambino, poi si riscrivono con tutte le forme. true se l'immagine c'è.
 */
async function completaImmagine(copiaNativa, { src = '', alt = '', dentro = '' } = {}, win = null) {
  const G = require('./guardiaAppunti');
  const firma = async () => { const f = await G.fotoDiSistema(); return JSON.stringify([f.tipi, f.testo, await f.html()]); };
  const fatta = async () => {
    const prima = await firma();
    copiaNativa();
    const fine = Date.now() + COPIA_NATIVA_MS;
    while (Date.now() < fine && (await firma()) === prima) await fra(40);
    return negliAppunti();
  };
  // Senza un indirizzo da aggiungere la copia resta quella del browser, e in cronologia la porta la guardia.
  if (!forme().diImmagine(src)) return !!(await fatta()).d.immagine;
  return G.mentreScrivo(async () => {
    const { f, d } = await fatta();
    if (!d.immagine || !d.immagini.some((i) => i.src === src)) return false;
    const img = await f.immagine();
    return img && img.tipo === 'image/png' ? copia(immagine(img.byte, { src, alt, dentro }), win) : false;
  });
}

const elenco = (o, v) => (Object.values(o).includes(v) ? v : '');
/** Il tipo di campo e la forma chiesti da una pagina, solo se sono dei nostri. */
const campoValido = (v) => elenco(forme().CAMPO, v) || forme().CAMPO.SEMPLICE;
const formaValida = (v) => elenco(forme().FORMA, v);

async function negliAppunti() {
  const G = require('./guardiaAppunti');
  const f = await G.fotoDiSistema();
  return { f, d: forme().leggi({ testo: f.testo, html: await f.html(), immagine: G.haImmagine(f.tipi) }) };
}

/** «Incolla come» per quel campo: solo le forme che gli appunti hanno adesso. Dell'immagine non legge i pixel. */
async function altreForme(campo) {
  try { return forme().altre(campoValido(campo), (await negliAppunti()).d); } catch (_) { return []; }
}

/**
 * Quello che si incolla in quel campo, nella forma chiesta o in quella che il campo prende: { testo, html, immagine },
 * con l'immagine come data URL. Le altre forme alla pagina non arrivano. L'incolla passa anche dalla cronologia;
 * `descrivi: true` se l'immagine c'è rimasta senza descrizione, e la chiede chi la incolla.
 */
async function perIncollare({ campo, forma = '' } = {}, win = null) {
  const G = require('./guardiaAppunti');
  // Il segno del gestore di password si legge con la copia: quando si scrive la cronologia gli appunti possono essere già altri.
  const prima = await G.riservati();
  const { f, d } = await negliAppunti();
  const riservata = prima || await G.riservati(f);
  const c = forme().daIncollare(campoValido(campo), d, formaValida(forma));
  const img = c.immagine ? await f.immagine() : null;
  const immagine = G.dataUrlDi(img);
  const tenuta = (riservata ? Promise.resolve(null) : G.voceDi(f, img)).then((v) => v && G.incollata(v, win))
    .catch((e) => { console.warn('[appunti] cronologia:', e?.message || e); return null; });
  // Un testo non aspetta la cronologia: solo un'immagine ha qualcosa da sapere da lei.
  const r = immagine ? await tenuta : null;
  return { testo: c.testo, html: c.html, immagine, descrivi: !!r && r.tenuta !== false && !r.descritta };
}

module.exports = { scrivi, copia, daVoce, completaImmagine, link, immagine, altreForme, perIncollare, campoValido, formaValida };
