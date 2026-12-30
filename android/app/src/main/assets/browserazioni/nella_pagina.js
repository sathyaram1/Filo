// Ciò che il telefono aggiunge al motore del PC (motore.js, davanti a questo): cosa sta per partire, detto per intero, e un
// tocco che vale solo per ciò che era scritto nella conferma. Le due metà le mette insieme NellaPagina.kt, in una chiusura.
const R = globalThis.SN_AGIRE_PAGINA;
const motore = (cmd) => motoreNellaPagina({ pezzo: 12000, ...cmd }, regoleVisibilita, creaSegreti, cartaValida, ETICHETTE);
const elementoDi = (rif) => {
  const r = (globalThis.__filoMotore || { rif: [] }).rif[Number(rif)];
  const el = r && r.deref();
  return el && el.isConnected ? el : null;
};

// Sul PC queste scritte non hanno un genere loro: fuori da un modulo «Accetto» parte libero. Qui chiedono sempre.
const CANCELLA = /\b(elimina(re)?|cancella(re)?|rimuovi|svuota|disdici|disdire|disattiva|annulla (la |il |l'|tutt[ei] )?(prenotazion|ordin|abbonament|appuntament|iscrizion)[a-z]*|chiudi (l'|il )?account|delete|remove|erase|unsubscribe|deactivate|cancel (my |your |the )?(booking|order|subscription|reservation|appointment|membership)|loschen|entfernen|kundigen|stornieren|supprimer|effacer|eliminar|borrar)\b/;
const CONDIZIONI = /\b(accett[a-z]*|acconsent[a-z]*|autorizzo|presto il consenso|do il consenso|d'accordo|dichiaro|agree|accept|allow all|i consent|zustimmen|akzeptieren|einverstanden|accepter|j'accepte|acepto|aceptar)\b/;
const NON_ACCETTA = /\b(non accett[a-z]*|senza accettare|without accepting|rifiut[a-z]*|reject|decline)\b/;
const MANDA = /\b(invia(re)?|manda(re)?|rispondi|commenta|pubblica(re)?|send|reply|post|publish|comment|senden|envoyer|enviar)\b/;
const MESSAGGIO = /\b(messaggi[oa]?|message|email|mail|commento|comment)\b/;
// Un link che conferma o manda fa partire qualcosa col solo aprirsi.
const LINK_CHE_FA = /^(conferma(re)?|confirm|invia|send|submit|attiva|activate)\b/;

const nomeVisto = (el) => String(el.innerText || el.value || '').replace(/\s+/g, ' ').trim();

function siVede(el) {
  const V = regoleVisibilita();
  for (let x = el; x && x.nodeType === 1; x = x.parentElement || (x.parentNode && x.parentNode.host)) if (V.spento(V.stile(x))) return false;
  const r = el.getBoundingClientRect();
  return V.stile(el).visibility === 'visible' && r.width > 0 && r.height > 0;
}

function genereDi(tr, nome, valori) {
  const g = R.classifica(tr);
  const scritta = R.norma(nome);
  const scrive = tr.campo && !/^(select|checkbox|radio)$/.test(tr.campo.tipo);
  if (g.genere === 'acquisto' || scrive || tr.tag === 'video' || tr.tag === 'audio') return g.genere;
  if (CANCELLA.test(scritta)) return 'cancella';
  if (tr.tag !== 'select' && CONDIZIONI.test(scritta) && !NON_ACCETTA.test(scritta)) return 'condizioni';
  if (g.genere === 'accesso') return 'accesso';
  if (MANDA.test(scritta) && (MESSAGGIO.test(scritta) || valori.some((v) => v.lungo))) return 'messaggio';
  if (g.costo > 0) return g.genere;
  if (tr.tag === 'a' && LINK_CHE_FA.test(scritta)) return 'invio';
  // Un'icona senza nome può fare qualunque cosa: il modello la vede vuota, e l'utente deve saperlo.
  if (!scritta && !tr.campo && !tr.href && !tr.espande) return 'ignoto';
  return 'naviga';
}
const LIBERI = ['naviga', 'carrello'];

// Cosa fa premere `rif`, o cambiarlo: tutto ciò che va scritto nella conferma, e la sua impronta.
function guarda(rif) {
  const r = motore({ op: 'tratti', rif });
  if (!r.ok) return r;
  const el = elementoDi(rif);
  const tr = r.tratti;
  // Chi guarda legge ciò che c'è scritto, non il nome dato a chi non vede: se sono diversi contano tutti e due.
  const visto = tr.campo ? '' : nomeVisto(el).slice(0, 300);
  const nome = !visto || R.norma(tr.testo).includes(R.norma(visto)) ? tr.testo : tr.testo && !R.norma(visto).includes(R.norma(tr.testo)) ? `${visto} (${tr.testo})` : visto;
  tr.testo = nome;
  if (R.PREZZO_TESTO.test(nome)) tr.prezzi.unshift(R.PREZZO_TESTO.exec(nome)[0]);
  const p = motore({ op: 'riassunto', rif });
  const valori = tr.campo ? [] : p.valori;
  const lunghi = document.querySelector('textarea, [contenteditable]') && valori.some((v) => v.valore.length > 40 || /\s\S+\s/.test(v.valore));
  const genere = genereDi(tr, nome, valori.map((v) => ({ ...v, lungo: lunghi })));
  const conto = R.scontrino(tr);
  const qui = location.hostname;
  let verso = '';
  try { verso = p.verso && tr.inviaModulo ? new URL(p.verso).hostname : ''; } catch (_) {}
  const chiede = !LIBERI.includes(genere);
  const d = chiede && !tr.campo ? tr.destinatari : null;
  // Uno solo la regola del PC non lo conta: qui si dice, se non si legge già fra i valori.
  const uno = d && d.quanti === 1 && !valori.some((v) => R.norma(v.valore).includes(R.norma(d.indirizzi[0]))) ? `Va a ${d.indirizzi[0]}` : '';
  const detto = {
    aChi: uno || globalThis.SN_DESTINATARI.parti(d).map((x) => (typeof x === 'string' ? x.trim() : x.elenco.join(', '))).join('\n'),
    tutti: d ? d.indirizzi : [],
    genere, chiede, nome, valori: chiede ? valori : [], verso: verso === qui ? '' : verso,
    importo: conto.importo == null ? '' : `${conto.importo.toFixed(2).replace('.', ',')}${conto.valuta ? ` ${conto.valuta === 'EUR' ? '€' : conto.valuta}` : ''}`,
    cosa: genere === 'acquisto' ? conto.articolo : '',
  };
  const link = tr.tag === 'a' && /^https?:/i.test(tr.href) ? tr.href : '';
  return {
    ok: true, ...detto, impronta: JSON.stringify([qui, detto]), riservato: r.credenziale, link,
    altrove: !!link && /^_(blank|new)$|^[^_]/i.test(String(el.getAttribute('target') || '')), scelta: !!tr.campo && /^(select|checkbox|radio)$/.test(tr.campo.tipo),
    vede: siVede(el), spento: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
  };
}

function esegui(cmd) {
  if (cmd.op === 'leggi') return motore(cmd);
  if (cmd.op === 'cerca') return { ok: true, trovato: R.norma(document.body ? document.body.innerText : '').includes(R.norma(cmd.testo)) };
  // Risponde con una promessa, che da fuori non si aspetta: chi l'ha chiesto rilegge un attimo dopo.
  if (cmd.op === 'scorri') { motore(cmd); return elementoDi(cmd.rif) || cmd.rif == null ? { ok: true } : { ok: false, errore: 'rif' }; }
  const g = guarda(cmd.rif);
  if (!g.ok || cmd.op === 'guarda') return g;
  if (!g.vede) return { ok: false, errore: 'nascosto' };
  if (g.spento) return { ok: false, errore: 'spento' };
  if (g.chiede && cmd.impronta !== g.impronta) return { ok: false, cambiata: true, ora: g };
  if (cmd.op === 'premi') {
    // Senza un gesto una finestra nuova non si apre: ci va chi ha chiesto.
    if (g.altrove) return { ok: true, vai: g.link };
    const r = motore({ op: 'clicca', rif: cmd.rif, costoMax: 3 });
    return typeof r.then === 'function' ? { ok: true } : r;
  }
  if (cmd.op === 'scrivi') return motore({ op: 'scrivi', rif: cmd.rif, testo: cmd.testo, costoMax: 3 });
  return { ok: false, errore: 'op' };
}
