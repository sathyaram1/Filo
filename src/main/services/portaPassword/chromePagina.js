// L'unica eccezione al divieto di toccare i gestori di password (#4261): dopo il sì, sulla pagina delle impostazioni del
// gestore di Chrome, Filo preme i soli comandi dell'esportazione. Tutti i gesti possibili sono i cinque di `mani`.
// Ogni controllo non riconosciuto con certezza ferma i gesti: il resto lo fa l'utente, con la riga guidata.
'use strict';

const ID_ESPORTA = 'exportPasswordsButton';
const NOMI_ESPORTA = new Set(['scarica file', 'download file', 'descargar archivo', 'télécharger le fichier', 'datei herunterladen', 'baixar arquivo', 'transferir ficheiro']);
// I comandi vicini, che ci sono anche senza password salvate.
const ID_IMPORTA = 'selectFileButtonLinkRow';
const NOMI_IMPORTA = new Set(['seleziona file', 'select file']);
const ID_ELIMINA = 'deleteAllButton';
const NOMI_ELIMINA = new Set(['elimina dati', 'delete data']);
// Come Chrome mostra la finestra vuota che Filo gli chiede di aprire.
const VUOTA = /^(about:blank)?$/i;
// La finestra «Salva con nome» di Windows: gli stessi numeri in ogni lingua.
const ID_NOME_FILE = '1001';
const ID_SALVA = '1';
const CONFERMA = /CredentialUIBroker|Windows Security|Sicurezza di Windows|Protezione di Windows/i;
const DI_CHI = { chrome: /chrome/i, brave: /brave/i, vivaldi: /vivaldi/i, chromium: /chrom/i };

const TEMPI = { passo: 250, finestra: 15000, pagina: 12000, scritto: 3000, assente: 2500, rifiuto: 6000, conferma: 3 * 60 * 1000, salvato: 15000 };
const attesa = (ms) => new Promise((r) => { setTimeout(r, ms); });
const piatto = (s) => String(s || '').replace(/&/g, '').trim().toLowerCase();

const MARCHE = new WeakMap();
function dentro(nodi, ruolo) {
  let per = MARCHE.get(nodi);
  if (!per) { per = new Map(nodi.map((n) => [n.id, n])); MARCHE.set(nodi, per); }
  return (n) => {
    for (let p = per.get(n.genitore), i = 0; p && i < 200; p = per.get(p.genitore), i++) if (p.ruolo === ruolo) return true;
    return false;
  };
}

/** La barra dell'indirizzo: l'unico campo fuori dal documento. */
function barraIndirizzo(nodi) {
  const nelDocumento = dentro(nodi, 'documento');
  return nodi.find((n) => n.ruolo === 'campo' && !nelDocumento(n)) || null;
}

const senzaSchema = (s) => String(s || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/\/$/, '');
/** Vero solo se la finestra mostra adesso la pagina delle password. */
function sullaPagina(nodi, browser) {
  const b = barraIndirizzo(nodi);
  return !!b && senzaSchema(b.valore) === senzaSchema(browser.pagina);
}

/** Il comando dell'esportazione: un pulsante solo, dentro il documento, con quell'id o quel nome esatto. Se non c'è:
 *  'senzaTasto' se la pagina ha solo i comandi vicini, 'cambiato' se ne ha uno sconosciuto (può essere lui, rinominato). */
function comandoEsporta(nodi) {
  const nelDocumento = dentro(nodi, 'documento');
  const tasti = nodi.filter((n) => n.ruolo === 'pulsante' && nelDocumento(n));
  const e = (n, id, nomi) => n.idAutomazione === id || nomi.has(piatto(n.nome));
  const perId = tasti.filter((n) => n.idAutomazione === ID_ESPORTA);
  const l = perId.length ? perId : tasti.filter((n) => NOMI_ESPORTA.has(piatto(n.nome)));
  if (l.length === 1) return l[0];
  if (l.length || !tasti.some((n) => e(n, ID_IMPORTA, NOMI_IMPORTA))) return null;
  return tasti.every((n) => e(n, ID_IMPORTA, NOMI_IMPORTA) || e(n, ID_ELIMINA, NOMI_ELIMINA)) ? 'senzaTasto' : 'cambiato';
}

function salvaCon(nodi) {
  const campo = nodi.find((n) => n.ruolo === 'campo' && n.idAutomazione === ID_NOME_FILE);
  const tasto = nodi.find((n) => n.ruolo === 'pulsante' && n.idAutomazione === ID_SALVA);
  return campo && tasto ? { campo, tasto } : null;
}

/**
 * Apre la pagina, preme l'esportazione e risponde alla finestra del salvataggio con `salvaIn`.
 * `arrivato()`: il file c'è. → { esito: 'fatto' | 'guidata' | 'senzaTasto' | 'vietato' | 'rifiutata' | 'chiuso' | 'tempo' | 'fermato', premuto }
 */
async function esporta({ driver, browser, lancia, salvaIn, arrivato, segnale, passo = () => {}, tempi: t0 = {} }) {
  const tempi = { ...TEMPI, ...t0 };
  const sua = DI_CHI[browser.id];
  let premuto = false;
  const fine = (esito, altro = {}) => ({ esito: segnale.aborted ? 'fermato' : esito, premuto, ...altro });
  if (!sua || !browser.stessa) return fine('guidata');

  const finestre = async () => { const r = await driver.windows(); return r.ok ? r.finestre : null; };
  const albero = async (f) => { const r = await driver.tree(f.id, { maxNodi: 3000 }); return r.ok ? r.nodi : []; };
  const act = async (f, nodo, gesto) => !segnale.aborted && (await driver.act({ finestra: f.id, elemento: nodo ? nodo.id : undefined }, gesto)).ok;
  const mani = {
    indirizzo: (f, nodo) => act(f, nodo, { tipo: 'scrivi', testo: browser.pagina }),
    invio: (f, nodo) => act(f, nodo, { tipo: 'tasto', tasto: 'enter' }),
    esporta: (f, nodo) => act(f, nodo, { tipo: 'clic' }),
    nomeFile: (f, nodo) => act(f, nodo, { tipo: 'scrivi', testo: salvaIn }),
    salva: (f, nodo) => act(f, nodo, { tipo: 'clic' }),
  };
  // Aspetta un valore pieno da `fn`, fino a `ms`.
  async function finche(ms, fn) {
    for (const fino = Date.now() + ms; !segnale.aborted;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() >= fino) return null;
      await attesa(tempi.passo);
    }
    return null;
  }

  const prima = await finestre();
  if (!prima) return fine('guidata', { daLanciare: true });
  const note = new Set(prima.map((f) => f.id));
  passo('apro');
  if (segnale.aborted) return fine('fermato');
  if (!await lancia()) return fine('guidata', { daLanciare: true });
  // Alla partenza Chrome può riaprire anche le finestre di prima: si scrive solo in quella vuota, che ha aperto Filo.
  const vuota = await finche(tempi.finestra, async () => {
    for (const x of (await finestre()) || []) {
      if (note.has(x.id) || !sua.test(`${x.applicazione} ${x.titolo}`)) continue;
      const barra = barraIndirizzo(await albero(x));
      if (barra && VUOTA.test(String(barra.valore || '').trim())) return { f: x, barra };
    }
    return null;
  });
  if (!vuota) return fine('guidata');
  const { f, barra } = vuota;
  if (!await mani.indirizzo(f, barra)) return fine('guidata');
  // L'albero letto prima è scaduto: l'Invio vuole la barra di adesso, con dentro l'indirizzo e nient'altro.
  const scritta = await finche(tempi.scritto, async () => {
    const b = barraIndirizzo(await albero(f));
    return b && senzaSchema(b.valore) === senzaSchema(browser.pagina) ? b : null;
  });
  if (!scritta || !await mani.invio(f, scritta)) return fine('guidata');

  let mancaDa = 0;
  const comando = await finche(tempi.pagina, async () => {
    const nodi = await albero(f);
    if (!sullaPagina(nodi, browser)) return null;
    const c = comandoEsporta(nodi);
    if (typeof c !== 'string') { mancaDa = 0; return c; }
    // L'elenco delle password arriva un attimo dopo la pagina.
    mancaDa = mancaDa || Date.now();
    return Date.now() - mancaDa >= tempi.assente ? c : null;
  });
  if (comando === 'senzaTasto') return fine('senzaTasto');
  if (comando === 'cambiato') return fine('guidata', { sullaPagina: true, senzaTasto: true });
  if (!comando) return fine('guidata');
  if (comando.stato && comando.stato.abilitato === false) return fine('vietato');
  const aperte = new Set(((await finestre()) || []).map((x) => x.id));
  passo('conferma');
  if (!await mani.esporta(f, comando)) return fine('guidata', { sullaPagina: true });
  premuto = true;

  let vista = 0; let sparita = 0; let senzaFinestra = 0; let salvato = 0; let provati = 0;
  const esito = await finche(tempi.conferma, async () => {
    if (arrivato()) return 'fatto';
    const ora = await finestre();
    if (!ora) return null;
    // La finestra della conferma è del sistema: si sa solo che c'è, non la si legge e non la si tocca.
    if (ora.some((x) => CONFERMA.test(`${x.applicazione} ${x.titolo}`))) { vista = Date.now(); sparita = 0; return null; }
    senzaFinestra = ora.some((x) => x.id === f.id) ? 0 : senzaFinestra + 1;
    if (senzaFinestra >= 3) return 'chiuso';
    if (salvato) return Date.now() - salvato > tempi.salvato ? 'guidata' : null;
    for (const x of ora.filter((y) => y.id === f.id || (!aperte.has(y.id) && y.pid === f.pid))) {
      const s = salvaCon(await albero(x));
      if (!s) continue;
      if (++provati > 3 || !await mani.nomeFile(x, s.campo)) return 'guidata';
      const poi = await finche(tempi.scritto, async () => {
        const p = salvaCon(await albero(x));
        return p && p.campo.valore === salvaIn ? p : null;
      });
      if (!poi) return 'guidata';
      if (!await mani.salva(x, poi.tasto)) return 'guidata';
      salvato = Date.now();
      return null;
    }
    if (vista) sparita = sparita || Date.now();
    return sparita && Date.now() - sparita > tempi.rifiuto ? 'rifiutata' : null;
  });
  return fine(esito || 'tempo');
}

module.exports = { esporta, comandoEsporta, sullaPagina, TEMPI };
