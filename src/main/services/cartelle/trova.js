// La cartella nominata a parole in chat (#4486): un posto («i Download»), un percorso, o il nome di una cartella ovunque
// sia. Se più d'una risponde a quel nome non sceglie il codice: le dà tutte, e il modello decide o chiede.
// Prove: tests/unit/cartelleAzioni.test.mjs.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const Posti = require('./posti');
const Elenco = require('./elenco');
const Nomi = require('./nomi');
const { stessoPercorso } = require('../stessoPercorso');

const SIMILI = 8;
const eCartella = async (p) => { try { return (await fsp.stat(p)).isDirectory(); } catch (_) { return false; } };
const ARTICOLI = /^(?:(?:la|le|i|gli|il|lo)\s+|l['’])?(?:cartell[ae]\s+)(?:(?:dei|degli|delle|dell['’]|del|della|di)\s+)?/i;

async function colNome(nome) {
  const piega = globalThis.SN_FILE_APP.piega;
  const noti = await Posti.posti();
  const out = [];
  const aggiungi = (p) => { if (!Posti.chiusa(p) && !out.some((x) => stessoPercorso(x.p, p))) out.push({ p, n: path.basename(p), dove: Nomi.dove(path.dirname(p), noti) }); };
  // Le cartelle appena create, e i nomi di due lettere, l'elenco di tutti i nomi non li dà: si guardano i posti.
  for (const b of [...noti.posti, ...noti.dischi]) {
    for (const d of await fsp.readdir(b.p, { withFileTypes: true }).catch(() => [])) if (d.isDirectory() && piega(d.name) === piega(nome)) aggiungi(path.join(b.p, d.name));
  }
  for (const v of await Nomi.cartelle(nome)) aggiungi(v.p);
  const veri = [];
  for (const x of out.slice(0, 60)) if (await eCartella(x.p)) veri.push(x);
  const uguali = veri.filter((x) => piega(x.n) === piega(nome));
  return { uguali, simili: veri.filter((x) => !uguali.includes(x)) };
}

/**
 * → { p, altre } la cartella, e quelle che le somigliano; { quali } se ce n'è più d'una; { no } la frase di chi non c'è.
 * Una voce è { p, n, dove }. Su un altro computer non si guarda nemmeno.
 */
async function trova(detto, { cwd = '' } = {}) {
  const s = String(detto == null ? '' : detto).trim().replace(/^["«“'`]+|["»”'`]+$/g, '').trim();
  if (!s) return { no: 'manca il nome della cartella' };
  const posto = Posti.postoAVoce(s);
  if (posto) return await eCartella(posto) ? { p: posto, altre: [] } : { no: 'su questo computer non c\'è' };
  const DR = require('../documentRead');
  if (DR.percorsoDiRete(s)) return { no: 'sta su un altro computer della rete' };
  const nudo = s.replace(ARTICOLI, '').trim() || s;
  if (/[\\/]|^~|^[a-z]:/i.test(s)) {
    const pezzi = s.split(/[\\/]+/).filter(Boolean);
    const primo = !path.isAbsolute(s) && !s.startsWith('~') && Posti.postoAVoce(pezzi[0]);
    const p = Elenco.risolvi(primo ? path.join(primo, ...pezzi.slice(1)) : DR.normalizePath(s, cwd));
    if (p === null) return { no: 'sta su un altro computer della rete' };
    if (p && await eCartella(p)) return { p, altre: [] };
    const alt = p ? await DR.risolviTollerante(p).catch(() => null) : null;
    if (alt && alt.path && !DR.percorsoDiRete(alt.path) && await eCartella(alt.path)) return { p: alt.path, altre: [] };
    if (p && await fsp.stat(p).then(() => true, () => false)) return { no: 'è un file, non una cartella' };
    return { no: 'a quel percorso non c\'è nessuna cartella' };
  }
  const { uguali, simili } = await colNome(nudo);
  if (uguali.length === 1) return { p: uguali[0].p, altre: simili.slice(0, SIMILI) };
  if (uguali.length > 1) return { quali: uguali.slice(0, 20) };
  if (simili.length === 1) return { p: simili[0].p, altre: [], simile: true };
  return simili.length ? { quali: simili.slice(0, 20) } : { no: 'nessuna cartella ha un nome così' };
}

module.exports = { trova };
