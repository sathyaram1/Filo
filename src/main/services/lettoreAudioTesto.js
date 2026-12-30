// Il testo di un audio aperto nel lettore (#3492): la trascrizione di Filo a pezzi, con le frasi e il loro minuto. Ogni
// pezzo si salva appena arriva: interrotta, riprende da quelli che mancano, e una correzione dell'utente non si riscrive.
// Prove: tests/unit/lettoreAudioMain.test.mjs, tests/lettore-audio.spec.mjs.
'use strict';

const Lettore = require('./lettoreAudio');
const L = globalThis.SN_LETTORE_AUDIO;

const inCorso = new Map();

function ondaDi(id) {
  const o = Lettore.stato(id).onda;
  if (!o || !o.punti) return null;
  return { alSecondo: o.alSecondo, punti: new Uint8Array(Buffer.from(o.punti, 'base64')) };
}

// I pezzi arrivano in ordine ma i mancanti possono stare in mezzo a quelli già fatti: le frasi si tengono per tempo.
function aggiungi(testo, i, frasi) {
  testo.fatti = [...new Set([...(testo.fatti || []), i])].sort((a, b) => a - b);
  testo.frasi = [...(testo.frasi || []), ...frasi].sort((a, b) => a.da - b.da);
}

/** Trascrive ciò che manca. `annuncia(x)`: l'avanzamento e il testo, a chi guarda. → { ok } | { ok: false } coi campi da
 *  cui SN_CHAT_ERRORS compone la frase per l'utente: il messaggio del fornitore non si mostra mai com'è. */
async function trascrivi(id, { origin = '', annuncia = () => {} } = {}) {
  const v = Lettore.voce(id);
  if (!v) return { ok: false, code: 'MEDIA_SCADUTO', error: 'Questo audio non è più aperto: riaprilo dal file.' };
  if (inCorso.has(id)) return { ok: true, giaInCorso: true };
  if (Lettore.stato(id).nonMandare) return { ok: false, code: 'VIETATO', error: 'Hai chiesto di non mandare questo file ai modelli.' };
  const ac = new AbortController();
  inCorso.set(id, ac);
  const di = (x) => { try { annuncia({ id, ...x }); } catch (_) {} };
  try {
    const T = require('./trascriviMedia');
    await require('./chiamateModello').controllaTrascrizione();
    di({ fase: 'leggo' });
    const byte = await Lettore.byteDi(v);
    await T.conDecodificatore(byte, async ({ secondi, pezzi, inizi, pezzo }) => {
      const s = Lettore.stato(id);
      // Lo stesso contenuto si taglia sempre negli stessi pezzi; se il conto non torna si ricomincia.
      if (s.testo && s.testo.totale && s.testo.totale !== pezzi) delete s.testo;
      s.durata = s.durata || secondi;
      const fatti = (s.testo && s.testo.fatti) || [];
      const mancano = Array.from({ length: pezzi }, (_, i) => i).filter((i) => !fatti.includes(i));
      di({ fatti: pezzi - mancano.length, totale: pezzi, secondi });
      const onda = ondaDi(id);
      await T.trascriviPezzi({
        totale: mancano.length, pezzo: (k) => pezzo(mancano[k]), origin, signal: ac.signal,
        onTesto: (t, k) => {
          if (ac.signal.aborted) return;
          const i = mancano[k];
          const nuove = L.frasiConTempo(t, inizi[i], i + 1 < pezzi ? inizi[i + 1] : secondi, onda);
          const ora = Lettore.stato(id);
          // Nasce col primo pezzo arrivato: una trascrizione fallita prima non lascia un testo vuoto che sembra fatto.
          if (!ora.testo) ora.testo = { frasi: [], fatti: [] };
          ora.testo.totale = pezzi;
          aggiungi(ora.testo, i, nuove);
          ora.testo.completo = ora.testo.fatti.length >= pezzi;
          Lettore.salvaStato(id);
          di({ fatti: ora.testo.fatti.length, totale: pezzi, secondi, frasi: ora.testo.frasi, completo: ora.testo.completo });
        },
      });
    }, ac.signal);
    const fine = Lettore.stato(id);
    di({ finito: true, frasi: (fine.testo && fine.testo.frasi) || [], completo: true, vuoto: !(fine.testo && fine.testo.frasi.length) });
    return { ok: true };
  } catch (e) {
    const fermata = ac.signal.aborted;
    if (!fermata) console.warn('[Filo] trascrizione nel lettore non riuscita:', (e && e.message) || e);
    di({ finito: true, fermata });
    return {
      ok: false, fermata, error: (e && e.message) || '', ...globalThis.SN_CHAT_ERRORS.rimedioDellErrore(e || {}),
      ...(e && typeof e.userMessage === 'string' ? { userMessage: e.userMessage } : {}),
    };
  } finally {
    inCorso.delete(id);
  }
}

function ferma(id) {
  const ac = inCorso.get(id);
  if (ac) ac.abort();
  return { ok: !!ac };
}

/** Il testo già fatto dal riquadro di «Trascrivi»: entra nel lettore senza rifare la chiamata. */
function porta(id, fatta) {
  const s = Lettore.stato(id);
  if (s.testo && s.testo.frasi && s.testo.frasi.length) return;
  const testo = { frasi: [], fatti: [], totale: fatta.totale };
  for (const p of fatta.pezzi) aggiungi(testo, p.i, L.frasiConTempo(p.testo, p.da, p.a, ondaDi(id)));
  testo.completo = testo.fatti.length >= fatta.totale;
  if (testo.fatti.length) { s.testo = testo; s.tipo = s.tipo || 'parlato'; Lettore.salvaStato(id); }
}

module.exports = { trascrivi, ferma, porta, inCorso: (id) => inCorso.has(id) };
