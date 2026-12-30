// Il parlato trascritto con TRASCRIVI_MEDIA (#519) come torna al modello: l'ha detto uno sconosciuto, entra imbustato
// come una pagina letta. Un audio che non si legge torna col perché e l'alternativa, perché il modello non risponda
// vuoto né inventi. Gli esiti li fa trascriviMedia.js.
'use strict';

const PageRead = require('./pageRead');

function esitiPerModello(actions, tagliaInteri) {
  if (!Array.isArray(actions)) return '';
  const E = globalThis.SN_ESTERNO;
  const blocks = [];
  for (const a of actions) {
    if (!a || String(a.type || '').toUpperCase() !== 'TRASCRIVI_MEDIA') continue;
    const out = a._output;
    if (!out) continue;
    const indirizzo = E.perCanaleSistema(tagliaInteri(String(out.trascritto || globalThis.SN_ACTION_LEVELS.indirizzoDi(a) || ''), 500));
    const imbustata = () => E.imbustaCampi({ tipo: 'PAGINA_WEB', campi: { Indirizzo: indirizzo }, corpo: String(out.trascrizione), conIntestazione: true, max: PageRead.MAX_TEXT_CHARS + 4000 });
    if (out.fermata) {
      const perche = out.motivo ? `interrotta: ${E.perCanaleSistema(String(out.motivo))}` : 'fermata dall\'utente';
      const manca = Number(out.mancano) > 0 ? ` Qui sotto mancano gli ultimi ${out.mancano} caratteri già trascritti, che l'utente vede nella chat.` : '';
      blocks.push(`[Trascrizione PARZIALE di "${indirizzo}", ${perche}. Copre l'audio da 0:00 a ${out.fermata} di ${out.durata}; il resto non è trascritto.${manca} `
        + 'Se la usi, di\' fin dove arriva. Per finirla richiama web(trascrivi) con lo stesso url: riparte da lì senza rifare i pezzi già fatti.]\n'
        + (out.trascrizione ? imbustata() : '[In quel tratto non si sente parlato.]'));
      continue;
    }
    if (out.errore) {
      const frase = E.perCanaleSistema(String(out.frase || 'trascrizione non riuscita'));
      const alternativa = out.alternativa ? ` ${E.perCanaleSistema(String(out.alternativa))}` : '';
      blocks.push(`[Audio "${indirizzo}" NON trascritto: ${frase}${alternativa} Dillo all'utente; non inventare il contenuto.]`);
      continue;
    }
    const quale = qualeVocale(out.vocale);
    if (!out.trascrizione) {
      blocks.push(`[Audio "${indirizzo}" trascritto (durata ${out.durata || '?'}): nell'audio non si sente parlato. Dillo all'utente.]${quale}`);
      continue;
    }
    const chiesto = Number(out.chiesto) || 0;
    const seguito = Number.isFinite(out.seguito)
      ? `\n[La trascrizione continua: il seguito con web(trascrivi), lo stesso url${chiesto ? `, vocale: ${chiesto}` : ''} e da: ${out.seguito}.]` : '';
    // I sottotitoli di YouTube (#1815) li ha scritti chi carica il video, o YouTube: non c'è una durata né dei pezzi.
    const come = out.fonte === 'sottotitoli'
      ? `presa dai sottotitoli della pagina: ${E.perCanaleSistema(String(out.sottotitoli || 'sottotitoli del video'))}, coi tempi fra quadre`
      : `${out.fonte === 'scheda' ? 'dalla scheda aperta' : out.fonte === 'pagina' ? 'dal media della pagina' : 'scaricato'}, `
        + `durata ${out.durata || '?'}, ${out.pezzi || 1} pezzi`;
    blocks.push(`[Trascrizione del parlato di un audio o un video (${come})]\n`
      + E.imbustaCampi({ tipo: 'PAGINA_WEB', campi: { Indirizzo: indirizzo }, corpo: String(out.trascrizione), conIntestazione: true, max: PageRead.MAX_TEXT_CHARS + 4000 })
      + quale + seguito);
  }
  return blocks.join('\n\n');
}

// Con più vocali nella scheda (#3199) il modello deve dire quale ha letto, e sapere come averne un altro.
function qualeVocale(v) {
  if (!v) return '';
  const n = Number(v.numero) || 0;
  const totale = Number(v.totale) || 0;
  const scelto = v.come === 'ascoltato' ? 'quello che l\'utente ha ascoltato per ultimo'
    : v.come === 'numero' ? `il numero ${n} dal basso` : 'l\'ultimo in basso';
  const scelta = totale > 1
    ? `Nella scheda si vedono ${totale} vocali: questo è ${scelto}. Dillo; per un altro richiama con vocale: da 1 (l'ultimo) a ${totale}.` : '';
  const partito = v.avviato ? 'Per averne il file Filo l\'ha fatto partire senza audio: il sito può segnarlo come ascoltato. Dillo.' : '';
  return scelta || partito ? `\n[${[scelta, partito].filter(Boolean).join(' ')}]` : '';
}

module.exports = { esitiPerModello };
