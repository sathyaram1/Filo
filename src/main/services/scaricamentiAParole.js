// Gli scaricamenti comandati a parole (#2097): pausa, riprendi, annulla, copia del collegamento e a che punto sono, con le
// stesse funzioni del pannello e della pagina Scaricamenti. Il nome del file l'ha scelto il sito: al modello non torna
// mai, torna quanti ce n'erano. Quali azioni valgono per una riga lo dice SN_AZIONI_SCARICAMENTO.

const Azioni = require('../../shared/azioniScaricamento');

const COMANDI = Object.freeze({
  download_pause: { id: 'pausa', niente: 'nessuno scaricamento in corso si può mettere in pausa' },
  // «Riprendi» detto a parole: prima uno in pausa, poi uno che aspetta, poi uno fermo.
  download_resume: { id: ['riprendi', 'riprovaAdesso', 'riprova'], niente: 'nessuno scaricamento è in pausa, in attesa o interrotto' },
  download_cancel: { id: 'annulla', niente: 'nessuno scaricamento è in corso' },
  download_link: { id: 'copiaLink', niente: 'nessuno scaricamento ha un collegamento da copiare' },
  download_status: { niente: 'nessuno scaricamento nell\'elenco' },
});

// Ogni riga va al modello a ogni turno che segue: quelle di prima stanno nella pagina Download.
const RIGHE_STATO = 20;

const valePer = (r, id) => !id || Azioni.tasto(r).some((v) => v.id === id);

// Fra le righe, dalla più recente, quelle su cui il comando vale; per il collegamento vince uno scaricamento in corso.
function scelti(righe, cmd, cerca = '') {
  const c = COMANDI[cmd];
  if (!c) return [];
  const parole = String(cerca || '').trim().toLowerCase();
  const sue = righe.filter((r) => !parole || String(r.filename || '').toLowerCase().includes(parole));
  const buone = [].concat(c.id).map((id) => sue.filter((r) => valePer(r, id))).find((l) => l.length) || [];
  const attivi = buone.filter(Azioni.nonFinito);
  return attivi.length ? attivi : buone;
}

// «Aspetta la rete · 11 di 18 GB · 61%»: le parole della riga, senza il nome.
function stato(r) {
  const A = globalThis.SN_SCARICAMENTI_AVANZAMENTO;
  const detto = A.frase(r);
  const p = A.percentuale(r);
  const vivo = Azioni.nonFinito(r) && r.state !== 'pending';
  const quanto = vivo && r.state !== 'waiting' && r.receivedBytes ? `${A.peso(r.receivedBytes)} di ${r.totalBytes > 0 ? A.peso(r.totalBytes) : '–'}` : '';
  const sparito = r.missing ? 'il file non è più al suo posto' : '';
  return [detto || A.statoAParole(r), quanto, vivo && p != null ? `${p}%` : '', A.velocitaEResto(r), sparito].filter(Boolean).join(' · ');
}

// Quelli che devono ancora arrivare e quelli fermi; se non ce ne sono, com'è finito l'ultimo.
function aChePunto(righe, cerca) {
  const parole = String(cerca || '').trim().toLowerCase();
  const sue = righe.filter((r) => !parole || String(r.filename || '').toLowerCase().includes(parole));
  const aperti = sue.filter((r) => Azioni.nonFinito(r) || r.state === 'interrupted');
  const quali = parole ? sue : aperti.length ? aperti : sue.slice(0, 1);
  const testo = quali.slice(0, RIGHE_STATO).map((r, i) => `${i + 1}. ${stato(r)}`);
  if (quali.length > RIGHE_STATO) testo.push(`Altri ${quali.length - RIGHE_STATO} stanno nella pagina Download.`);
  return testo.join('\n');
}

async function esegui(win, cmd, cerca) {
  const DL = require('./downloads');
  const scope = DL.scopeOfWindow(win);
  const righe = DL.list(scope);
  const trovati = scelti(righe, cmd, cerca);
  const r = trovati[0];
  if (!r) {
    const perche = String(cerca || '').trim() ? `${COMANDI[cmd].niente} con quel nome` : COMANDI[cmd].niente;
    return { ok: false, error: perche };
  }
  if (cmd === 'download_status') return { ok: true, scaricamenti: aChePunto(righe, cerca) };
  if (cmd === 'download_link') {
    if (!(await require('./copiaUnica').scrivi({ testo: r.url }))) return { ok: false, error: 'gli appunti del computer non hanno preso il collegamento' };
  } else if (cmd === 'download_pause') DL.pause(r.id, scope);
  else if (cmd === 'download_resume') {
    const esito = r.state === 'paused' ? DL.resume(r.id, scope) : DL.riprova(r.id, scope);
    if (!esito.ok) return { ok: false, error: esito.error };
  } else DL.cancel(r.id, scope);
  return { ok: true, fra: trovati.length };
}

module.exports = { COMANDI, scelti, esegui, aChePunto };
