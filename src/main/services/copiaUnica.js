// Gli appunti di sistema per le voci di Filo (#2557): chi copia scrive tutte le forme insieme, e la guardia sa che la
// copia è nostra; chi incolla ne riceve una sola. Le forme e la loro regola stanno in src/shared/formeAppunti.js. Prove: tests/unit/copiaUnica.test.mjs.
'use strict';

require('../../shared/formeAppunti.js');

const forme = () => globalThis.SN_FORME;

// Il segno dei gestori di password, per la parola che Filo scrive e che nessuna cronologia deve tenere.
function segnoRiservato(piattaforma = process.platform) {
  const nome = piattaforma === 'darwin' ? 'org.nspasteboard.ConcealedType'
    : piattaforma === 'win32' ? 'ExcludeClipboardContentFromMonitorProcessing' : 'x-kde-passwordManagerHint';
  return `electron application/osclipboard;format="${nome}"`;
}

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
      if (riservata) { const s = segnoRiservato(); parti[s] = blob('secret', s); }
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
  const testo = String(url || '').trim();
  return { testo, html: forme().diLink(testo, nome) };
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

const COPIA_NATIVA_MS = 1000;
const fra = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * «Copia immagine» fatta dal browser (il menu di riserva, dove il content script non c'è): non dice quando ha finito e
 * non mette l'indirizzo. Si aspetta che gli appunti cambino, poi si riscrivono con tutte le forme.
 */
async function completaImmagine(copiaNativa, { src = '', alt = '', dentro = '' } = {}, win = null) {
  const G = require('./guardiaAppunti');
  const firma = async () => { const f = await G.fotoDiSistema(); return JSON.stringify([f.tipi, f.testo, await f.html()]); };
  if (!forme().diImmagine(src)) { copiaNativa(); return false; }
  return G.mentreScrivo(async () => {
    const prima = await firma();
    copiaNativa();
    const fine = Date.now() + COPIA_NATIVA_MS;
    while (Date.now() < fine && (await firma()) === prima) await fra(40);
    const { f, d } = await negliAppunti();
    if (!d.immagine || !d.immagini.some((i) => i.src === src)) return false;
    const png = await f.immagine();
    return png ? copia(immagine(png, { src, alt, dentro }), win) : false;
  });
}

const elenco = (o, v) => (Object.values(o).includes(v) ? v : '');
/** Il tipo di campo e la forma chiesti da una pagina, solo se sono dei nostri. */
const campoValido = (v) => elenco(forme().CAMPO, v) || forme().CAMPO.SEMPLICE;
const formaValida = (v) => elenco(forme().FORMA, v);

async function negliAppunti() {
  const G = require('./guardiaAppunti');
  const f = await G.fotoDiSistema();
  const tipo = G.tipoImmagine(f.tipi);
  const d = forme().leggi({ testo: f.testo, html: await f.html(), immagine: !!tipo });
  return { f, d, tipo };
}

/** «Incolla come» per quel campo: solo le forme che gli appunti hanno adesso. Dell'immagine non legge i pixel. */
async function altreForme(campo) {
  try { return forme().altre(campoValido(campo), (await negliAppunti()).d); } catch (_) { return []; }
}

/**
 * Quello che si incolla in quel campo, nella forma chiesta o in quella che il campo prende: { testo, html, immagine },
 * con l'immagine come data URL. Le altre forme alla pagina non arrivano, salvo i pixel per una casella: chi ha un posto
 * suo per le immagini (la chat, il feedback) la allega, e l'indirizzo resta per gli altri. L'incolla passa anche dalla
 * cronologia; `descrivi: true` se l'immagine c'è rimasta senza descrizione, e la chiede chi la incolla.
 */
async function perIncollare({ campo, forma = '' } = {}, win = null) {
  const F = forme();
  const dove = campoValido(campo);
  const { f, d, tipo } = await negliAppunti();
  const scelta = formaValida(forma) || F.scegli(dove, d);
  const c = F.contenutoDi(d, scelta) || { testo: '', html: '', immagine: false };
  const pixel = c.immagine || (!formaValida(forma) && dove === F.CAMPO.SEMPLICE && d.cosa === 'immagine' && d.immagine);
  const byte = pixel ? await f.immagine() : null;
  const immagine = byte && byte.length ? `data:${tipo};base64,${byte.toString('base64')}` : '';
  const G = require('./guardiaAppunti');
  const tenuta = G.voceDi(f, byte).then((v) => v && G.incollata(v, win))
    .catch((e) => { console.warn('[appunti] cronologia:', e?.message || e); return null; });
  // Un testo non aspetta la cronologia: solo un'immagine ha qualcosa da sapere da lei.
  const r = immagine ? await tenuta : null;
  return { testo: c.testo, html: c.html, immagine, descrivi: !!r && r.tenuta !== false && !r.descritta };
}

module.exports = { scrivi, copia, completaImmagine, link, immagine, segnoRiservato, altreForme, perIncollare, campoValido, formaValida };
