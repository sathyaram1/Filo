// Le foto per lo sfondo della home cercate sul web (#3498): Wikimedia Commons per prima, che ha originali grandi con
// autore e licenza; dove non ne ha abbastanza, Tavily, misurando i byte. Quale basta lo dice src/shared/sfondoHome.js.
// Prove: tests/unit/sfondiDalWeb.test.mjs, tests/sfondo-a-parole.spec.mjs.

'use strict';

const Commons = require('./commons');

// Una foto grande pesa qualche MB: su una linea lenta i dieci secondi di una foto in chat non bastano.
const ATTESA_FOTO_MS = 30000;
const TETTO_SCARICA = 30 * 1024 * 1024;
const QUANTE_RISULTATI = 20;
// Le larghezze che Wikimedia tiene già pronte: chiederne un'altra la fa ridisegnare, e può essere rifiutata.
const LARGHEZZE = [1920, 3840];
// «Immagine in vetrina» e «immagine di qualità» di Commons, scelte da chi cura il catalogo.
const SCELTE = 'haswbstatement:P6731=Q63348049|P6731=Q63348069';

if (!globalThis.SN_SFONDO_HOME) require('../../shared/sfondoHome.js');
const S = () => globalThis.SN_SFONDO_HOME;

const soloTesto = (html, max) => Commons.unaRiga(String(html == null ? '' : html).replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), max);

function voceCommons({ ii, titolo }, schermo) {
  if (!/^image\/(jpeg|png|webp)$/.test(String(ii.mime || ''))) return null;
  const passo = LARGHEZZE.find((l) => l >= schermo.larghezza && l * (ii.height / ii.width) >= schermo.altezza) || Infinity;
  const ridotta = passo < ii.width && ii.thumburl && Number(ii.thumbwidth) >= passo;
  const meta = ii.extmetadata || {};
  return {
    immagine: String((ridotta ? ii.thumburl : ii.url) || ''), titolo, sito: Commons.SITO,
    pagina: ii.descriptionurl || '', larghezza: ii.width, altezza: ii.height,
    autore: soloTesto(meta.Artist && meta.Artist.value, 120), licenza: soloTesto(meta.LicenseShortName && meta.LicenseShortName.value, 60),
  };
}

// Le due ricerche insieme: prima le foto scelte dai curatori, poi le altre.
async function commons(query, schermo) {
  const misura = `filetype:bitmap filew:>${schermo.larghezza - 1} fileh:>${schermo.altezza - 1}`;
  const larga = LARGHEZZE.find((l) => l >= schermo.larghezza) || LARGHEZZE[LARGHEZZE.length - 1];
  const chiedi = (testo) => Commons.cerca(testo, {
    quante: QUANTE_RISULTATI, larghezza: larga, campi: 'url|size|mime|extmetadata', extra: { iiextmetadatafilter: 'Artist|LicenseShortName' },
  });
  const esiti = await Promise.allSettled([chiedi(`${query} ${misura} ${SCELTE}`), chiedi(`${query} ${misura}`)]);
  if (esiti.every((e) => e.status === 'rejected')) throw esiti[0].reason;
  return esiti.flatMap((e) => (e.status === 'fulfilled' ? e.value : []).map((p) => voceCommons(p, schermo))).filter((v) => v && /^https:\/\//i.test(v.immagine));
}

// Da dove riprendere grande una foto già mostrata piccola: di un'anteprima di Commons la larghezza pronta che basta allo
// schermo, poi l'originale (più stretto di quella, la larghezza pronta non c'è).
function piuGrandi(url, schermo) {
  const m = /^(https:\/\/upload\.wikimedia\.org\/.+)\/thumb\/(.+)\/\d+px-([^/]+)$/.exec(url);
  if (!m) return [url];
  const larga = LARGHEZZE.find((l) => l >= schermo.larghezza) || LARGHEZZE[LARGHEZZE.length - 1];
  return [`${m[1]}/thumb/${m[2]}/${larga}px-${m[3]}`, `${m[1]}/${m[2]}`];
}

// Lo schermo principale in pixel veri: è lì che la home si apre di solito.
function schermo() {
  try {
    const d = require('electron').screen.getPrimaryDisplay();
    return S().schermoUtile({ larghezza: d.size.width * d.scaleFactor, altezza: d.size.height * d.scaleFactor });
  } catch (_) { return S().schermoUtile(); }
}

// `scarica(url)` → byte o null; `copia(voce, byte)` → la voce con la sua copia, o null. `prima(voce)` parte appena la
// prima immagine è pronta, mentre le altre arrivano: lo sfondo non aspetta le alternative.
// → { voci, trovate, provate, arrivate, ricerca, scarico }: quante candidate c'erano, quante si è provato a scaricare e
// quante sono arrivate, l'errore del catalogo e quello dei byte. Servono a dire perché non ce n'è nessuna.
async function raccogli(liste, { quante, misura, gia, scarica, copia, prima }) {
  const fatte = [];
  let trovate = 0;
  let arrivate = 0;
  let ricerca = null;
  let scarico = null;
  const usate = new Set();
  for (const lista of liste) {
    if (fatte.length >= quante) break;
    // Un motore di scorta che non va non dice che la ricerca non è riuscita: conta il primo, che ha il catalogo.
    let candidate = await lista.cerca().catch((e) => { if (lista === liste[0]) ricerca = e; return []; });
    trovate += candidate.length;
    candidate = lista.daMisurare ? candidate.filter((c) => !(gia && gia.has(c.immagine))) : S().scegli(candidate, misura, gia);
    const coda = candidate.filter((c) => c.immagine && !usate.has(c.immagine)).slice(0, quante * 3);
    const prendi = (c) => {
      usate.add(c.immagine);
      return (async () => {
        const buf = await scarica(c.immagine).catch((e) => { scarico = scarico || e; return null; });
        if (!buf) return null;
        arrivate++;
        const vera = lista.daMisurare ? { ...c, ...lista.daMisurare(buf) } : c;
        return S().vaBene(vera, misura) ? copia(vera, buf) : null;
      })().catch(() => null);
    };
    const inVolo = coda.splice(0, quante - fatte.length).map(prendi);
    for (let k = 0; k < inVolo.length; k++) {
      const v = await inVolo[k];
      if (!v) { if (coda.length) inVolo.push(prendi(coda.shift())); continue; }
      fatte.push(v);
      if (fatte.length === 1 && prima) await prima(v);
    }
  }
  return { voci: fatte, trovate, provate: usate.size, arrivate, ricerca, scarico };
}

module.exports = { commons, schermo, raccogli, voceCommons, piuGrandi, ATTESA_FOTO_MS, TETTO_SCARICA };
