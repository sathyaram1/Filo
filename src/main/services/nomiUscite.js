// Chi può leggere i nomi delle uscite audio in una scheda, e quando (#2406): solo Filo, mentre porta il suono su un'altra.
// In quel tempo le letture della pagina aspettano (preload/nomi-uscite.js). Non concede niente altro.
// Prove: tests/unit/nomiUscite.test.mjs e tests/volume-scheda.spec.mjs.
'use strict';

const APERTI_MS = 3000;
// Una lettura della pagina che non dice mai di aver finito (frame chiuso a metà) non blocca lo spostamento per sempre.
const LETTURA_MS = 1500;

const stati = new WeakMap();
const di = (wc) => { let s = stati.get(wc); if (!s) stati.set(wc, s = { aperte: [], letture: [] }); return s; };
// Chromium scrive l'origine con la barra in fondo, il frame senza.
const piega = (o) => String(o || '').replace(/\/+$/, '');
const pulisci = (s) => { const t = Date.now(); s.aperte = s.aperte.filter((a) => a.fino > t); s.letture = s.letture.filter((l) => l.fino > t); };
const togli = (elenco, origine) => { const i = elenco.findIndex((x) => x.origine === origine); return i < 0 ? null : elenco.splice(i, 1)[0]; };

// Risponde quando le letture della pagina già partite sono finite: Chromium decide sui nomi mentre risponde, e una di
// quelle li porterebbe al sito.
async function apri(wc, origine) {
  const o = piega(origine);
  if (!wc || !o || o === 'null') return false;
  const s = di(wc);
  pulisci(s);
  const a = { origine: o, pronta: false, fino: Date.now() + LETTURA_MS + APERTI_MS };
  s.aperte.push(a);
  for (const l of s.letture.filter((x) => x.origine === o)) await l.finita;
  if (!s.aperte.includes(a)) return false;
  a.pronta = true;
  a.fino = Date.now() + APERTI_MS;
  return true;
}
function chiudi(wc, origine) { if (wc && stati.has(wc)) togli(di(wc).aperte, piega(origine)); }

// La domanda di Chromium (permessiPagine.js): l'origine è quella del frame che legge.
function leggibili(wc, origine) {
  const s = wc && stati.get(wc);
  if (!s) return false;
  pulisci(s);
  return s.aperte.some((a) => a.pronta && a.origine === piega(origine));
}

// La pagina sta per leggere l'elenco: `false`, aspetti.
function legge(wc, origine) {
  if (!wc) return true;
  const o = piega(origine);
  const s = di(wc);
  pulisci(s);
  if (s.aperte.some((a) => a.origine === o)) return false;
  const l = { origine: o, fino: Date.now() + LETTURA_MS };
  l.finita = new Promise((ok) => { l.fine = ok; const t = setTimeout(ok, LETTURA_MS); if (t.unref) t.unref(); });
  s.letture.push(l);
  return true;
}
function letto(wc, origine) {
  const l = wc && stati.has(wc) ? togli(di(wc).letture, piega(origine)) : null;
  if (l) l.fine();
}

const origineDi = (event) => { try { return event.senderFrame.origin; } catch (_) { return ''; } };

module.exports = { apri, chiudi, leggibili, legge, letto, origineDi };
