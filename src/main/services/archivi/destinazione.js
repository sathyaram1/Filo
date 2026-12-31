// Dove finisce ogni voce di un archivio. I nomi li scrive chi ha fatto l'archivio: qui diventano percorsi che non escono
// dalla cartella scelta e che ogni sistema accetta. Puro. Prove: tests/unit/archivi.test.mjs.
'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');

const Nomi = () => globalThis.SN_NOMI_FILE || (require('../../../shared/nomiFile'), globalThis.SN_NOMI_FILE);
// I byte che i file system comuni reggono per un nome, con lo spazio per « (123)» e l'estensione.
const NOME_MAX_BYTE = 220;

function accorcia(nome) {
  if (Buffer.byteLength(nome) <= NOME_MAX_BYTE) return nome;
  const ext = path.posix.extname(nome).slice(0, 20);
  const lettere = [...nome.slice(0, nome.length - path.posix.extname(nome).length)];
  let n = Buffer.byteLength(ext) + 3;
  let i = 0;
  while (i < lettere.length && n + Buffer.byteLength(lettere[i]) <= NOME_MAX_BYTE) n += Buffer.byteLength(lettere[i++]);
  return `${lettere.slice(0, i).join('')}…${ext}`;
}

/** Un pezzo di percorso come nome di file valido su ogni sistema. '' se non resta niente. */
function pezzoSicuro(pezzo) {
  const N = globalThis.SN_ESEGUIBILI || (require('../../../shared/eseguibili'), globalThis.SN_ESEGUIBILI);
  // I segni invisibili cambiano l'ordine in cui il nome si legge: «fattura‮fdp.exe» sembrerebbe un PDF.
  const s = N.nomeVisibile(pezzo).normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/[<>:"|?*\\/]/g, '_')
    .replace(/[. ]+$/, '').replace(/^ +/, '');
  return s ? accorcia(Nomi().nonRiservato(s)).replace(/[. ]+$/, '') : '';
}

/** I pezzi del percorso di una voce, dentro la cartella di arrivo. */
function pezziDi(nome) {
  return String(nome || '').split(/[\\/]+/).map(pezzoSicuro).filter(Boolean);
}

/**
 * Il nome con cui una voce arriva sul disco (senza l'eventuale numero): è su questo che si decide se è un programma. Quello
 * scritto nell'archivio può avere segni che poi spariscono, e «fattura.e<DEL>xe» diventerebbe un .exe senza domanda.
 */
const nomeSulDisco = (nome) => pezziDi(nome).pop() || 'file';
/** `nome`: com'è sul disco. Anche se è solo estensione: Windows esegue «.bat». */
const eProgramma = (nome) => (globalThis.SN_ESEGUIBILI || (require('../../../shared/eseguibili'), globalThis.SN_ESEGUIBILI)).eEseguibile(`x${nome}`);

/** La cartella che contiene tutto, se è una sola: il suo nome come sta nell'archivio, o ''. */
function radiceUnica(voci) {
  let radice = '';
  for (const v of voci) {
    const i = v.nome.indexOf('/');
    const prima = i < 0 ? v.nome : v.nome.slice(0, i);
    if (i < 0 && !v.cartella) return '';
    if (radice && prima !== radice) return '';
    radice = prima;
  }
  return voci.some((v) => !v.cartella) ? radice : '';
}

/**
 * Il posto di ogni voce: { file: Map(nome → percorso relativo), cartelle: [relativo], cambiati: [nome] }. Due voci non
 * finiscono mai nello stesso file, nemmeno dove maiuscole e minuscole sono uguali. `togli`: cartella da saltare in testa.
 * `cambiati`: file e cartelle che escono con un nome diverso, adattato, accorciato o col numero.
 */
function piano(voci, { togli = '' } = {}) {
  const senza = (nome) => (togli && `${nome}/`.slice(0, togli.length + 1) === `${togli}/` ? nome.slice(togli.length + 1) : nome);
  const chiave = (pezzi) => pezzi.join('/').toLowerCase();
  const cartelle = new Map([['', '']]);
  const presi = new Set();
  const file = new Map();
  const cambiati = new Set();
  const segnaCambiati = (nome) => {
    let da = '';
    for (const p of nome.split(/[\\/]+/)) {
      da = da ? `${da}/${p}` : p;
      // Un Mac scrive gli accenti in due pezzi: il nome che si legge è lo stesso.
      if (p && p !== '.' && p !== '..' && pezzoSicuro(p) !== p.normalize('NFC')) cambiati.add(da);
    }
  };
  // Una cartella e un file con lo stesso nome non convivono: le cartelle si segnano per prime.
  const apri = (pezzi) => {
    for (let i = 1; i <= pezzi.length; i++) { const k = chiave(pezzi.slice(0, i)); if (!cartelle.has(k)) cartelle.set(k, pezzi.slice(0, i).join('/')); }
  };
  const tutte = voci.map((v) => ({ v, pezzi: pezziDi(senza(v.nome)) }));
  for (const { v, pezzi } of tutte) apri(v.cartella ? pezzi : pezzi.slice(0, -1));
  for (const { v, pezzi } of tutte) {
    segnaCambiati(senza(v.nome));
    if (v.cartella) continue;
    const giusti = pezzi.length ? pezzi : ['file'];
    const dove = giusti.slice(0, -1);
    const nome = giusti[giusti.length - 1];
    const occupato = (n) => { const k = chiave([...dove, n]); return presi.has(k) || cartelle.has(k); };
    const scelto = Nomi().nomeLibero(nome, occupato) || `${randomUUID()} ${nome}`;
    presi.add(chiave([...dove, scelto]));
    if (scelto !== nome) cambiati.add(senza(v.nome));
    const sopra = cartelle.get(chiave(dove)) || '';
    file.set(v.nome, sopra ? `${sopra}/${scelto}` : scelto);
  }
  return { file, cartelle: [...cartelle.values()].filter(Boolean), cambiati: [...cambiati] };
}

/** Il nome della cartella di arrivo: quello dell'archivio senza le sue estensioni («dati.tar.gz» e «dati.part1.rar» → «dati»). */
function nomeCartella(nomeArchivio) {
  const s = String(nomeArchivio || '').replace(/\.part\d+\.rar$/i, '').replace(/\.(7z|zip|rar)\.\d{3}$/i, '')
    .replace(/\.tar\.[a-z0-9]{1,4}$/i, '').replace(/\.[a-z0-9]{1,8}$/i, '');
  return pezzoSicuro(s) || 'Archivio';
}

module.exports = { pezzoSicuro, pezziDi, nomeSulDisco, eProgramma, radiceUnica, piano, nomeCartella };
