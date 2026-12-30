// L'esito di computer(usa) (#781) come lo legge il modello: i nomi dell'altra applicazione passano dal canale di sistema e
// l'albero entra imbustato come contenuto esterno. Nessun ripiego a coordinate da suggerire: in questa versione non c'è.
'use strict';

const E = () => globalThis.SN_ESTERNO;
const nome = (s) => E().perCanaleSistema(String(s || '').slice(0, 200));

function finestre(l) {
  return E().imbusta({
    tipo: 'FINESTRE_APERTE',
    testo: (Array.isArray(l) ? l : []).map((v) => `- ${E().neutralizza(`${v.applicazione || ''} — ${v.titolo || ''}`, { unaRiga: true })}`).join('\n') || '(nessuna)',
    conIntestazione: true,
  });
}

function controllo(o) {
  const r = o.ruolo ? `${nome(o.ruolo)} ` : '';
  return o.nome ? `${r}«${nome(o.nome)}»` : (r.trim() || 'il controllo');
}
const inFinestra = (o) => (o.finestra ? ` nella finestra «${nome(o.finestra)}»` : '');

function esito(o) {
  if (o.spenta) {
    return 'Gesto NON fatto: «Filo può usare le altre applicazioni» è spenta. Proponi all\'utente di accenderla con '
      + 'impostazioni(imposta) chiave altre_applicazioni e valore true (scarica il componente e gli chiede la conferma), e non riprovare finché non è accesa.';
  }
  if (o.manca) {
    return `Gesto NON fatto: il componente per usare le altre applicazioni non è pronto (${nome(o.motivoDriver || o.manca)}). `
      + 'Dillo all\'utente in una riga: lo stato e come sistemarlo stanno in Preferenze, alla voce «Filo può usare le altre applicazioni».';
  }
  if (o.confine === 'mai') {
    return `Gesto NON fatto: l'utente ha scelto che Filo non tocchi mai «${nome(o.applicazione)}», nemmeno per guardarla. Non `
      + 'riproporlo e non cercare altre strade. Solo se è l\'utente a chiedere di permetterla: impostazioni(imposta) chiave '
      + 'applicazioni_permesse, valore "<applicazione>: usa" o "<applicazione>: guarda" (gli chiede la parola scritta).';
  }
  if (o.confine === 'guarda') {
    return `Gesto NON fatto: l'utente ha scelto che Filo possa solo guardare «${nome(o.applicazione)}». Leggerla con gesto leggi si `
      + 'può; per cliccare o scrivere digli che serve il suo permesso, e se lo chiede lui: impostazioni(imposta) chiave '
      + 'applicazioni_permesse, valore "<applicazione>: usa".';
  }
  if (o.filo) return 'Gesto NON fatto: quella è una finestra di Filo. Le cose di Filo si fanno con le sue azioni, mai con computer(usa).';
  if (o.nessuna) return `Gesto NON fatto: nessuna finestra aperta si chiama «${nome(o.richiesta)}». Queste sono aperte:\n${finestre(o.elenco)}\nRichiama con il titolo giusto, o chiedi all'utente di aprirla.`;
  if (o.ambigue) return `Gesto NON fatto: più finestre corrispondono a «${nome(o.richiesta)}»:\n${finestre(o.elenco)}\nRichiama con il titolo intero di quella giusta.`;
  if (o.error) return `Gesto NON fatto: ${nome(o.error)}.${Array.isArray(o.elenco) ? `\nFinestre aperte:\n${finestre(o.elenco)}` : ''} Correggi e riprova.`;
  if (o.pavimento) {
    return `Fermo: ${controllo(o)}${inFinestra(o)} riguarda ${o.cosa}. Filo non lo fa mai, nemmeno con una conferma. `
      + 'Di\' all\'utente in una riga che quel passo lo deve fare lui di persona, e dove; poi fermati.';
  }
  if (o.cambiato) {
    const come = o.cambiato === 'salito' ? 'adesso quel gesto sarebbe più rischioso di quello che l\'utente ha approvato'
      : 'al posto del controllo approvato adesso c\'è altro, o non c\'è più';
    return `Gesto NON fatto: fra la proposta e il gesto la finestra è cambiata (${come}). Dillo all'utente in una riga; `
      + 'prima di riproporlo rileggi la finestra con gesto leggi.';
  }
  if (o.nonTrovato) {
    return `Gesto NON fatto: ${controllo(o)} non c'è${inFinestra(o)}. Rileggi la finestra con gesto leggi e usa ruolo e nome `
      + 'esatti; se il controllo non compare, dillo all\'utente: le coordinate non si usano.';
  }
  if (o.ambigui) return `Gesto NON fatto: ci sono ${Number(o.ambigui)} controlli ${controllo(o)}${inFinestra(o)}. Aggiungi numero (da 1, nell'ordine di leggi).`;
  if (o.fallito) return `Gesto NON riuscito su ${controllo(o)}: ${nome(o.motivoDriver || o.fallito)}. Dillo all'utente in una riga.`;
  if (Array.isArray(o.elenco)) return `Finestre aperte (usa il titolo come finestra):\n${finestre(o.elenco)}`;
  if (o.letta) {
    const tagliato = o.troncato ? `\n[Mostrati ${Number(o.mostrati) || 0} controlli su ${Number(o.totali) || '—'}: per gli altri richiama leggi con cerca.]` : '';
    return `[Finestra «${nome(o.finestra)}» di «${nome(o.applicazione)}»]\n`
      + `${E().imbusta({ tipo: 'CONTROLLI_FINESTRA', testo: String(o.albero || '(nessun controllo leggibile)'), conIntestazione: true })}${tagliato}`;
  }
  if (o.fatto) return `Fatto: ${o.gesto} su ${controllo(o)}${inFinestra(o)}. Per vedere com'è adesso, rileggi la finestra con gesto leggi.`;
  return 'Gesto NON fatto.';
}

module.exports = { esito };
