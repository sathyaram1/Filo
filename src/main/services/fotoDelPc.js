// Le foto dell'utente chieste a parole (#3498): prima si restringe qui, da nome, cartella e data, senza mandare niente
// fuori; poi un modello guarda le candidate, rimpicciolite e a gruppi. Tetti in src/shared/sfondoHome.js, livelli in
// actionLevels.js. Prove: tests/unit/fotoDelPc.test.mjs, tests/sfondo-a-parole.spec.mjs.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const Indice = require('./documentiIndice');
const { variabileDiProva } = require('../variabiliDiProva');

const S = () => globalThis.SN_SFONDO_HOME;
// Quanti gruppi insieme dopo il primo: tre dimezzano l'attesa di chi cerca una foto dal nome qualunque.
const GRUPPI_INSIEME = 3;

function cartellaImmagini() {
  const prova = variabileDiProva('FILO_IMMAGINI_DIR');
  if (prova) return path.resolve(prova);
  // Nelle prove le foto vere di chi le lancia restano fuori, come i suoi documenti.
  if (process.env.NODE_ENV === 'test' || variabileDiProva('FILO_USER_DATA')) return '';
  try { return require('electron').app.getPath('pictures'); } catch (_) { return ''; }
}

const NOMI_IMMAGINI = /^(?:le |la cartella )?(?:immagini|pictures|foto|le mie foto)$/i;

// → { cartelle, percorso, rete, manca }: dove si cerca. Senza una cartella detta: Immagini, Scrivania, Download.
async function dove(cartella) {
  const detta = String(cartella || '').trim();
  const esiste = async (p) => { try { return !!p && (await fsp.stat(p)).isDirectory(); } catch (_) { return false; } };
  if (!detta) {
    const tutte = [cartellaImmagini(), Indice.cartellaDiSerie('scrivania'), Indice.cartellaDiSerie('download')];
    const vive = [];
    for (const p of tutte) if (await esiste(p) && !vive.includes(p)) vive.push(p);
    return { cartelle: vive, percorso: '', rete: false, manca: false };
  }
  if (NOMI_IMMAGINI.test(detta)) { const p = cartellaImmagini(); return { cartelle: p ? [p] : [], percorso: '', rete: false, manca: !(await esiste(p)) }; }
  const ch = await Indice.cartellaChiesta(detta);
  if (ch.rete) return { cartelle: [], percorso: '', rete: true, manca: false };
  return { cartelle: ch.percorso ? [ch.percorso] : [], percorso: ch.serie ? '' : ch.percorso, rete: false, manca: !(await esiste(ch.percorso)) };
}

// ── La data di scatto ───────────────────────────────────────────────────────

// Millisecondi della data scritta dalla fotocamera (EXIF), o 0. Il file copiato da un telefono ha la data della copia.
function dataDiScatto(b) {
  const i = b.indexOf('Exif\u0000\u0000', 0, 'latin1');
  if (i < 0 || i + 14 > b.length) return 0;
  const t = i + 6;
  const le = b.toString('latin1', t, t + 2) === 'II';
  const u16 = (o) => (o + 2 <= b.length ? (le ? b.readUInt16LE(o) : b.readUInt16BE(o)) : 0);
  const u32 = (o) => (o + 4 <= b.length ? (le ? b.readUInt32LE(o) : b.readUInt32BE(o)) : 0);
  const cerca = (ifd, tag) => {
    const n = u16(ifd);
    for (let k = 0; k < n && k < 500; k++) { const v = ifd + 2 + k * 12; if (u16(v) === tag) return v; }
    return 0;
  };
  const testoDi = (v) => { const o = t + u32(v + 8); return b.toString('latin1', o, o + 19); };
  const ifd0 = t + u32(t + 4);
  const sotto = cerca(ifd0, 0x8769);
  const v = (sotto && cerca(t + u32(sotto + 8), 0x9003)) || cerca(ifd0, 0x0132);
  const m = v ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(testoDi(v)) : null;
  if (!m) return 0;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return Number.isFinite(d) ? d : 0;
}

async function scatto(file) {
  if (!/\.jpe?g$/i.test(file)) return 0;
  let f = null;
  try {
    f = await fsp.open(file, 'r');
    const { buffer, bytesRead } = await f.read(Buffer.alloc(131072), 0, 131072, 0);
    return dataDiScatto(buffer.subarray(0, bytesRead));
  } catch (_) { return 0; } finally { if (f) await f.close().catch(() => {}); }
}

async function aGruppi(voci, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, voci.length) }, async () => { while (i < voci.length) await fn(voci[i++]); }));
}

// ── La scrematura ───────────────────────────────────────────────────────────

const giorno = (v, fine) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(v || '').trim());
  return m ? new Date(+m[1], +m[2] - 1, +m[3], ...(fine ? [23, 59, 59, 999] : [])).getTime() : 0;
};
const piatto = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Le parole le sceglie il modello («gatto», «cat», «Micio»): qui si guarda solo se stanno nel nome o nella cartella. Chi
// le ha passa davanti, le altre restano in coda, dalla più recente.
async function candidate({ cartella = '', parole = [], dal = '', al = '' } = {}, luogo = null) {
  const d = luogo || await dove(cartella);
  const { siLegge } = require('./immagineRidotta');
  const vuoto = { voci: [], nominate: 0, nuvola: 0, negate: [], pieno: false, ...d };
  if (d.rete || d.manca || !d.cartelle.length) return vuoto;
  const { trovati, negate, pieno } = await Indice.elenca(d.cartelle, siLegge);
  let nuvola = 0;
  let voci = [];
  for (const [file, st] of trovati) {
    // Una foto che sta solo nel cloud si scaricherebbe per intero: l'utente non l'ha chiesto.
    if (st.nuvola) { nuvola++; continue; }
    voci.push({ file, quando: st.m });
  }
  const da = giorno(dal, false);
  const a = giorno(al, true);
  if (da || a) {
    await aGruppi(voci, 16, async (v) => { v.quando = (await scatto(v.file)) || v.quando; });
    voci = voci.filter((v) => (!da || v.quando >= da) && (!a || v.quando <= a));
  }
  const cercate = (Array.isArray(parole) ? parole : String(parole || '').split(/[,;\n]/)).map((p) => piatto(p).trim()).filter((p) => p.length > 1);
  const radice = (f) => d.cartelle.find((c) => f.startsWith(c)) || '';
  for (const v of voci) {
    const nome = piatto(v.file.slice(radice(v.file).length));
    v.nominata = cercate.some((p) => nome.includes(p));
  }
  voci.sort((x, y) => (y.nominata - x.nominata) || (y.quando - x.quando) || (x.file < y.file ? -1 : 1));
  return { ...d, voci, nominate: voci.filter((v) => v.nominata).length, nuvola, negate, pieno };
}

// Quali foto sono rimaste fuori e perché, in una frase per l'utente; '' se nessuna. Taciute, chi cerca conclude che la foto
// non esiste. La usano la ricerca e il carosello preso da una cartella.
function fraseSaltate({ nuvola = 0, negate = [], pieno = false, delicate = 0, mancate = 0 } = {}) {
  const conta = (n, una, tante) => (n ? [n === 1 ? `una ${una}` : `${n} ${tante}`] : []);
  const foto = [
    ...conta(nuvola, 'sta solo nel cloud e non l\'ho scaricata', 'stanno solo nel cloud e non le ho scaricate'),
    ...conta(delicate, 'è uno screenshot di una pagina delicata e resta sul computer', 'sono screenshot di pagine delicate e restano sul computer'),
    ...conta(mancate, 'non si apre', 'non si aprono'),
  ];
  const nomi = negate.map((c) => `«${path.basename(c) || c}»`).join(', ');
  return [
    foto.length ? `foto non guardate: ${foto.join('; ')}` : '',
    nomi ? `il sistema non mi lascia leggere ${nomi}: ${Indice.comeDarePermesso()}` : '',
    pieno ? 'la cartella ha troppi file e non sono arrivato in fondo: indicane una più piccola' : '',
  ].filter(Boolean).join('. ');
}

// ── Lo sguardo del modello ──────────────────────────────────────────────────

const numeriDi = (testo, n) => {
  const m = /\{[\s\S]*\}/.exec(String(testo || ''));
  try {
    const l = JSON.parse(m ? m[0] : '').trovate;
    return [...new Set((Array.isArray(l) ? l : []).map(Number))].filter((k) => Number.isInteger(k) && k >= 1 && k <= n);
  } catch (_) { return []; }
};

// Quanti token pesa una richiesta: le miniature di un gruppo più le istruzioni. Serve solo alla stima detta all'utente.
const TOKEN_PER_FOTO = 300;
async function stimaCosto(quante) {
  try {
    const s = await require('./costoModelli').stimaFunzione(globalThis.SN_CONST.ACTIONS.DESCRIBE_IMAGE, {
      Defaults: require('./defaultsStore'), prompt: Math.min(quante, S().FOTO_A_GRUPPO) * TOKEN_PER_FOTO + 200,
    });
    if (!s || !s.ok) return '';
    const v = s.valore * Math.ceil(quante / S().FOTO_A_GRUPPO);
    // Sotto il centesimo «circa 0,00096 $» in una domanda si legge peggio di quanto dica.
    if (s.modo === 'dollari' && v < 0.01) return 'meno di 0,01 $';
    const c = s.modo === 'dollari' ? globalThis.SN_STIMA_COSTO.cifraDollari(v) : globalThis.SN_STIMA_COSTO.cifraCrediti(v);
    return `${c.circa ? 'circa ' : ''}${c.testo}`;
  } catch (_) { return ''; }
}

// `voci`: le candidate da guardare, già entro il tetto. `trovata(voce, riduci)` a ogni foto giusta, nell'ordine.
// Il primo giro è un gruppo solo: spesso basta. Trovata una foto col nome giusto si finiscono quelle col nome giusto;
// trovata fra le altre si fa ancora un giro, per le alternative. Il resto delle foto dell'utente non parte per riempire.
// → { guardate, trovate, mancate, delicate, passate, errore?, fermata? }: `passate` è quante dell'elenco sono fatte.
async function guarda(voci, { cosa, sfondo = false, gate, segnale, avanzamento, trovata }) {
  const P = globalThis.SN_CONST.PROMPTS;
  const Delicate = require('./immaginiDelicate').perFilo();
  const elenco = voci.slice(0, S().FOTO_AL_MASSIMO);
  const esito = { guardate: 0, trovate: 0, mancate: 0, delicate: 0, passate: 0 };
  const nominate = elenco.filter((v) => v.nominata).length;
  let perNome = false;
  let giriDopo = 0;
  const giusta = [];
  await require('./immagineRidotta').conRiduttore(async (riduci) => {
    const miniature = async (gruppo) => {
      const out = [];
      for (const v of gruppo) {
        // Uno screenshot di una pagina delicata salvato fra le foto resta fuori dal modello anche da qui.
        let resta = false;
        if (/\.png$/i.test(v.file)) { try { resta = await Delicate.daDelicata(await fsp.readFile(v.file)); } catch (_) { resta = true; } }
        if (resta) { esito.delicate++; continue; }
        const m = await riduci({ file: v.file }, { lato: S().LATO_MINIATURA, qualita: 0.72 });
        if (m) out.push({ v, dato: m.dato }); else esito.mancate++;
      }
      return out;
    };
    while (esito.passate < elenco.length && esito.trovate < S().FOTO_BASTANO) {
      const i = esito.passate;
      if (esito.trovate && i >= nominate && (perNome || giriDopo++ > 0)) break;
      if (segnale && segnale.aborted) { esito.fermata = true; break; }
      try { if (avanzamento) avanzamento(i + 1, elenco.length); } catch (_) {}
      const giro = elenco.slice(i, i + S().FOTO_A_GRUPPO * (i ? GRUPPI_INSIEME : 1));
      const gruppi = [];
      for (let k = 0; k < giro.length; k += S().FOTO_A_GRUPPO) gruppi.push(giro.slice(k, k + S().FOTO_A_GRUPPO));
      const risposte = [];
      // Le miniature una alla volta (una finestra sola), le domande al modello insieme.
      for (const g of gruppi) {
        const m = await miniature(g);
        risposte.push(m.length ? gate.text({
          action: globalThis.SN_CONST.ACTIONS.DESCRIBE_IMAGE, messages: P.cercaFoto({ cosa, sfondo, immagini: m.map((x) => x.dato) }), ...(segnale ? { signal: segnale } : {}),
        }).then((t) => { esito.guardate += m.length; return numeriDi(t, m.length).map((n) => m[n - 1].v); }, (e) => { if (segnale && segnale.aborted) esito.fermata = true; else esito.errore = e; return []; }) : []);
      }
      for (const r of risposte) giusta.push(...await r);
      while (giusta.length && esito.trovate < S().FOTO_BASTANO) {
        const v = giusta.shift();
        if (await trovata(v, riduci)) { esito.trovate++; perNome = perNome || !!v.nominata; }
      }
      if (esito.fermata) break;
      esito.passate = i + giro.length;
      // Un modello che non risponde non risponderà nemmeno al gruppo dopo: si dice, senza spendere sul resto.
      if (esito.errore) break;
    }
  });
  return esito;
}

module.exports = { dove, candidate, fraseSaltate, guarda, stimaCosto, dataDiScatto, cartellaImmagini };
