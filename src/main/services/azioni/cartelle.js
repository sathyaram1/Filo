// Le cartelle del computer chieste in chat (#4486): aprirne una nell'app File, crearne una, spostare o copiare file. I
// file li tocca solo cartelle/operazioni.js, con l'«Annulla» dei cambi. Prove: tests/unit/cartelleAzioni.test.mjs.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const Trova = require('../cartelle/trova');
const Posti = require('../cartelle/posti');
const { getAssistantCwd, cartellaDelComando, bersagliMostrati, perimetroLettura, percorsiDellAzione } = require('../porteUscita');
const { winOf } = require('../handlersComuni');

// Oltre, il popup sarebbe illeggibile: il resto si chiede con un'altra richiesta, e lo si dice.
const LOTTO_SPOSTA = 1000;
const fermo = (output) => ({ executed: false, kept: false, output });
const cwdDi = (sender) => cartellaDelComando(getAssistantCwd(sender));
const detto = (v) => (typeof v === 'string' ? v.trim() : '');
const vero = (v) => v === true || /^(?:true|1|s[iì]|yes)$/i.test(String(v ?? ''));

// Un file nascosto o di un programma non si tocca da qui; un altro disco sì, ma lo si chiede sempre.
function confine(p, perimetro) {
  const C = globalThis.SN_CMD_CLASSIFY;
  if (!C || C.diRete(p, perimetro)) return 'sta su un altro computer della rete';
  if (C.privato(p, perimetro)) return 'è un file nascosto o di un programma';
  return C.fuoriPerimetro(p, perimetro) ? 'fuori' : '';
}

/** La cartella detta, o l'esito da dare al modello quando non è una sola. */
async function cartellaDetta(v, sender, extra = {}) {
  const r = await Trova.trova(v, { cwd: cwdDi(sender) });
  if (r.p) return { r };
  return { no: fermo({ ...extra, cartella: detto(v), ...(r.quali ? { quali: r.quali } : { error: r.no }) }) };
}

// ── Aprire ──

async function azioneApriCartella(action, { sender }) {
  const { r, no } = await cartellaDetta(action.cartella ?? action.percorso ?? action.path, sender);
  if (no) return no;
  const ok = await require('../cartelle/apri').cartella(r.p, winOf(sender));
  return { executed: !!ok, kept: false, output: { aperta: r.p, nome: path.basename(r.p) || r.p, ...(r.altre.length ? { altre: r.altre } : {}), ...(r.simile ? { simile: true } : {}), ...(ok ? {} : { error: 'non si è aperta' }) } };
}

// ── Creare ──

async function preparaCreaCartella(action, { sender, confirmed }) {
  if (confirmed) return null;
  delete action._verso;
  action.nome = require('../cartelle/operazioni').nomeScritto(detto(action.nome ?? action.cartella));
  if (!action.nome) return fermo({ error: 'manca il nome della cartella nuova' });
  const { r, no } = await cartellaDetta(detto(action.dove ?? action.in) || 'Documenti', sender);
  if (no) return no;
  const c = confine(r.p, perimetroLettura(sender));
  if (c && c !== 'fuori') return fermo({ error: `lì non si può: ${c}` });
  action._verso = { p: r.p, n: path.basename(r.p) || r.p, ...(c ? { fuori: true } : {}) };
  const gia = path.join(r.p, action.nome);
  if (await fsp.stat(gia).then((s) => s.isDirectory(), () => false)) return { executed: true, kept: false, output: { creata: gia, gia: true } };
  return null;
}
async function azioneCreaCartella(action, { sender, confirmed }) {
  const verso = confirmed ? (bersagliMostrati(sender, action) || {}).verso : action._verso;
  if (!verso || !verso.p) return fermo({ error: 'la cartella non è più quella di prima: riprova' });
  const r = await require('../cartelle/operazioni').crea(verso.p, action.nome);
  return r.ok ? { executed: true, kept: false, output: { creata: r.a } } : fermo({ error: r.frase });
}

// ── Spostare e copiare ──

const MAGICO = /[*?]/;
const daGlob = (s) => new RegExp(`^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');

async function preparaSpostaFile(action, { sender, confirmed }) {
  if (confirmed) return null;
  for (const k of ['_file', '_verso', '_saltati', '_oltre']) delete action[k];
  const DR = require('../documentRead');
  const perimetro = perimetroLettura(sender);
  const chiesti = percorsiDellAzione(action);
  if (!chiesti.length) return fermo({ error: 'indica i file, coi loro percorsi' });
  const { r: d, no } = await cartellaDetta(action.dove ?? action.in ?? action.verso, sender, { verso: true });
  if (no) return no;
  const cd = confine(d.p, perimetro);
  const noLi = cd && cd !== 'fuori' ? cd : Posti.intoccabile(d.p, { contenuto: true }) ? 'è una cartella del sistema' : '';
  if (noLi) return fermo({ error: `in quella cartella non si può: ${noLi}` });
  let base = cwdDi(sender);
  if (detto(action.da)) {
    const x = await cartellaDetta(action.da, sender);
    if (x.no) return x.no;
    base = x.r.p;
  }
  const file = []; const saltati = []; const visti = new Set(); let fuori = cd === 'fuori';
  const metti = async (p) => {
    const nome = path.basename(p);
    const c = confine(p, perimetro);
    if (c && c !== 'fuori') { saltati.push({ nome, perche: c }); return; }
    let st = null;
    try { st = await fsp.lstat(p); } catch (_) {
      const alt = await DR.risolviTollerante(p).catch(() => null);
      if (alt && alt.path && !DR.percorsoDiRete(alt.path)) { p = alt.path; st = await fsp.lstat(p).catch(() => null); }
    }
    if (!st) { saltati.push({ nome, perche: 'non c\'è' }); return; }
    if (visti.has(p)) return;
    visti.add(p);
    if (c) fuori = true;
    file.push({ percorso: p, nome: path.basename(p), tipo: st.isDirectory() ? 'cartella' : 'file' });
  };
  for (const x of chiesti) {
    const p = DR.normalizePath(x, base);
    if (!MAGICO.test(path.basename(p))) { await metti(p); continue; }
    const re = daGlob(path.basename(p));
    const c = confine(path.dirname(p), perimetro);
    const dentro = c && c !== 'fuori' ? [] : await fsp.readdir(path.dirname(p), { withFileTypes: true }).catch(() => []);
    const presi = dentro.filter((v) => !v.name.startsWith('.') && !v.isDirectory() && re.test(v.name));
    if (!presi.length) saltati.push({ nome: path.basename(p), perche: 'non trova nessun file' });
    for (const v of presi) await metti(path.join(path.dirname(p), v.name));
  }
  action._saltati = saltati;
  if (!file.length) return fermo({ error: 'nessuno di questi file si può spostare', saltati });
  if (action.copia === undefined || action.copia === null) {
    const T = require('../cartelle/trasferisci');
    action.copia = !(await T.stessoDisco(file[0].percorso, d.p).catch(() => true));
  } else action.copia = vero(action.copia);
  action._oltre = Math.max(0, file.length - LOTTO_SPOSTA);
  action._file = file.slice(0, LOTTO_SPOSTA);
  action._verso = { p: d.p, n: path.basename(d.p) || d.p, ...(fuori ? { fuori: true } : {}), ...(d.altre.length ? { altre: d.altre } : {}), ...(d.simile ? { simile: true } : {}) };
  return null;
}
async function azioneSpostaFile(action, { sender, confirmed, avanzamento }) {
  const visti = confirmed ? bersagliMostrati(sender, action) : { file: action._file, verso: action._verso };
  const file = ((visti && visti.file) || []).map((f) => f && f.percorso).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, LOTTO_SPOSTA);
  const verso = visti && visti.verso;
  if (!file.length || !verso || !verso.p) return fermo({ error: 'i file non sono più quelli di prima: riprova' });
  const r = await require('../cartelle/operazioni').metti(file, verso.p, {
    modo: vero(action.copia) ? 'copia' : 'sposta',
    avanza: avanzamento ? (c) => { if (!c.finito) { try { avanzamento(Math.min(c.fatti + 1, c.totali), c.totali, ''); } catch (_) {} } } : () => {},
  });
  const falliti = [...(r.falliti || []), ...(action._saltati || [])];
  if (r.niente) return { executed: true, kept: false, output: { portati: 0, gia: true, verso: verso.p, nomi: [], falliti } };
  if (!r.ok) return fermo({ error: r.frase, falliti });
  return {
    executed: true, kept: false,
    output: {
      portati: r.arrivati.length, copia: !!r.copie, verso: verso.p, nomi: r.arrivati.slice(0, 40).map((p) => path.basename(p)), falliti,
      omonimi: (r.omonimi || []).slice(0, 40).map((o) => ({ nome: path.basename(o.nuovo), identico: !!o.identico })),
      ...(verso.altre ? { altre: verso.altre } : {}), ...(r.fermato ? { fermato: true } : {}),
    },
  };
}

// ── Cosa ne sa il modello ── I nomi vengono dal disco: tornano recintati.

function perModello(type, action, res) {
  const E = globalThis.SN_ESTERNO;
  const o = res.output || {};
  const busta = (righe) => E.imbusta({ tipo: 'TESTO_SALVATO', testo: righe.map((r) => `- ${E.neutralizza(r, { unaRiga: true })}`).join('\n') });
  const sta = (x) => `${x.n}, in ${x.dove} (${x.p})`;
  const fuori = (l, testa) => (l && l.length ? `\n${testa}:\n${busta(l.map((x) => `${x.nome}: ${x.perche}`))}` : '');
  const altre = o.altre && o.altre.length ? `\nAltre cartelle col nome simile: nomina quella scelta e offri queste in una riga:\n${busta(o.altre.map(sta))}` : '';
  if (o.quali) {
    return `Non fatto: più cartelle rispondono a quel nome. Se dalla conversazione è chiaro quale, rifallo col suo percorso intero; se no chiedilo all'utente, nominandole:\n${busta(o.quali.map(sta))}`;
  }
  if (res.needsConfirm) {
    const f = action._file || []; const v = action._verso || {};
    const cosa = type === 'CREA_CARTELLA' ? `creare una cartella:\n${busta([action.nome || '', `in ${v.p || ''}`])}`
      : `${action.copia ? 'copiare' : 'spostare'} ${f.length} elementi${action._oltre > 0 ? ` (ne restano altri ${action._oltre}, con un'altra richiesta)` : ''}:\n${busta([...f.slice(0, 40).map((x) => x.nome), `in ${v.p || ''}`])}`;
    return `In attesa della conferma dell'utente, che vede l'elenco: ${cosa}${fuori(action._saltati, 'Restano dove sono')}\nNON richiamare questa azione. Rispondi in una riga, senza dire di averlo già fatto.`;
  }
  if (!res.executed) return `Non fatto: ${E.perCanaleSistema(o.error || 'non è riuscito')}.${fuori(o.falliti || o.saltati, 'Perché')}\nDillo all'utente in una riga; non ripetere l'azione uguale e non usare il terminale.`;
  if (type === 'APRI_CARTELLA') return `Aperta nell'app File, davanti all'utente:\n${busta([o.aperta])}${o.simile ? '\nIl nome non è quello detto: di\' quale hai aperto.' : ''}${altre}`;
  if (type === 'CREA_CARTELLA') return `${o.gia ? 'C\'era già, e non è stata toccata' : 'Creata (si toglie con «Annulla»)'}:\n${busta([o.creata])}`;
  if (o.gia) return `Erano già tutti in quella cartella:\n${busta([o.verso])}`;
  const om = o.omonimi && o.omonimi.length ? `\nIl nome c'era già, e questi hanno preso un numero (niente è stato sovrascritto):\n${busta(o.omonimi.map((x) => `${x.nome}${x.identico ? ', identico a quello che c\'era' : ''}`))}` : '';
  return `${o.copia ? 'Copiati, gli originali restano dov\'erano' : 'Spostati'}: ${o.portati}. Sotto c'è «Annulla». In:\n${busta([o.verso])}\nFile:\n${busta(o.nomi)}${om}${fuori(o.falliti, 'Non riusciti')}${altre}`;
}

// L'assistente sopra una pagina vive nel DOM del sito, che può scrivergli le parole e premergli i bottoni: da lì le
// cartelle del computer non si aprono e non si toccano.
const dallaChat = (fn) => (action, opz) => (opz.assistente
  ? fermo({ error: 'dall\'assistente di una pagina le cartelle del computer non si toccano: chiedilo nella chat di Filo' }) : fn(action, opz));

module.exports = {
  APRI_CARTELLA: dallaChat(azioneApriCartella),
  CREA_CARTELLA: dallaChat(azioneCreaCartella),
  SPOSTA_FILE: dallaChat(azioneSpostaFile),
  prepara: { CREA_CARTELLA: dallaChat(preparaCreaCartella), SPOSTA_FILE: dallaChat(preparaSpostaFile) },
};
Object.defineProperty(module.exports, 'perModello', { value: perModello, enumerable: false });
