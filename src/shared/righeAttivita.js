// Le parole del diario del lavoro per ogni azione di Filo: la riga in diretta della home e quella della chat riaperta
// (#1294) leggono da qui, nel main e nella pagina. Niente DOM. Sentinella: tests/unit/diarioAzioniCoperte.test.mjs.
(function (global) {
  'use strict';

  function isType(a, t) {
    return String((a && a.type) || '').toUpperCase() === t;
  }
  // Le azioni che si raccontano con una riga invece che con un bottone: già eseguite dal main o passi intermedi, e
  // cliccarle non farebbe niente (#376). Qui solo le parole: l'icona è una chiave (`conIcona`), il disegno sta in
  // SN_ACTION_ICONS (#1103). Ciò che è cliccabile (un link, una conferma, l'esito di un comando) resta un bottone sotto.
  // Il testo scritto dal modello prima di finire in una riga: senza caratteri
  // di controllo (un byte nullo nell'etichetta finiva tale e quale nel diario).
  function pulito(v) {
    return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  }
  // Un valore che non è parola di Filo (scelto dal modello, scritto da un sito, letto dal disco) entra nella riga come
  // pezzo suo, che la home e la chat riaperta chiudono nel riquadro (#2648). Il testo piatto resta quello di sempre:
  // `fra` è un valore che la riga dice fra «», `suo` uno che dice nudo. Sentinella: tests/unit/righeEsitoAPezzi.test.mjs.
  const suo = (v) => esito().suo(pulito(v));
  const fra = (v) => esito().fra(pulito(v));
  const corto = (v, max) => { const t = pulito(v); return t.length > max ? `${t.slice(0, max - 3)}…` : t; };
  const unisci = (pezzi, sep) => esito().unisci(pezzi, sep);
  function cifra(n) {
    if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
    return global.SN_NUMERI.cifra(n);
  }
  // Il conto di una cancellazione per periodo (#866.1), uguale nel popup, nel diario e nella pagina Sicurezza: pagine
  // visitate e schede chiuse a parte. Prima del sì «le 3 pagine visitate e la scheda chiusa»; `fatto` «3 pagine visitate e 1 scheda chiusa».
  function contoCancellazione(pagine, schede, { fatto = false } = {}) {
    const n = Number(pagine);
    const s = Number(schede) || 0;
    const parti = [];
    if (fatto) {
      if (n > 0) parti.push(n === 1 ? '1 pagina visitata' : `${n} pagine visitate`);
      if (s > 0) parti.push(s === 1 ? '1 scheda chiusa' : `${s} schede chiuse`);
      return parti.join(' e ');
    }
    if (!Number.isFinite(n)) return 'le pagine visitate e le schede chiuse';
    if (n > 0) parti.push(n === 1 ? 'la pagina visitata' : `le ${n} pagine visitate`);
    if (s > 0) parti.push(s === 1 ? 'la scheda chiusa' : `le ${s} schede chiuse`);
    return parti.length ? parti.join(' e ') : 'le pagine visitate';
  }
  // L'app mossa è lei stessa nel «+», perché la griglia era piena.
  const mossaNelPiu = (o) => Array.isArray(o.finiteNelPiu) && o.finiteNelPiu.some((x) => x && x.nome && x.mossa === true);
  function aPezzi(pezzi, resto) {
    const parti = [];
    for (const p of pezzi) {
      if (p === '' || p == null) continue;
      if (typeof p === 'string' && typeof parti[parti.length - 1] === 'string') parti[parti.length - 1] += p;
      else parti.push(p);
    }
    const r = { text: piatto(parti), ...resto };
    return parti.some((p) => typeof p !== 'string') ? { ...r, parti } : r;
  }
  // Le regole dei pezzi stanno in SN_ESITO; chi carica solo questo modulo (il main, una prova) lo trova lo stesso.
  function esito() {
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    return global.SN_ESITO;
  }
  const piatto = (parti) => esito().piatto(parti);
  const restanoAperte = (o) => global.SN_ESITO.restanoAperte(o);
  // Titolo e testo di una segnalazione li sceglie src/shared/allegatiSegnalazione.js, come l'invio e il riquadro.
  function segnalazione() {
    if (!global.SN_ALLEGATI_SEGNALAZIONE && typeof require === 'function') { try { require('./allegatiSegnalazione.js'); } catch (_) {} }
    return global.SN_ALLEGATI_SEGNALAZIONE || null;
  }
  // «lunedì 28 set»: il giorno di una conversazione senza titolo.
  function quandoBreve(ts) {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'short' });
  }
  // Le frasi dei cambi coi valori non di Filo nel riquadro (`parti`, del registro dei cambi); pezzi che non dicono la
  // loro frase non valgono, e resta la frase (#2648.1).
  function pezziCambi(a) {
    const l = Array.isArray(a && a._cambi) ? a._cambi : [];
    const una = (c) => {
      const f = pulito(c && c.frase);
      const p = f && esito().partiDellaRiga(c.parti, f);
      return p ? p.filter((x) => x !== '') : [f];
    };
    return unisci(l.map(una).filter((p) => p[0] !== ''), '; ').flat();
  }
  function rigaDeiCambi(a, senza, coda = '') {
    const f = pezziCambi(a);
    return f.length || coda ? aPezzi([...(f.length ? f : [senza]), coda]) : { text: senza };
  }
  const ACTIVITY_ROWS = {
    TIMER: (a) => {
      const sec = Number(a.seconds || a.secondi || 0);
      // #323 — durata umana fedele all'intento: "30 sec", "2 h", "1 h 30 min".
      const dur = (global.SN_TIME ? global.SN_TIME.fmtDurationLabel(sec) : `${Math.round(sec / 60)} min`);
      const name = pulito(a.label || a.etichetta);
      return aPezzi(['Timer avviato · ', ...(name ? [suo(name), ' · '] : []), dur]);
    },
    SVEGLIA: (a) => {
      const when = pulito(a.time || a.orario);
      const name = pulito(a.label || a.etichetta);
      return aPezzi(['Sveglia impostata', ...(when ? [' · ', suo(when)] : []), ...(name ? [' · ', suo(name)] : [])]);
    },
    SALUTE_COMPUTER: (a) => ({ text: globalThis.SN_ACTION_LEVELS.REGISTRY.SALUTE_COMPUTER.describeDone(a) }),
    RIAVVIO_PC: (a) => ({ text: globalThis.SN_ACTION_LEVELS.REGISTRY.RIAVVIO_PC.describeDone(a) }),
    COMPITO_RICORRENTE: (a) => {
      const o = a._output || {};
      const verbo = { crea: 'Compito ricorrente ', modifica: 'Compito cambiato ', sospendi: 'Compito sospeso ', riprendi: 'Compito ripreso ', elimina: 'Compito eliminato ', rimetti: 'Compito rimesso ', lancia: 'Compito lanciato ' }[a.operazione];
      if (!verbo) return { text: 'Letti i compiti ricorrenti' };
      return aPezzi([verbo, fra(o.titolo || a.titolo || a.etichetta), ...(o.cadenza && (a.operazione === 'crea' || a.operazione === 'modifica') ? [' · ', o.cadenza] : [])], { title: pulito(o.testo) });
    },
    // Il main descrive cosa ha tolto o spostato («Sveglia “lezione” 07:55»):
    // se si può aggiungere una sveglia dalla chat, si deve vedere anche
    // quando la si toglie.
    CANCELLA_SVEGLIA: (a) => {
      const list = (a._output && Array.isArray(a._output.removed)) ? a._output.removed : [];
      return aPezzi(['Cancellata · ', ...nomiSveglie(list, a)]);
    },
    MODIFICA_SVEGLIA: (a) => {
      const list = (a._output && Array.isArray(a._output.updated)) ? a._output.updated : [];
      const r = esito().ripartenza(a);
      const come = !r ? 'Spostata · ' : r.ripeti ? 'Ripartita · ' : 'Posposta · ';
      return aPezzi([come, ...nomiSveglie(list, a)]);
    },
    // Nel calendario l'evento ci entra col bottone: qui si racconta la
    // proposta, e chiamarla «creata» era una promessa che nessuno manteneva.
    EVENTO_CALENDARIO: (a) => {
      const ev = (a._output && a._output.evento) || null;
      const quando = ev && ev.quando ? ` · ${ev.quando}` : '';
      const nome = [suo((ev && ev.titolo) || a.titolo || a.title), quando];
      const fatto = a._output && a._output.fatto;
      // Nessun programma ha aperto il file: l'evento c'è, ma nel calendario non ancora.
      if (fatto && a._output.nonAperto) return aPezzi(['Evento salvato in un file, il calendario non si è aperto · ', ...nome]);
      return aPezzi([`${fatto ? 'Evento aggiunto al calendario' : 'Evento proposto'} · `, ...nome]);
    },
    // Impostazione applicata subito (livello 1, es. il tema): prima non
    // lasciava traccia in chat, come se non fosse successo niente.
    // La frase è quella dell'evento del filo, col nome della pagina Preferenze (#557, #867); senza
    // evento il valore era già quello.
    IMPOSTA_PREFERENZA: (a) => {
      const o = a._output || {};
      const f = pezziCambi(a);
      // Il costo del modello scelto per una funzione resta scritto anche se il modello non lo ripete (#819).
      const costo = pulito(o.costoModello);
      const coda = costo ? ` · ${costo}` : '';
      // Chi serve il modello nuovo (#1602): i nomi vengono dal registro dei modelli, quindi nel riquadro.
      const chi = o.modello && o.modello.servitoDa ? [' · ora: ', suo(o.modello.servitoDa)] : [];
      if (f.length) return aPezzi(['Impostato · ', ...f, ...chi, coda]);
      // Una voce senza evento nel filo (il livello di autonomia, #1591) dice da sé cosa è cambiato: non è «già così».
      const fatto = pulito(o.fatto);
      if (fatto) return { text: `${fatto}${coda}` };
      const valore = suo(o.valore);
      if (valore && pulito(o.campo)) return aPezzi([`Già così · ${pulito(o.campo)} → `, valore, coda]);
      const etichetta = pulito(o.etichetta);
      return { text: `${etichetta ? `Già così · ${etichetta}` : 'Impostazione già così'}${coda}` };
    },
    PARTENZA_PER_TUTTI: (a) => ({ text: `Partenza cambiata per tutti · ${pulito((a._output || {}).etichetta)}` }),
    ANNULLA_CAMBIO: (a) => {
      const o = a._output || {};
      const f = pezziCambi({ _cambi: [{ frase: o.frase, parti: o.fraseParti }] });
      return aPezzi(['Rimesso com’era', ...(f.length ? [' · prima di: ', ...f] : [])]);
    },
    // Passi intermedi (#368/#376): la ricerca è già partita nel main e i
    // risultati rientrano nel turno successivo, dove compare la risposta.
    CERCA_WEB: (a) => aPezzi(['Cerco sul web: ', suo(a.query)]),
    // Il testo cercato dalla stessa regola di chi cerca (#2272.2); senza actionLevels (i Mazzi) la ricerca non c'è.
    IMMAGINI_WEB: (a) => aPezzi(['Cerco immagini: ', suo(global.SN_ACTION_LEVELS ? global.SN_ACTION_LEVELS.ricercaImmaginiDi(a) : '')]),
    GENERA_IMMAGINE: () => ({ text: 'Disegno un’immagine' }),
    CERCA_FOTO: (a) => {
      const f = (a._output && a._output.foto) || {};
      return aPezzi(['Cerco fra le tue foto: ', suo(a.cosa), ...(f.guardate ? [` · guardate ${f.guardate}${f.resto ? ` di ${f.totale}` : ''}`] : [])]);
    },
    CAROSELLO: (a) => {
      const c = (a._output && a._output.carosello) || {};
      if (c.spento) return { text: 'Carosello dello sfondo fermato' };
      return { text: c.quante ? `Carosello dello sfondo · ${c.quante} immagini, ogni ${global.SN_SFONDO_HOME ? global.SN_SFONDO_HOME.nomeOgni(c.ogni) : c.ogni}` : 'Carosello dello sfondo' };
    },
    ESPANDI_FILO: (a) => {
      const o = a._output || {};
      return { text: o.righe ? `Rileggo il filo di quelle ore · ${o.righe} cose` : 'Rileggo il filo di quelle ore' };
    },
    LEGGI_ESITO: (a) => {
      const o = a._output || {};
      return { text: o.pagina && o.pagine ? `Leggo il seguito · pagina ${o.pagina} di ${o.pagine}` : 'Leggo il seguito' };
    },
    CERCA_CHAT: (a) => {
      // Ripescati da Filo senza che il modello li chiedesse (#868): si dice da quali conversazioni, ognuna una volta
      // anche quando ne arrivano più pezzi (#868.2).
      if (a._auto) {
        const r = (a._output && Array.isArray(a._output.results)) ? a._output.results : [];
        const viste = new Set();
        const una = r.filter((x) => {
          const k = (x && x.id) || '';
          if (!k) return true;
          if (viste.has(k)) return false;
          viste.add(k);
          return true;
        });
        // Il titolo l'ha scritto qualcun altro, il giorno lo dice Filo.
        const dette = new Set();
        const quali = [];
        for (const x of una) {
          const t = pulito(x.title);
          const q = t || quandoBreve(x.date);
          if (!q || dette.has(q)) continue;
          dette.add(q);
          quali.push(t ? suo(t) : q);
        }
        return aPezzi(['Ricordato dal filo', ...(quali.length ? [' · ', ...unisci(quali, '; ')] : [])], { tipo: 'RICORDO_FILO' });
      }
      const q = String(a.query || a.testo || '').trim();
      if (a.id && !q) return { text: 'Rileggo una conversazione di prima' };
      return aPezzi(['Cerco nel filo: ', suo(q)]);
    },
    CAPACITA_DETTAGLIO: () => ({ text: 'Verifico cosa so fare' }),
    LEGGI_MEMORIA: () => ({ text: 'Rileggo la memoria' }),
    LEGGI_COMPUTER: (a) => ({ text: String(a.cosa || '').toLowerCase() === 'settimana' ? 'Leggo l’uso della settimana' : 'Leggo lo stato del computer' }),
    LEGGI_IMPOSTAZIONI: (a) => {
      const c = String(a.cerca || '').trim();
      return c ? aPezzi(['Leggo come è impostato: ', suo(c)]) : { text: 'Leggo le impostazioni' };
    },
    LEGGI_GESTIONE: () => ({ text: 'Leggo le impostazioni di Gestione' }),
    IMPOSTA_GESTIONE: (a) => aPezzi(['Cambiato · ', ...(pezziCambi(a).length ? pezziCambi(a) : [`Gestione, ${pulito((a._output || {}).nome) || 'un’impostazione'}`])]),
    APP_GESTIONE: (a) => {
      const o = a._output || {};
      const nome = pulito(o.nome);
      const testo = { elenco: 'Leggo le app di Gestione', annulla: 'Annullato · app di Gestione', nuova: o.gia ? 'C’è già in Gestione' : 'App di Gestione scritta', cambia: 'App di Gestione cambiata', togli: 'App di Gestione tolta', rimetti: 'App di Gestione rimessa', apri: 'App di Gestione aperta' }[o.operazione || String(a.operazione || '').toLowerCase()] || 'App di Gestione cambiata';
      return { text: `${testo}${nome ? ` · ${nome}` : ''}` };
    },
    TOGLI_PERMESSO_SITO: (a) => {
      const tolte = (a._output && Array.isArray(a._output.tolte)) ? a._output.tolte.map(pulito).filter(Boolean) : [];
      return aPezzi(['Permesso tolto · ', tolte.length ? tolte.join('; ') : suo(a.sito)]);
    },
    // #534 — la posta: quante mail, da chi (per indirizzo) e quante di mittenti fidati; la classe la decide il main.
    POSTA_MEMORIA: (a) => {
      const query = (a._output || {}).query || a.query;
      return aPezzi(['Guardata la memoria della posta', ...(query ? [' · ', suo(query)] : [])]);
    },
    POSTA_VECCHIE: (a) => ({ text: a._output && a._output.finite ? 'La posta in arrivo è già tutta in memoria' : 'Leggo in sottofondo le mail più vecchie' }),
    POSTA_ELENCO: (a) => {
      const o = a._output || {};
      const r = Array.isArray(o.righe) ? o.righe : [];
      const nuovi = r.filter((x) => x && x.nuovo).length;
      return { text: `Letta la posta in arrivo · ${cifra(r.length)} ${r.length === 1 ? 'messaggio' : 'messaggi'}, ${cifra(nuovi)} ${nuovi === 1 ? 'nuovo' : 'nuovi'}${daInviati(o)}` };
    },
    POSTA_CERCA: (a) => {
      const o = a._output || {};
      const n = Array.isArray(o.righe) ? o.righe.length : 0;
      const query = o.query || a.query;
      return aPezzi(['Cercato nella posta', ...(query ? [' · ', suo(query)] : []), ` · ${n === 1 ? '1 trovata' : `${cifra(n)} trovate`}${daInviati(o)}`]);
    },
    POSTA_LEGGI: (a) => {
      const o = a._output || {};
      const m = Array.isArray(o.messaggi) ? o.messaggi.filter(Boolean) : [];
      const fidati = m.filter((x) => x.fonte && x.fonte.classe === 3).length;
      const una = m.length === 1;
      const oggetto = corto(o.oggetto, 50);
      return aPezzi([
        una ? 'Letta la mail' : `Letta la conversazione · ${cifra(m.length)} mail`, ...(oggetto ? [' · ', suo(oggetto)] : []),
        ...(una && m[0].indirizzo ? [' · da ', suo(m[0].indirizzo)] : []),
        fidati ? ` · ${fidati === m.length ? 'mittente fidato' : `${cifra(fidati)} di mittenti fidati`}` : '', daInviati(o),
      ]);
    },
    POSTA_BOZZA: (a) => {
      const o = a._output || {};
      const per = (Array.isArray(o.destinatari) ? o.destinatari : []).map(suo).filter(Boolean);
      return aPezzi(['Bozza pronta in Gmail, da inviare tu', ...(per.length ? [' · per ', ...unisci(per, ', ')] : []), daInviati(o)]);
    },
    SEGNA_FIDATO: (a) => aPezzi([a._output && a._output.gia ? 'Era già fidato · ' : 'Segnato come fidato · ', suo((a._output || {}).voce || a._voce)]),
    TOGLI_FIDATO: (a) => aPezzi(['Tolto dai fidati · ', suo((a._output || {}).voce || a._voce)]),
    ELENCA_FIDATI: (a) => {
      const o = a._output || {};
      const m = Array.isArray(o.mittenti) ? o.mittenti.length : 0;
      const s = Array.isArray(o.siti) ? o.siti.length : 0;
      return { text: `Riletti i fidati · ${m === 1 ? '1 mittente' : `${cifra(m)} mittenti`}, ${s === 1 ? '1 sito' : `${cifra(s)} siti`}` };
    },
    LEGGI_FILE: (a) => {
      const title =(a._output && a._output.title) || '';
      return title ? aPezzi(['Leggo: ', suo(title)]) : { text: 'Leggo un file' };
    },
    LEGGI_DOCUMENTO: (a) => {
      const nome = (a._output && a._output.name) || '';
      return nome ? aPezzi(['Leggo il documento: ', suo(nome)]) : { text: 'Leggo il documento' };
    },
    // #778 — quale finestra ha guardato; quello che c'era sta nella risposta, non nel diario.
    VEDI_SCHERMO: (a) => {
      const o = a._output || {};
      if (Array.isArray(o.ambigue)) return aPezzi(['Più finestre per ', fra(o.richiesta)]);
      if (Array.isArray(o.elenco) && !o.testo) return { text: 'Guardato quali finestre sono aperte' };
      const nome = pulito(o.finestra);
      return nome ? aPezzi(['Ho guardato ', fra(nome)]) : { text: 'Ho guardato lo schermo' };
    },
    // #781 — il gesto e dove; i nomi li ha scritti l'altra applicazione.
    USA_COMPUTER: (a) => {
      const o = a._output || {};
      if (Array.isArray(o.elenco)) return { text: 'Lette le finestre aperte' };
      if (o.letta) return aPezzi(['Letta la finestra ', fra(pulito(o.finestra))]);
      const verbo = { clic: 'Cliccato ', doppio_clic: 'Doppio clic su ', clic_destro: 'Tasto destro su ', scrivi: 'Scritto in ', scorri: 'Scorso ', tasto: 'Premuto un tasto in ' }[o.gesto] || 'Gesto in ';
      const nome = pulito(o.nome || o.finestra);
      return nome ? aPezzi([verbo, fra(nome)]) : { text: `${verbo.trim()} un'altra applicazione` };
    },
    CERCA_DOCUMENTI: (a) => aPezzi(pezziRicercaDocumenti(a)),
    CERCA_SALVATE: (a) => aPezzi(pezziRicercaSalvate(a)),
    APRI_SALVATA: (a) => {
      const o = a._output || {};
      return aPezzi(['Aperta ', fra(o.titolo) || '«una pagina salvata»', o.tolta ? ' · tolta da «Aperti per dopo»' : ' · resta in «Aperti per dopo»']);
    },
    TOGLI_SALVATA: (a) => {
      const o = a._output || {};
      const quale = fra(o.titolo || a._titolo) || '«la pagina»';
      if (o.rimessa) return aPezzi([o.gia ? 'Era già in «Aperti per dopo» ' : 'Rimessa in «Aperti per dopo» ', quale]);
      return aPezzi(['Tolta da «Aperti per dopo» ', quale]);
    },
    SCHEDE_CHIUSE: (a) => {
      const o = a._output || {};
      const n = Array.isArray(o.schede) ? o.schede.length : 0;
      const q = fra(a.cerca);
      const cosa = q ? [' · ', q] : [];
      return aPezzi([n ? (n === 1 ? 'Trovata una scheda chiusa' : `Trovate ${n} schede chiuse`) : 'Nessuna scheda chiusa trovata', ...cosa]);
    },
    RIAPRI_SCHEDA: (a) => {
      const o = a._output || {};
      const t = fra(o.titolo || a._titolo) || '«la scheda»';
      return aPezzi(o.nonRaggiungibile ? [t, ' non risponde più · sotto c\'è il riassunto'] : ['Riaperta ', t]);
    },
    RIPRENDI_AUDIO: (a) => {
      const o = a._output || {};
      const t = fra(o.titolo) || '«la musica»';
      if (o.nonPartita) return aPezzi([`${o.riaperta ? 'Riaperta' : 'Trovata'} `, t, ' · non è ripartita da sola']);
      return aPezzi([`${o.riaperta ? 'Riaperta e ripartita' : 'Ripartita'} `, t]);
    },
    PAUSA_AUDIO: (a) => {
      const o = a._output || {};
      const t = fra(o.titolo || a._titolo);
      return t ? aPezzi(['In pausa ', t]) : { text: 'Musica in pausa' };
    },
    MOSTRA_SCHEDA: (a) => {
      const o = a._output || {};
      return aPezzi(['Ti ho portato su ', fra(o.titolo || a._titolo) || '«la scheda»']);
    },
    BLOCCA_SCHEDA: (a) => {
      const o = a._output || {};
      return aPezzi([o.gia ? 'Era già bloccata ' : 'Bloccata ', fra(o.titolo || a._titolo) || '«la scheda»']);
    },
    SBLOCCA_SCHEDA: (a) => {
      const o = a._output || {};
      return aPezzi([o.gia ? 'Non era bloccata ' : 'Sbloccata ', fra(o.titolo || a._titolo) || '«la scheda»']);
    },
    OSSERVA_SCHEDA: (a) => {
      const o = a._output || {};
      const nome = fra(o.titolo || a._titolo) || '«la scheda»';
      if (a.spegni === true || o.spenta) return aPezzi([o.gia ? 'Non osservavo ' : 'Ho smesso di osservare ', nome]);
      // #2984 — in un'app di messaggi anche quali chat.
      const quali = typeof o.chatOsservate === 'string' && o.chatOsservate ? `, ${o.chatOsservate}` : '';
      return aPezzi([o.gia ? 'Osservavo già ' : 'Osservo ', nome, quali]);
    },
    SALVA_PER_DOPO: (a) => {
      const o = a._output || {};
      return aPezzi(['Salvata per dopo ', fra(o.titolo || a._titolo) || '«la pagina»']);
    },
    CERCA_IMMAGINE: (a) => {
      const o = a._output || {};
      return { text: o.numero ? `Cercata con Google Lens l'immagine ${o.numero}` : 'Cercata con Google Lens l\'immagine della pagina' };
    },
    LEGGI_TRASPARENZA: () => ({ text: 'Rileggo la pagina di trasparenza' }),
    LEGGI_PAGINA: (a) => aPezzi(pezziLetturaPagina(a), { title: indirizzoLetto(a) }),
    // #575 — dentro una pagina: il titolo l'ha scritto il sito, e sta fra «».
    ELEMENTI_PAGINA: (a) => {
      const o = a._output || {};
      const verbo = o.cercato ? (o.trovato ? 'Aspettato e trovato in ' : 'Aspettato invano in ') : a.verso ? 'Scorsa ' : 'Guardata ';
      return o.titolo ? aPezzi([verbo, fra(corto(o.titolo, 60))], { title: pulito(o.url) }) : { text: 'Guardata la pagina' };
    },
    CLICCA: (a) => {
      const b = a._bersaglio || {};
      const o = a._output || {};
      const nome = o.cliccato || b.etichetta;
      const cosa = nome ? fra(corto(nome, 60)) : '';
      return cosa ? aPezzi(['Cliccato ', cosa], { title: pulito(o.url) }) : { text: 'Cliccato nella pagina' };
    },
    SCRIVI_NELLA_PAGINA: (a) => {
      const b = a._bersaglio || {};
      return b.etichetta ? aPezzi(['Scritto nel campo ', fra(corto(b.etichetta, 60))]) : { text: 'Scritto in un campo' };
    },
    TRASCRIVI_MEDIA: (a) => {
      const o = a._output || {};
      const lunga = o.durata && o.durata !== '-' ? ` di ${o.durata}` : '';
      return { text: `Trascritto un audio${lunga}`, ...(o.trascritto ? { title: pulito(o.trascritto) } : {}) };
    },
    RITAGLIA_VIDEO: (a) => {
      const n = Array.isArray((a._output || {}).clip) ? a._output.clip.length : 0;
      return { text: n === 1 ? 'Salvata una clip nei Download' : `Salvate ${n} clip nei Download` };
    },
    COMANDA_VIDEO: (a) => {
      const o = a._output || {};
      const testi = {
        stato: 'Guardato a che punto è il video', riproduci: 'Video ripartito', pausa: 'Video in pausa', smetti: 'Smesso di ripetere',
        vai: `Video portato a ${o.da || '-'}`, ripeti: o.da ? `Video ripetuto da ${o.da} a ${o.a}` : 'Pezzo ripetuto',
        velocita: `Velocità del video ${o.velocita || 1}×`, specchia: o.specchio ? 'Video specchiato' : 'Specchio tolto al video',
        ruota: o.ruota ? `Video ruotato di ${o.ruota}°` : 'Video rimesso dritto', audio: o.muto ? 'Video senza audio' : 'Audio del video acceso',
        fotogramma: 'Fotogramma salvato nei Download',
        salva_pezzo: o.uscita === 'preparo' ? 'Pezzo di video in preparazione: finirà nei Download' : 'Pezzo di video salvato nei Download',
        salva_copia: { preparo: 'Copia del video in preparazione: finirà nei Download', chiede: 'Aperta la finestra che chiede dove salvare il video' }[o.uscita] || 'Copia del video salvata',
        condividi: { appunti: 'Copiato l’indirizzo del video', cartella: 'Video mostrato nella sua cartella' }[o.uscita] || 'Aperta la finestra per condividere il video',
      };
      return { text: testi[o.cosa] || 'Comandato il video' };
    },
    RINOMINA_FILE: (a) => ({ text: testoRinominati(a._output) }),
    ELIMINA_FILE: (a) => aPezzi(pezziEliminati(a._output)),
    RIMETTI_FILE: (a) => aPezzi(pezziRimessi(a._output)),
    APRI_CARTELLA: (a) => aPezzi(['Aperta la cartella ', fra((a._output || {}).nome) || '']),
    CREA_CARTELLA: (a) => (a._output && a._output.gia ? { text: 'La cartella c\'era già' } : rigaDeiCambi(a, 'Creata una cartella')),
    SPOSTA_FILE: (a) => {
      const o = a._output || {};
      if (o.gia) return { text: 'I file erano già in quella cartella' };
      const no = Array.isArray(o.falliti) ? o.falliti.length : 0;
      return rigaDeiCambi(a, o.copia ? 'Copiati dei file' : 'Spostati dei file', no ? ` · ${no === 1 ? 'uno non è riuscito' : `${no} non sono riusciti`}` : '');
    },
    // Le azioni che non lasciano niente da cliccare in chat: prima sparivano
    // del tutto, e l'utente non sapeva dove fosse finito il suo appunto.
    SALVA_APPUNTO: (a) => {
      const dove = suo(a.contesto || a.context || a.argomento);
      return aPezzi(['Appunto salvato', ...(dove ? [' · ', dove] : [])]);
    },
    SALVA_LEZIONE: (a) => aPezzi(['Memorizzato · ', suo(corto(a.testo || a.text || a.lezione, 60))]),
    DIMENTICA: (a) => {
      const tolte = (a._output && Array.isArray(a._output.dimenticate)) ? a._output.dimenticate : [];
      const via = (a._output && Number(a._output.cancellate)) || 0;
      // Il testo cancellato per sempre non c'è più nemmeno qui (#1872): resta il conto.
      if (via && !tolte.length) return aPezzi([`Cancellato per sempre · ${via === 1 ? 'una riga' : `${via} righe`} della memoria`]);
      return aPezzi(['Dimenticato · ', suo(corto(tolte.join(', ') || a.testo, 80))]);
    },
    // #1295 — una conversazione nascosta o cancellata a parole: la riga dice quale, e se si rimette.
    TOGLI_CHAT: (a) => aPezzi([`${a.per_sempre === true ? 'Cancellata per sempre' : 'Nascosta'} · `, suo(corto(a._titolo, 80)) || 'una conversazione']),
    RIMETTI_CHAT: (a) => aPezzi(['Rimessa nel filo · ', suo(corto(a._titolo, 80)) || 'una conversazione']),
    // #1257 — mai il contenuto di una voce: dentro ci sono password, e la riga resta nel filo.
    TOGLI_APPUNTI: (a) => ({ text: `${a.per_sempre === true ? 'Cancellato per sempre' : 'Nascosto'} dagli appunti · ${a._quali || 'delle voci'}` }),
    RIMETTI_APPUNTI: (a) => ({ text: `Rimesso in vista negli appunti · ${a._quali || 'delle voci'}` }),
    VAI_ALLA_CHAT: (a) => aPezzi(['Aperta nel filo · ', suo(corto(a._titolo, 80)) || 'una conversazione']),
    CORREGGI_MEMORIA: (a) => aPezzi(['Corretto · ', suo(corto((a._output && a._output.corretta) || a.nuovo, 80))]),
    // Le due azioni che l'utente conferma nel popup e poi non ritrova da
    // nessuna parte: proprio quelle che non si disfano più.
    CANCELLA_MEMORIA: () => ({ text: 'Memoria cancellata' }),
    INVIA_FEEDBACK: (a) => {
      const S = segnalazione();
      const t = suo(S ? S.campi(a).titolo : '');
      return aPezzi(['Segnalazione inviata', ...(t ? [' · ', t] : [])]);
    },
    RITIRA_FEEDBACK: (a) => (a._output && Array.isArray(a._output.segnalazioni)
      ? { text: 'Guardate le tue segnalazioni', tipo: 'ELENCO_SEGNALAZIONI' }
      : aPezzi(['Segnalazione ritirata · ', suo(corto(a._titolo, 80)) || 'senza testo'])),
    ONBOARDING: (a) => {
      if (sceltaAutonomia(a)) {
        const o = a._output;
        const cosa = [o.sceltaAutonomia ? 'dell’autonomia' : '', o.sceltaPrivacy ? 'della privacy' : ''].filter(Boolean).join(' e ');
        return { text: `Accoglienza · scelta ${cosa}` };
      }
      if (sceltaContatori(a)) return { text: 'Accoglienza · scelta dei contatori' };
      if (a && (a.fine ?? a.chiudi ?? a.done)) return { text: 'Accoglienza conclusa' };
      const ids = Array.isArray(a && a.spunta) ? a.spunta : [];
      return aPezzi(['Accoglienza · ', suo(ids.join(', ')) || 'passo fatto']);
    },
    IMPOSTA_ESTETICA: (a) => {
      const tok = a.token || a.nome || a.name || a.chiave || a.elemento || '';
      // Il nome leggibile sta nel registro dei token: `button.bg` non dice
      // niente a chi ha chiesto di cambiare l'aspetto (#726).
      const T = global.SN_THEME_TOKENS;
      const t = T && T.get && T.get(tok);
      const val = a.valore ?? a.value ?? a.val ?? a.colore;
      const f = pezziCambi(a);
      if (typeof f[0] === 'string') f[0] = f[0].replace(/^aspetto, /, '');
      if (f.length) return aPezzi(['Aspetto · ', ...f]);
      // Senza evento il valore era già quello: si dice come per le preferenze, mai «token = valore» (#557).
      return aPezzi([`Aspetto già così · ${(t && t.label) || 'un dettaglio'}`, ...(val ? [': ', suo(val)] : [])]);
    },
    PROXY_TAB: (a) => aPezzi(['Scheda aperta da · ', suo(String(a.country || a.paese || '').toUpperCase())]),
    RIMUOVI_PROXY: () => ({ text: 'Scheda riportata in Italia' }),
    RIMUOVI_PROXY_TUTTE: () => ({ text: 'Tutte le schede riportate in Italia' }),
    REGOLA_PROXY_DOMINIO: (a) => aPezzi(['Regola · ', suo(a.dominio || a.domain || a.sito) || 'questo sito', ' sempre da ', suo(String(a.country || a.paese || '').toUpperCase())]),
    RIMUOVI_REGOLA_PROXY: (a) => aPezzi(['Regola tolta · ', suo(a.dominio || a.domain || a.sito) || 'questo sito']),
    TIENI_APERTA: (a) => aPezzi(['Sempre aperto · ', suo((a._output && a._output.sito) || a.dominio || a.sito) || 'questo sito']),
    NON_TENERE_APERTA: (a) => {
      const siti = a._output && Array.isArray(a._output.siti) ? a._output.siti.join(', ') : '';
      return aPezzi(['Non più tenuto aperto · ', suo(siti || a.dominio || a.sito) || 'questo sito']);
    },
    STILE_PAGINA: (a) => aPezzi(['Aspetto della pagina · ', suo(a.descrizione || a.description) || 'modificato']),
    RIPRISTINA_STILE_PAGINA: () => ({ text: 'Aspetto della pagina ripristinato' }),
    DIMENTICA_SITO: (a) => aPezzi(['Sito dimenticato · ', suo(a._output && a._output.sito) || 'quello della scheda']),
    PULISCI_TAB: (a) => {
      const n = Number(a._output && a._output.archived) || 0;
      return { text: n ? `Schede riordinate · ${n} ${n === 1 ? 'archiviata' : 'archiviate'}` : 'Schede riordinate · nessuna da archiviare' };
    },
    CHIUDI_SCHEDE: (a) => {
      const o = a._output || {};
      const n = Number(o.chiuse) || 0;
      const parti = restanoAperte(o);
      // #2086 — una bloccata chiusa perché chiesta per numero.
      const sblocco = esito().bloccateChiuse(o);
      const resto = `${sblocco ? ` · ${sblocco}` : ''}${parti ? ` · ${parti}` : ''}`;
      if (!n) return { text: `Nessuna scheda chiusa${resto}`, failed: true };
      return { text: `${n === 1 ? 'Chiusa una scheda' : `Chiuse ${n} schede`}${resto}` };
    },
    CANCELLA_ARCHIVIO: (a) => {
      const n = Number(a._output && a._output.eliminate) || 0;
      return { text: `Eliminate dall’archivio · ${n} ${n === 1 ? 'scheda' : 'schede'}` };
    },
    // Il nome è quello della carta toccata davvero (#870): a sinistra lo dice l'esito, a destra lo si risolve come il
    // main. Le parole del modello da sole ingannano: «l'avviso del documento» contiene un nome dell'Editor.
    CARTA_HOME: (a) => {
      const C = global.SN_CARTE_HOME;
      const o = a._output || {};
      const corto = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > 60 ? `${x.slice(0, 59)}…` : x; };
      let nome = '';
      const toccate = Array.isArray(o.tolte) && o.tolte.length ? o.tolte : (Array.isArray(o.rimesse) && o.rimesse.length ? o.rimesse : null);
      if (toccate) nome = toccate.length === 1 ? corto(toccate[0].titolo) : `${toccate.length} carte`;
      else if (o.spostata) nome = corto(o.spostata);
      let tasto = false;
      let voce = false;
      if (!toccate && !o.spostata && Array.isArray(o.destra) && !o.error && C) {
        const id = C.risolvi(a.carta);
        const def = id ? C.carta(id) || C.tasto(id) || (C.voceSistema && C.voceSistema(id)) : null;
        nome = def ? def.titolo : '';
        tasto = !!(def && C.tasto(id));
        voce = !!(def && !tasto && !C.carta(id));
      }
      const op = String(a.operazione || '').toLowerCase();
      const MISURA = { ingrandisci: 'App ingrandita', riduci: 'App rimpicciolita' };
      if (op === 'annulla') return { text: 'Home com\'era prima dell\'ultima mossa' };
      // Un collegamento dell'utente (#2711): il nome glielo dà l'esito.
      if (o.collegamento && !o.error) {
        const fatto = { ...MISURA, togli: 'Messo nel «+»', rimetti: 'Rimesso in vista', aggiungi: 'Rimesso in vista', sposta: 'Spostato fra le app della home' }[op] || 'App della home';
        return aPezzi([fatto, ' · ', suo(corto(o.collegamento))]);
      }
      // Un tasto della griglia (#2372) tolto va nel «+»; una voce del computer (#2781) si nasconde.
      const cosa = MISURA[op] || (tasto ?{ togli: 'Tasto messo nel «+»', rimetti: 'Tasto rimesso in vista', aggiungi: 'Tasto rimesso in vista', sposta: 'Tasto spostato' }
        : voce ? { togli: 'Voce nascosta', rimetti: 'Voce rimessa in vista', aggiungi: 'Voce rimessa in vista', sposta: 'Voce spostata' }
          : { togli: 'Carta tolta', rimetti: 'Carta rimessa', aggiungi: 'Carta rimessa', sposta: 'Carta spostata' })[op];
      if (op === 'ripristina') return { text: 'Carte della home alla disposizione di partenza' };
      if (op === 'annulla_ripristino') return { text: 'Rimesse le tue carte della home' };
      // Finita nel «+», la nomina già la frase che segue.
      if (mossaNelPiu(o)) nome = '';
      return { text: `${cosa || 'Carta della home'}${nome ? ` · ${nome}` : ''}` };
    },
    // Il nome è quello della voce toccata davvero, che dice l'esito: il modello può averla chiamata in un altro modo.
    BARRA_SITI: (a) => {
      const o = a._output || {};
      const corto = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > 60 ? `${x.slice(0, 59)}…` : x; };
      const nome = corto(o.voce || a.elemento || a.voce || a.nome || a.indirizzo);
      // L'operazione e i suoi sinonimi li riconosce solo src/shared/barraSiti.js, caricato anche nella home.
      if (!global.SN_BARRA_SITI && typeof require === 'function') { try { require('./barraSiti.js'); } catch (_) {} }
      const op = global.SN_BARRA_SITI ? global.SN_BARRA_SITI.operazione(a) : '';
      if (op === 'elenca') return { text: 'Letti i collegamenti della home' };
      // Una mossa che ha lasciato le app com'erano non si racconta come fatta: come «Sei già nella home», non conta.
      const gia = global.SN_BARRA_SITI ? global.SN_BARRA_SITI.giaCosi(op, o) : '';
      // A griglia piena il nuovo va nel «+»: la riga lo dice con la frase dell'avviso, che segue. Le chat di prima
      // portano solo `nelPiu`.
      if (op === 'aggiungi' && mossaNelPiu(o) && !gia) return { text: 'Collegamento aggiunto' };
      if (op === 'aggiungi' && o.nelPiu && !gia) return aPezzi(['Messo nel «+» delle app della home', ...(nome ? [' · ', suo(nome)] : [])]);
      const cosa = gia || { aggiungi: 'Messo fra le app della home', togli: 'Tolto dalle app della home', rinomina: 'Rinominato fra le app della home', sposta: 'Spostato fra le app della home' }[op];
      return aPezzi([cosa || 'App della home', ...(nome ? [' · ', suo(nome)] : [])], gia ? { failed: true } : {});
    },
    CANCELLA_PAGINE: (a) => {
      const o = a._output || {};
      const fatto = contoCancellazione(o.cancellate, o.schede, { fatto: true });
      return { text: fatto ? `Cancellate ${fatto}` : 'Nessuna pagina visitata da cancellare' };
    },
    SVUOTA_CACHE: () => ({ text: 'Cache di navigazione svuotata' }),
    ZOOM_PAGINA: (a) => {
      const p = Number(a._output && a._output.percentuale);
      return { text: Number.isFinite(p) && p > 0 ? `Zoom ${globalThis.SN_SISTEMA.alPercento(p)}` : 'Zoom cambiato' };
    },
    // #504 — gli stati sono quelli che la pagina riferisce (SN_TRANSLATE_PAGE.daChat).
    TRADUCI_PAGINA: (a) => {
      const o = a._output || {};
      const frasi = {
        in_corso: 'Traduzione della pagina già in corso', gia_tradotta: 'Pagina già tradotta',
        originale: 'Pagina rimessa nella lingua originale', fermata: 'Traduzione fermata · pagina rimessa com’era',
        niente: 'Pagina già nella lingua originale',
      };
      const partita = o.come === 'ripresa' ? 'Traduzione della pagina ripresa'
        : o.come === 'nuovo' ? 'Traduzione del testo nuovo avviata' : 'Traduzione della pagina avviata';
      return { text: frasi[o.traduzione] || partita };
    },
    // #874 — il numero e i nomi veri, quelli che il sistema ha confermato.
    VOLUME: (a) => {
      const o = a._output || {};
      if (o.audio) return { text: 'Letto chi suona e le uscite audio' };
      const volume = typeof o.volume === 'number' ? `volume ${globalThis.SN_SISTEMA.alPercento(o.volume)}${o.muto ? ' · muto' : ''}`
        : typeof o.muto === 'boolean' ? (o.muto ? 'muto' : 'muto tolto') : '';
      // #2406 — di chi, e dove: un programma solo, o il computer intero.
      const parti = [];
      if (o.uscita != null) parti.push(o.uscita ? ['audio su ', suo(o.uscita)] : ['audio sull\'uscita del computer']);
      if (o.microfono) parti.push(['microfono ', suo(o.microfono)]);
      if (volume) parti.push([volume]);
      if (!parti.length) return { text: 'Volume cambiato' };
      if (o.gia) parti.push(['era già così']);
      const maiuscola = (t) => `${t[0].toUpperCase()}${t.slice(1)}`;
      if (!o.programma) parti[0][0] = maiuscola(parti[0][0]);
      return aPezzi([...(o.programma ? [suo(o.programma), ': '] : []), ...parti.flatMap((p, i) => (i ? [' · ', ...p] : p))]);
    },
    BLUETOOTH: (a) => rigaRadio(a, 'Bluetooth'),
    WIFI: (a) => rigaRadio(a, 'Wi-Fi'),
    BATTERIA: (a) => {
      const o = a._output || {};
      if (o.modalita && !o.letto) return { text: `${o.gia ? 'Già in modalità' : 'Modalità'} ${globalThis.SN_BATTERIA.nomeModalita(o.modalita).toLowerCase()}` };
      if (o.luminosita != null && !o.letto) return { text: `Luminosità dello schermo${o.gia ? ' già' : ''} al ${o.luminosita}%` };
      if (o.programma) return aPezzi([o.chiuso ? 'Chiuso · ' : o.sfondo ? 'Resta acceso in sottofondo · ' : 'Chiesto di chiudersi · ', suo(o.programma)]);
      if (o.sospesa) return aPezzi(['Scheda sospesa · ', suo(o.scheda)]);
      return { text: 'Letti durata e consumi' };
    },
    BLOCCA_PC: () => ({ text: 'Computer bloccato' }),
    PROGRAMMA_PREDEFINITO: () => ({ text: 'Aperte le App predefinite di Windows' }),
    REGISTRA_SCHERMO: (a) => (a && a.ferma === true ? { text: 'Registrazione fermata' } : { text: 'Registrazione dello schermo avviata' }),
    // #1621 — l'ordine chiesto e quante icone Windows ha davvero spostato.
    ORDINA_DESKTOP: (a) => {
      const o = a._output || {};
      if (o.vuoto) return { text: 'Icone del desktop · nessuna da spostare' };
      const come = pulito(o.detto) || 'in ordine';
      if (o.gia) return { text: `Icone del desktop · già ${come}` };
      const n = Number(o.spostate) || 0;
      return { text: `Icone del desktop · ${come} · ${n === 1 ? '1 spostata' : `${n} spostate`}` };
    },
    // #1619 — quello che il pulsante ha fatto davvero, coi nomi che l'esito conferma.
    PULSANTE_PREFERENZE: (a) => {
      const o = a._output || {};
      const p = String(a.pulsante || '').toLowerCase();
      const coda = o.muto ? ' · volume a zero' : '';
      if (p === 'prova_suono') return { text: `Suono degli avvisi${o.etichetta ? ` · ${o.etichetta}` : ''}${coda}` };
      if (p === 'prova_suoneria') return { text: `Suoneria di timer e sveglie${o.etichetta ? ` · ${o.etichetta}` : ''}${coda}` };
      if (p === 'prova_voce') return { text: `Voce della lettura${o.voce ? ` · ${o.voce}` : ''}` };
      if (p === 'prova_voce_sistema') return { text: `Voce di riserva${o.voce ? ` · ${o.voce}` : ''}` };
      if (p === 'ripristina_aspetto') {
        const n = Number(o.ripristinati) || 0;
        return { text: n ? `Aspetto di serie · ${n === 1 ? '1 valore cambiato' : `${n} valori cambiati`}` : 'Aspetto di serie' };
      }
      if (p === 'rifai_intervista') return { text: 'Intervista di benvenuto ricominciata in una home nuova' };
      if (p === 'esporta_dati') {
        const nome = String(o.percorso || '').split(/[\\/]/).pop();
        return { text: nome ? `Dati esportati · ${nome}` : 'Dati esportati' };
      }
      if (p === 'azzera_usi_icone') return { text: 'Conti d\'uso delle icone azzerati' };
      if (p === 'rimetti_usi_icone') return { text: 'Conti d\'uso delle icone rimessi' };
      if (p === 'porta_password') return { text: 'Password portate qui da un altro browser' };
      if (p === 'importa_dati') return { text: 'Scelta del file da importare aperta in Sicurezza' };
      if (p === 'ripristina_tutto') {
        const n = Number(o.ripristinate) || 0;
        return { text: n ? `Impostazioni di serie · ${n === 1 ? '1 cambiata' : `${n} cambiate`}` : 'Impostazioni di serie' };
      }
      return { text: 'Pulsante delle Preferenze' };
    },
    INSTALLA_AGGIORNAMENTO: (a) => {
      const o = a._output || {};
      if (o.aggiornamento === 'annullato') return { text: o.versione ? `Versione ${o.versione} non installata` : 'Aggiornamento annullato' };
      if (o.aggiornamento === 'stato') return { text: 'Versione di Filo' };
      if (o.aggiornamento === 'aggiornato') return { text: 'Filo è già aggiornato' };
      if (o.aggiornamento === 'pronta') return { text: `Versione ${o.versione} pronta` };
      if (o.aggiornamento === 'scarica') return { text: `Scarico la versione ${o.versione}` };
      if (o.aggiornamento === 'riavvio') return { text: `Riavvio per installare la versione ${o.versione}` };
      if (o.aggiornamento === 'a-mano' && o.versione) return { text: `Versione ${o.versione} da scaricare a mano` };
      return { text: 'Aggiornamento' };
    },
    COMANDO_FINESTRA: (a) => {
      const labels = {
        fullscreen: 'Schermo intero', minimize: 'Finestra ridotta a icona', home: 'Home aperta',
        settings: 'Impostazioni aperte', apps: 'Menu App aperto', account: 'Menu Account aperto',
        sidebar: 'Barra laterale aperta', sidebar_close: 'Barra laterale chiusa',
        sidebar_lock: 'Barra laterale bloccata aperta', sidebar_unlock: 'Barra laterale sbloccata',
        sidebar_all: 'Tutte le voci della barra laterale in vista', sidebar_tag: 'Il cartellino della barra torna sul prossimo sito', aiuto: 'Aiuto aperto',
        tastiera: 'Tastiera su schermo aperta', tastiera_chiudi: 'Tastiera su schermo chiusa',
        maximize: 'Finestra ingrandita', restore: 'Finestra alla misura di prima', normal_window: 'Finestra normale aperta',
        close: 'Finestra chiusa', quit: 'Uscita da Filo',
        download_pause: 'Scaricamento in pausa', download_resume: 'Scaricamento ripreso',
        download_cancel: 'Scaricamento annullato', download_link: 'Collegamento dello scaricamento copiato',
        download_status: 'Scaricamenti guardati',
      };
      const cmd = String(a.comando || a.command || a.cmd || '').toLowerCase();
      // La home chiesta dalla home non ricarica niente (butterebbe via lavoro e
      // risposta), e `failed` tiene fuori dal riassunto un comando che non ha agito.
      if (cmd === 'home' && a._output && a._output.already) return { text: 'Sei già nella home', failed: true };
      if (a._output && a._output.gia && Object.hasOwn(GIA_FINESTRA, cmd)) return { text: GIA_FINESTRA[cmd], failed: true };
      return { text: labels[cmd] || 'Comando della finestra' };
    },
    ACCOUNT: (a) => {
      const o = a._output || {};
      // Chi era già dove chiedeva non ha avuto niente di nuovo: la riga lo dice e resta fuori dal riassunto.
      const gia = Object.hasOwn(GIA_ACCOUNT, o.gia) ? GIA_ACCOUNT[o.gia] : '';
      if (gia) return { text: gia, failed: true };
      const fatto = { accedi: 'Accesso con Google aperto', collega_google: 'Collegamento di YouTube, Gmail e Drive aperto', esci: 'Uscito dall\'account di Filo' }[o.voce];
      return { text: fatto || 'Account' };
    },
    SPOSTA_ICONA: (a) => {
      const D = global.SN_DISPOSIZIONE_ICONE;
      const id = String(a.icona || a.id || '');
      // Un'icona che Filo non conosce ha il nome che le ha dato il modello.
      const nome = D && D.esiste && D.esiste(id) ? D.nome(id) : suo(id);
      const zona = D && D.zonaDellAzione ? D.zonaDellAzione(a) : '';
      const blocco = D && D.bloccoDellAzione ? D.bloccoDellAzione(a) : null;
      if (blocco !== null) return aPezzi([blocco ? 'Icona bloccata · ' : 'Icona sbloccata · ', nome]);
      const dove = zona ? `${D.nomeZona(zona).in} ${D.nomeZona(zona).nome}` : '';
      return aPezzi(['Icona spostata · ', nome, dove ? ` ${dove}` : '']);
    },
    PANNELLO_APP: (a) => {
      const P = global.SN_PANNELLI_APP;
      const op = String(a.operazione || '').toLowerCase();
      const nome = P ? P.nomeDetto(a.elemento, (a._output && a._output.app) || a.app) : '';
      const diHome = ((a._output && a._output.app) || a.app) === 'home' && { apri: 'App della home in vista', chiudi: 'App della home chiuse', blocca: 'App della home sempre in vista', sblocca: 'App della home nascoste' }[op];
      if (diHome && a._output && a._output.aperta) return { text: `Aperta l'app · ${a._output.aperta}` };
      if (diHome) return { text: `${diHome}${a._output && a._output.giaCosi ? ' · già così' : ''}` };
      // La mossa non ha cambiato niente: raccontarla come fatta manderebbe a cercare un cambio che non c'è.
      if (a._output && a._output.giaCosi) return { text: op === 'annulla' ? 'Pannello degli strumenti: niente da annullare' : `Pannello degli strumenti già così${nome ? ` · ${nome}` : ''}` };
      const testo = {
        sposta: `Spostato nel pannello degli strumenti · ${nome}`, riduci: `Rimpicciolito · ${nome}`, ingrandisci: `Ingrandito · ${nome}`,
        rimetti: 'Pannello degli strumenti com\'era all\'inizio', annulla: 'Pannello degli strumenti com\'era prima',
        foto: 'Modifica della foto avviata',
        apri: 'Pannello degli strumenti aperto', chiudi: 'Pannello degli strumenti chiuso',
        blocca: 'Pannello degli strumenti tenuto aperto', sblocca: 'Pannello degli strumenti sbloccato',
        aggiungi: `Nel pannello degli strumenti · ${nome}`, togli: `Tolto dal pannello degli strumenti · ${nome}`,
      }[op] || 'Pannello degli strumenti';
      return { text: testo };
    },
  };
  // #2887.1 — l'app che la mossa ha mandato nel «+» a griglia piena: la riga lo dice con la frase dell'avviso della home,
  // il nome di un collegamento nel suo riquadro.
  for (const tipo of ['CARTA_HOME', 'BARRA_SITI', 'IMPOSTA_PREFERENZA']) {
    const riga = ACTIVITY_ROWS[tipo];
    ACTIVITY_ROWS[tipo] = (a) => {
      const r = riga(a);
      const C = global.SN_CARTE_HOME;
      const finite = a && a._output && Array.isArray(a._output.finiteNelPiu) ? a._output.finiteNelPiu.filter((x) => x && x.nome) : [];
      const coda = C && C.partiNelPiu ? C.partiNelPiu(finite.map((x) => (C.collegamento(x.id) ? suo(corto(x.nome, 60)) : String(x.nome)))) : [];
      if (!r || !coda.length) return r;
      return aPezzi([...(r.parti || [r.text]), ' · ', ...coda], r.failed ? { failed: true } : {});
    };
  }
  const GIA_ACCOUNT ={ dentro: 'Eri già dentro Filo', collegato: 'YouTube, Gmail e Drive erano già collegati', fuori: 'Non eri dentro nessun account' };
  // I comandi che si accorgono di non aver cambiato niente (`gia`): la stessa frase la legge il modello (#2097).
  const GIA_FINESTRA = {
    maximize: 'La finestra era già ingrandita', restore: 'La finestra era già alla misura normale',
    sidebar: 'La barra laterale era già aperta', sidebar_close: 'La barra laterale era già chiusa',
    sidebar_lock: 'La barra laterale era già bloccata', sidebar_unlock: 'La barra laterale non era bloccata',
    sidebar_all: 'Le voci della barra laterale erano già in vista',
    tastiera: 'La tastiera su schermo era già aperta', tastiera_chiudi: 'La tastiera su schermo era già chiusa',
  };
  // Un esito per ogni riga di una mossa senza effetto: le chat salvate prima che la voce la marcasse ne tengono la
  // frase solo come perché, e riaperte la riconoscono da lì (#553.16). Sentinella: tests/unit/esitiInArchivio.test.mjs.
  const PROVE_SENZA_EFFETTO = {
    COMANDO_FINESTRA: [{ comando: 'home', _output: { window: 'home', already: true } },
      ...Object.keys(GIA_FINESTRA).map((comando) => ({ comando, _output: { window: comando, gia: true } }))],
    ACCOUNT: Object.keys(GIA_ACCOUNT).map((gia) => ({ _output: { gia } })),
    BARRA_SITI: [
      { operazione: 'aggiungi', _output: { gia: true, invariata: true } },
      ...['rinomina', 'sposta', 'togli'].map((operazione) => ({ operazione, _output: { invariata: true } })),
    ],
    CHIUDI_SCHEDE: ['niente', 'sito'].map((nessuna) => ({ _output: { chiuse: 0, nessuna } })),
  };
  function proveSenzaEffetto(type) {
    return (Object.hasOwn(PROVE_SENZA_EFFETTO, type) ? PROVE_SENZA_EFFETTO[type] : []).map((p) => ({ type, _executed: true, ...p }));
  }
  // Le frasi di una mossa senza effetto com'erano scritte nelle chat salvate prima che cambiassero (la barra dei siti è
  // diventata le app della home, #2711): riaperte, si riconoscono lo stesso. Quella di oggi la dà la mossa stessa.
  const barraSiti = () => {
    if (!global.SN_BARRA_SITI && typeof require === 'function') { try { require('./barraSiti.js'); } catch (_) {} }
    return global.SN_BARRA_SITI || null;
  };
  const FRASI_DI_PRIMA = {
    BARRA_SITI: [
      ['È già a quel posto nella barra dei siti', () => barraSiti()?.giaCosi('sposta', { invariata: true })],
      ['Ha già quel nome nella barra dei siti', () => barraSiti()?.giaCosi('rinomina', { invariata: true })],
      ['È già nella barra dei siti', () => barraSiti()?.giaCosi('aggiungi', { gia: true })],
      ['Barra dei siti già così', () => barraSiti()?.giaCosi('togli', { invariata: true })],
    ],
  };
  function fraseDiOggi(type, frase) {
    const s = String(frase || '');
    for (const [prima, oggi] of (Object.hasOwn(FRASI_DI_PRIMA, type) ? FRASI_DI_PRIMA[type] : [])) {
      const nuova = (s === prima || s.startsWith(`${prima} · `)) && oggi();
      if (nuova) return nuova + s.slice(prima.length);
    }
    return s;
  }
  // Che cosa NON è andato a buon fine, detto come lo direbbe l'utente: la riga
  // del diario resta (è successo qualcosa), ma non promette il contrario.
  const FAILED_LABELS = {
    TIMER: 'Timer non avviato', SVEGLIA: 'Sveglia non impostata',
    CANCELLA_SVEGLIA: 'Niente da cancellare', MODIFICA_SVEGLIA: 'Niente da spostare', COMPITO_RICORRENTE: 'Compito ricorrente non cambiato',
    SALVA_APPUNTO: 'Appunto non salvato', SALVA_LEZIONE: 'Non memorizzato',
    DIMENTICA: 'Niente da dimenticare',
    TOGLI_CHAT: 'Conversazione non trovata', RIMETTI_CHAT: 'Conversazione nascosta non trovata',
    TOGLI_APPUNTI: 'Nessuna voce degli appunti da togliere', RIMETTI_APPUNTI: 'Nessuna voce nascosta degli appunti da rimettere',
    VAI_ALLA_CHAT: 'Conversazione non trovata nel filo',
    CORREGGI_MEMORIA: 'Niente da correggere',
    CERCA_WEB: 'Ricerca non riuscita', IMMAGINI_WEB: 'Ricerca di immagini non riuscita', GENERA_IMMAGINE: 'Immagine non creata', CERCA_FOTO: 'Foto non trovata', CAROSELLO: 'Carosello non cambiato', LEGGI_FILE: 'File non letto', RINOMINA_FILE: 'Nessun file rinominato',
    ELIMINA_FILE: 'Niente cancellato', RIMETTI_FILE: 'Niente rimesso al suo posto',
    APRI_CARTELLA: 'Cartella non aperta', CREA_CARTELLA: 'Cartella non creata', SPOSTA_FILE: 'Nessun file spostato',
    CERCA_CHAT: 'Conversazione non ritrovata', ESPANDI_FILO: 'Filo di quelle ore non riletto', LEGGI_ESITO: 'Seguito non più disponibile',
    LEGGI_DOCUMENTO: 'Documento non letto', LEGGI_TRASPARENZA: 'Documento non disponibile',
    LEGGI_PAGINA: 'Pagina non letta',
    ELEMENTI_PAGINA: 'Pagina non guardata', CLICCA: 'Non cliccato', SCRIVI_NELLA_PAGINA: 'Campo non scritto',
    TRASCRIVI_MEDIA: 'Audio non trascritto',
    RITAGLIA_VIDEO: 'Clip non tagliate', COMANDA_VIDEO: 'Il video non ha risposto',
    VEDI_SCHERMO: 'Finestra non guardata',
    USA_COMPUTER: 'Gesto non fatto', LEGGI_COMPUTER: 'Computer non letto', SALUTE_COMPUTER: 'Computer: niente di cambiato', RIAVVIO_PC: 'Riavvio non preparato',
    CERCA_DOCUMENTI: 'Ricerca nei documenti non riuscita', APRI_FILE: 'File non mostrato',
    CERCA_SALVATE: 'Ricerca fra le pagine salvate non riuscita',
    APRI_SALVATA: 'Pagina salvata non aperta',
    TOGLI_SALVATA: 'Pagina salvata non tolta',
    SCHEDE_CHIUSE: 'Ricerca fra le schede chiuse non riuscita', RIAPRI_SCHEDA: 'Scheda non riaperta',
    RIPRENDI_AUDIO: 'Musica non ripartita',
    PAUSA_AUDIO: 'Niente messo in pausa', MOSTRA_SCHEDA: 'Scheda non trovata',
    BLOCCA_SCHEDA: 'Scheda non bloccata', SBLOCCA_SCHEDA: 'Scheda non sbloccata',
    OSSERVA_SCHEDA: 'Osservazione non cambiata',
    SALVA_PER_DOPO: 'Pagina non salvata', CERCA_IMMAGINE: 'Immagine non cercata',
    CAPACITA_DETTAGLIO: 'Verifica non riuscita', NAVIGA: 'Link non aperto', LEGGI_IMPOSTAZIONI: 'Impostazioni non lette',
    LEGGI_MEMORIA: 'Memoria non letta', TOGLI_PERMESSO_SITO: 'Permesso non tolto', LEGGI_GESTIONE: 'Gestione non letta', IMPOSTA_GESTIONE: 'Gestione non cambiata', APP_GESTIONE: 'App di Gestione: niente di cambiato',
    IMPOSTA_PREFERENZA: 'Impostazione non applicata', IMPOSTA_ESTETICA: 'Aspetto non cambiato',
    ANNULLA_CAMBIO: 'Niente annullato', PARTENZA_PER_TUTTI: 'Partenza non cambiata',
    STILE_PAGINA: 'Aspetto della pagina non cambiato', RIPRISTINA_STILE_PAGINA: 'Aspetto della pagina non ripristinato',
    DIMENTICA_SITO: 'Sito non dimenticato',
    PROXY_TAB: 'Scheda non instradata', RIMUOVI_PROXY: 'Proxy non tolto',
    RIMUOVI_PROXY_TUTTE: 'Proxy non tolti', REGOLA_PROXY_DOMINIO: 'Regola non salvata',
    RIMUOVI_REGOLA_PROXY: 'Regola non tolta', COMANDO_FINESTRA: 'Comando non eseguito', SPOSTA_ICONA: 'Icona non spostata',
    ACCOUNT: 'Account non cambiato',
    PANNELLO_APP: 'Pannello degli strumenti non cambiato',
    TIENI_APERTA: 'Sito non salvato', NON_TENERE_APERTA: 'Nessun sito da togliere',
    INSTALLA_AGGIORNAMENTO: 'Aggiornamento non partito',
    PULSANTE_PREFERENZE: 'Pulsante delle Preferenze non premuto',
    CARTA_HOME: 'Carta della home non cambiata',
    BARRA_SITI: 'App della home non cambiate',
    CANCELLA_PAGINE: 'Pagine non cancellate', SVUOTA_CACHE: 'Cache non svuotata', ZOOM_PAGINA: 'Zoom non cambiato', TRADUCI_PAGINA: 'Traduzione non cambiata',
    EVENTO_CALENDARIO: 'Evento non proposto', ONBOARDING: 'Accoglienza non aggiornata',
    VOLUME: 'Volume non cambiato', BLUETOOTH: 'Bluetooth non cambiato', WIFI: 'Wi-Fi non cambiato',
    BATTERIA: 'Batteria: niente di cambiato', ORDINA_DESKTOP: 'Icone del desktop non spostate', BLOCCA_PC: 'Computer non bloccato',
    PROGRAMMA_PREDEFINITO: 'Scelta del programma non aperta',
    REGISTRA_SCHERMO: 'Registrazione non avviata',
    ESEGUI_COMANDO: 'Comando non eseguito', CANCELLA_MEMORIA: 'Memoria non cancellata',
    INVIA_FEEDBACK: 'Segnalazione non inviata', RITIRA_FEEDBACK: 'Segnalazione non ritirata',
    PULISCI_TAB: 'Riordino non riuscito', CANCELLA_ARCHIVIO: 'Archivio non svuotato',
    CHIUDI_SCHEDE: 'Nessuna scheda chiusa',
    POSTA_MEMORIA: 'Memoria della posta non letta', POSTA_VECCHIE: 'Mail più vecchie non lette',
    POSTA_ELENCO: 'Posta non letta', POSTA_CERCA: 'Ricerca nella posta non riuscita', POSTA_LEGGI: 'Mail non letta',
    POSTA_BOZZA: 'Bozza non preparata', SEGNA_FIDATO: 'Non segnato', TOGLI_FIDATO: 'Non tolto', ELENCA_FIDATI: 'Elenco non letto',
  };
  // Gli indirizzi entrati fra i fidati leggendo gli Inviati (#534).
  function daInviati(o) {
    const n = Array.isArray(o.fidatiNuovi) ? o.fidatiNuovi.length : 0;
    return n ? ` · ${n === 1 ? '1 mittente fidato' : `${cifra(n)} mittenti fidati`} dagli Inviati` : '';
  }
  function rigaRadio(a, radio) {
    const o = a._output || {};
    const detta = (quale) => globalThis.SN_SISTEMA.FRASI_LETTO[quale];
    if (Array.isArray(o.elenco)) return { text: detta(radio === 'Wi-Fi' ? 'wifi' : 'bluetooth') };
    if (Array.isArray(o.nuovi)) {
      const n = o.nuovi.length;
      return { text: o.spento ? 'Bluetooth spento: niente da cercare' : `${detta('cerca')} · ${n === 0 ? 'nessuno in vista' : n === 1 ? '1 in vista' : `${n} in vista`}` };
    }
    if (typeof o.acceso === 'boolean') return { text: `${radio} ${o.acceso ? 'acceso' : 'spento'}` };
    if (typeof o.storicoCancellato === 'number' && !o.rete) return { text: o.storicoCancellato ? 'Storico delle reti cancellato' : 'Nessuno storico delle reti' };
    // Il nome di un dispositivo o di una rete lo sceglie chi l'ha configurato.
    const nome = suo(o.dispositivo || o.rete);
    const con = (cosa) => aPezzi([`${cosa} · `, nome]);
    if (o.dimenticato || o.dimenticata) return con(o.dimenticata ? 'Rete dimenticata' : 'Dimenticato');
    if (typeof o.storicoCancellato === 'number') return con(o.storicoCancellato ? 'Storico cancellato' : 'Nessuno storico');
    if (typeof o.evitata === 'boolean') return con(o.evitata ? 'Mai da solo' : 'Di nuovo anche da solo');
    if (typeof o.preferito === 'boolean') return con(o.preferito ? 'Fra i preferiti' : 'Tolto dai preferiti');
    if (o.abbinato) return con(o.collegato === true ? 'Abbinato e collegato' : 'Abbinato');
    // #2400 — un nome dato nella home (anche a un dispositivo Bluetooth, che prima finiva fra i «Collegato»).
    if (typeof o.rinominato === 'string') return o.rinominato ? aPezzi(['Rinominato · ', nome, ' → ', suo(o.rinominato)]) : con('Col nome di Filo');
    if (o.gia) return con('Già così');
    // Il sistema ha preso la richiesta ma non ha ancora confermato: la riga non promette di più.
    if (radio === 'Wi-Fi') return con(o.confermato === false ? 'Collegamento chiesto' : 'Collegato al Wi-Fi');
    if (o.collegato === null) return con('Collegamento chiesto');
    return con(o.collegato === false ? 'Scollegato' : 'Collegato');
  }
  // I nomi delle sveglie toccate li scrive il main con dentro l'etichetta del modello: ognuno nel suo riquadro.
  function nomiSveglie(list, a) {
    const l = list.map(suo).filter(Boolean);
    return l.length ? unisci(l, ', ') : [suo(a.etichetta || a.label)];
  }
  // Si raccontano SOLO col bottone: la riga ripeterebbe ciò che l'utente ha già
  // davanti. Ogni azione sta qui o in ACTIVITY_ROWS: lo pretende una sentinella.
  const SOLO_BOTTONE = ['APRI_FILE', 'NAVIGA', 'ESEGUI_COMANDO'];
  // Detto di un'azione che la regola ha fermato prima di cominciare: dove l'etichetta di sopra parla di un esito.
  const NO_LABELS = {
    ESEGUI_COMANDO: 'Comando non eseguito', DIMENTICA: 'Non dimenticato', CORREGGI_MEMORIA: 'Non corretto',
    TOGLI_CHAT: 'Conversazione non tolta', RIMETTI_CHAT: 'Conversazione non rimessa', ELIMINA_FILE: 'Non cancellato',
    TOGLI_APPUNTI: 'Cronologia degli appunti non toccata', RIMETTI_APPUNTI: 'Appunti nascosti non rimessi',
    CANCELLA_SVEGLIA: 'Non cancellata', MODIFICA_SVEGLIA: 'Non spostata',
    CANCELLA_MEMORIA: 'Memoria non cancellata', CANCELLA_ARCHIVIO: 'Archivio non svuotato',
    INVIA_FEEDBACK: 'Segnalazione non inviata',
  };
  // Partita e finita male (un comando uscito con errore, una trascrizione a metà): «non eseguito» direbbe che non è
  // nemmeno partita.
  const FALLITE_DOPO_PARTENZA = { ESEGUI_COMANDO: 'Comando non riuscito', TRASCRIVI_MEDIA: 'Trascrizione' };
  function etichettaFallita(type, partita) {
    if (partita && Object.hasOwn(FALLITE_DOPO_PARTENZA, type)) return FALLITE_DOPO_PARTENZA[type];
    return Object.hasOwn(FAILED_LABELS, type) ? FAILED_LABELS[type] : '';
  }
  // `no`: non è partita per un no (della regola di autonomia o dell'utente): «Niente da dimenticare» con le righe lì è
  // falso. La stessa scelta per il diario in diretta e per la chat riaperta.
  function etichettaNonFatta(type, { no = false, partita = false } = {}) {
    if (no) return NO_LABELS[type] || FAILED_LABELS[type] || 'Non fatto';
    return etichettaFallita(type, partita);
  }
  // Riordino e svuotamento dell'archivio chiedono col loro pannello: come chiedere lo porta `_domanda` (#530).
  const DOMANDE_PANNELLO = { PULISCI_TAB: 'riordino delle schede', CANCELLA_ARCHIVIO: 'eliminazione dall’archivio' };
  // Titolo e testo di una segnalazione, interi: al passaggio del mouse su ogni suo tasto e riga si legge cosa parte (#1635).
  function testoSegnalazione(a) {
    const S = isType(a, 'INVIA_FEEDBACK') ? segnalazione() : null;
    return S ? S.fumetto(a) : '';
  }
  // La riga di una conferma da dare e quella di un'azione non riuscita: una forma sola per il diario in diretta e per la
  // chat riaperta (#1685.5). La prima riga della domanda resta intera e va a capo: chi deve dire sì la legge prima
  // (#2935); oltre la misura di una riga d'archivio si vede tagliata, e intera si legge all'hover.
  // `domanda`: { text, parti } come il popup (o la riga salvata accanto ai suoi pezzi).
  function rigaConfermaChiesta(domanda, type) {
    const E = esito();
    const d = E.rigaDellaDomanda(domanda);
    const prima = d.riga;
    const intera = E.rigaDellaDomanda(domanda, Infinity).riga;
    // Di una segnalazione l'hover dice già titolo e testo interi (testoSegnalazione).
    const title = intera && intera !== prima && !isType({ type }, 'INVIA_FEEDBACK') ? intera : '';
    const tipo = String(type || '').toUpperCase();
    const text = `Conferma chiesta · ${prima || DOMANDE_PANNELLO[tipo] || tipo.toLowerCase()}`;
    return { icona: 'CHIESTO', text, failed: true, ...(d.parti ? { parti: ['Conferma chiesta · ', ...d.parti] } : {}), ...(title ? { title } : {}) };
  }
  // `perche`: la frase o i suoi pezzi (SN_ESITO.motivoAPezzi).
  function rigaNonRiuscita(type, { no = false, partita = false, perche = '' } = {}) {
    const p = Array.isArray(perche) ? perche : (perche ? [perche] : []);
    const cosa = etichettaNonFatta(String(type || '').toUpperCase(), { no, partita }) || 'Azione non riuscita';
    return aPezzi([cosa, ...(p.length ? [' · ', ...p] : [])], { failed: true, icona: 'AVVISO' });
  }
  // `icona` è la chiave da dare a SN_ACTION_ICONS: lo stato della riga (chiesta, fallita, fermata) o il tipo dell'azione.
  const conIcona = (r, a) => (r ? { ...r, icona: r.icona || r.tipo || String(a.type || '').toUpperCase() } : r);
  function rigaAttivita(a) {
    const r = conIcona(rigaSenzaFumetto(a), a);
    const testo = r && !r.title ? testoSegnalazione(a) : '';
    return testo ? { ...r, title: testo } : r;
  }
  // Un indirizzo fermato dal guardiano (#4500): sito e perché in una riga, l'indirizzo intero sotto il puntatore.
  const TENUTO_DA_PARTE = ['SALVA_PER_DOPO', 'BARRA_SITI'];
  const percheFermato = (a) => pulito(a._output.motivo).replace(/^(?:L'|(?:Il|Lo|La|Un|Una|Non) )/, (s) => s.toLowerCase());
  function nonFatta(a) {
    if (!global.SN_RIGHE_FERMATE && typeof require === 'function') { try { require('./righeFermate.js'); } catch (_) {} }
    const d = esito().domandaDi(a);
    const L = global.SN_ACTION_LEVELS;
    return global.SN_RIGHE_FERMATE.nonFatta(d.parti || [d.riga], L ? L.describeParts(a) : []);
  }
  // Un'azione fermata dal guardiano (#4501): cosa non ha fatto e perché. `riga`: quella salvata con la chat.
  function rigaAzioneFermata(a, type) {
    const perche = percheFermato(a);
    const riga = Array.isArray(a._output.riga) ? a._output.riga
      : [...(type === 'ESEGUI_COMANDO' ? ['Non ho eseguito il comando ', suo(corto(a.command || a.comando, 80))] : nonFatta(a) || [etichettaNonFatta(type, { no: true })]), ...(perche ? [': ', suo(perche)] : [])];
    return aPezzi(riga, { failed: true, title: pulito(a._output.motivo) });
  }
  function rigaIndirizzoFermato(a, type) {
    const url = pulito(a._output.url);
    let sito = '';
    try { sito = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { sito = ''; }
    const perche = percheFermato(a);
    return aPezzi([TENUTO_DA_PARTE.includes(type) ? 'Non ho usato un indirizzo di ' : 'Non ho aperto una pagina di ', suo(sito || url), ...(perche ? [': ', suo(perche)] : [])],
      { failed: true, ...(url ? { title: url } : {}) });
  }
  function rigaSenzaFumetto(a) {
    if (!a) return null;
    // In attesa di conferma: il bottone lo mostra la chat, ma nel diario resta
    // la traccia che Filo l'ha CHIESTO — se no un turno fatto di sola richiesta
    // di conferma non lascia nessun blocco, e alla conferma non c'è più dove
    // scrivere che è stata data.
    if (a._confirm) return rigaConfermaChiesta(a._confirm, a.type);
    const type = String(a.type || '').toUpperCase();
    // Un segreto che sarebbe uscito (#810): cosa è stato fermato e da dove veniva, frase del main.
    const fermata = a._output && a._output.blocked === 'segreto' ? String(a._output.frase || '').trim() : '';
    if (fermata) return { text: fermata.charAt(0).toUpperCase() + fermata.slice(1), tipo: 'FERMATA' };
    if (a._output && a._output.blocked === 'guardiano') return a._output.url ? rigaIndirizzoFermato(a, type) : rigaAzioneFermata(a, type);
    // Il pannello chiede con la domanda che la voce d'archivio salva: riaperta, la stessa riga (#1685.8).
    if (a._domanda) {
      const d = esito().domandaDi(a);
      return rigaConfermaChiesta({ text: d.riga, parti: d.parti }, type);
    }
    // Proposta (l'evento di calendario): il main non l'ha eseguita perché tocca
    // al bottone qui sotto, e raccontarla come fallita sarebbe falso.
    if (a._output && a._output.proposta) {
      const fn = ACTIVITY_ROWS[type];
      return fn ? fn(a) : { text: `Proposto · ${type.toLowerCase().replace(/_/g, ' ')}` };
    }
    // Non riuscita: la riga lo DICE, invece di raccontare un successo che non
    // c'è stato (un documento inesistente diceva «Leggo il documento…»).
    if (a._executed === false) {
      return rigaNonRiuscita(type, { no: rifiutataDallaRegola(a), partita: global.SN_ESITO.partita(a), perche: global.SN_ESITO.motivoAPezzi(a) });
    }
    const fn = ACTIVITY_ROWS[type];
    if (fn) return fn(a);
    // La lezione imparata dopo il turno non è un'azione del modello: è la sua riga con la × (rigaLezioneImparata).
    if (SOLO_BOTTONE.includes(type) || type === 'LEZIONE_IMPARATA') return null;
    // Rete di sicurezza per un'azione che la tabella non copre: una riga
    // generica invece del silenzio, e mai il nome interno dell'azione.
    if (a._traccia || a._executed) return { text: 'Azione eseguita' };
    return null;
  }
  // «Leggo la pagina: <titolo>». Il titolo lo scrive il sito: una riga sola e corta, e senza titolo si nomina il sito.
  // Il titolo se lo scrive il sito, quindi da solo non dice dove è andato Filo: accanto il sito, e se la pagina era
  // la scheda dell'utente (dentro il suo accesso) lo si dice. L'indirizzo intero sta sotto il puntatore.
  // Il sito lo dice Filo, che sa dove è andato: nel riquadro va solo il titolo.
  function pezziLetturaPagina(a) {
    const o = (a && a._output) || {};
    let titolo = String(o.titolo || '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    if (titolo.length > 60) titolo = `${titolo.slice(0, 57)}…`;
    let sito = '';
    try { sito = new URL(o.url || a.url || '').hostname.replace(/^www\./, ''); } catch (_) { sito = ''; }
    const seguito = Number(o.da || a.da || 0) > 0;
    const c = o.commenti && typeof o.commenti === 'object' ? o.commenti : null;
    const verbo = c || a.commenti === true ? 'Leggo i commenti' : seguito ? 'Leggo il seguito della pagina' : 'Leggo la pagina';
    const dopo = [suo(titolo), sito !== titolo ? sito : '',
      c && c.raccolti ? (c.raccolti === 1 ? '1 commento' : `${cifra(c.raccolti)} commenti`) : !c && o.fonte === 'scheda' ? 'dalla tua scheda' : ''].filter(Boolean);
    return dopo.length ? [`${verbo}: `, ...unisci(dopo, ' · ')] : [verbo];
  }
  const rigaLetturaPagina = (a) => piatto(pezziLetturaPagina(a));
  function indirizzoLetto(a) {
    const o = (a && a._output) || {};
    return String(o.url || (a && a.url) || '').slice(0, 300);
  }
  // Il main ha detto no prima di toccare niente (#530): l'azione non è partita, e il diario non la racconta come fatta.
  function rifiutataDallaRegola(a) {
    return !!(a && a._output && a._output.no);
  }
  function sceltaContatori(a) {
    return isType(a, 'ONBOARDING') && a._executed !== false && !!a._output && a._output.sceltaContatori === true;
  }

  // #1188, #1589 — nell'intervista Filo mostra i livelli di autonomia o di privacy e l'utente sceglie: la scelta la
  // disegna l'accoglienza.
  function sceltaAutonomia(a) {
    return isType(a, 'ONBOARDING') && a._executed !== false && !!a._output
      && (a._output.sceltaAutonomia === true || a._output.sceltaPrivacy === true);
  }

  // «Cercato fra i documenti · bolletta luce marzo · 8 trovati»: dice anche quando la ricerca è stata fermata.
  function pezziRicercaDocumenti(a) {
    const o = (a && a._output) || {};
    const q = String((a && (a.cosa || a.query)) || o.cercato || '').trim();
    const breve = suo(q.length > 60 ? `${q.slice(0, 59)}…` : q);
    if (o.cartellaMancante) return ['Cartella non trovata · ', suo(o.cartellaMancante)];
    if (o.cartellaDiRete) return ['Cartella su un altro computer · ', suo(o.cartellaDiRete)];
    const n = Array.isArray(o.risultati) ? o.risultati.length : null;
    const quanti = n == null ? '' : (n ? ` · ${n === 1 ? 'uno trovato' : `${n} trovati`}` : ' · nessuno trovato');
    return ['Cercato fra i documenti', ...(breve ? [' · ', breve] : []), `${quanti}${o.fermata ? ' · fermata da te' : ''}`];
  }
  const testoRicercaDocumenti = (a) => piatto(pezziRicercaDocumenti(a));

  function pezziRicercaSalvate(a) {
    const o = (a && a._output) || {};
    const q = pulito(a && (a.cerca || a.query)) || pulito(o.cercato);
    const breve = suo(q.length > 60 ? `${q.slice(0, 59)}…` : q);
    const n = Number.isInteger(o.trovate) ? o.trovate : (Array.isArray(o.pagine) ? o.pagine.length : null);
    const quante = n == null ? '' : (n ? ` · ${n === 1 ? 'una trovata' : `${n} trovate`}` : ' · nessuna trovata');
    return [o.tolte ? 'Cercato fra le pagine tolte di recente' : 'Cercato fra le pagine salvate', ...(breve ? [' · ', breve] : []), quante];
  }
  const testoRicercaSalvate = (a) => piatto(pezziRicercaSalvate(a));

  function testoRinominati(o) {
    const n = o && Array.isArray(o.rinominati) ? o.rinominati.length : 0;
    const no = o && Array.isArray(o.falliti) ? o.falliti.length : 0;
    const quanti = n === 1 ? 'Rinominato un file' : `Rinominati ${n} file`;
    return no ? `${quanti} · ${no} non riusciti` : quanti;
  }
  // #1909 — i nomi vengono dal disco: entrano solo come testo.
  function pezziEliminati(o) {
    const fatti = o && Array.isArray(o.eliminati) ? o.eliminati.map(pulito) : [];
    const no = o && Array.isArray(o.falliti) ? o.falliti.length : 0;
    const per = !!(o && o.perSempre);
    const quanti = fatti.length === 1
      ? [`${per ? 'Cancellato per sempre' : 'Nel cestino'} `, fra(fatti[0]) || '«»']
      : [`${per ? 'Cancellati per sempre' : 'Nel cestino'} ${fatti.length} elementi`];
    return no ? [...quanti, ` · ${no} non riusciti`] : quanti;
  }
  const testoEliminati = (o) => piatto(pezziEliminati(o));
  function pezziRimessi(o) {
    const fatti = o && Array.isArray(o.rimessi) ? o.rimessi : [];
    const no = o && Array.isArray(o.falliti) ? o.falliti.length : 0;
    const uno = fatti.length === 1 ? fatti[0] : null;
    const quanti = uno
      ? ['Rimesso al suo posto ', fra(pulito(uno.cambiato || uno.nome)) || '«»', ...(uno.cambiato ? [' col nome ', fra(pulito(uno.nome))] : [])]
      : [`Rimessi al loro posto ${fatti.length} elementi`];
    return no ? [...quanti, ` · ${no} non riusciti`] : quanti;
  }

  // Le azioni che in diretta sono solo il loro bottone: nella chat riaperta (#1294) una riga al passato con la cosa vera.
  const DOPO_IL_BOTTONE = {
    NAVIGA: (a) => {
      const u = suo(a.url || a.href || a.link || a.indirizzo);
      return u ? aPezzi(['Aperta · ', u]) : { text: 'Pagina aperta' };
    },
    APRI_FILE: (a) => {
      const f = suo(pulito(a.percorso || a.path).split(/[\\/]/).pop());
      return f ? aPezzi(['File mostrato · ', f]) : { text: 'File mostrato' };
    },
    ESEGUI_COMANDO: (a) => {
      const c = pulito(a.comando ?? a.command ?? a.cmd);
      // Intero: la misura della riga d'archivio (SN_ESITO) lo accorcia, coi suoi pezzi, solo oltre una riga lunga (#2935).
      return aPezzi(['Comando eseguito', ...(c ? [' · ', suo(c)] : [])]);
    },
    LEZIONE_IMPARATA: (a) => rigaLezioneImparata(a),
  };
  // #592.5 — un ricordo che Filo ha scritto, corretto o dimenticato (D101): la riga col testo intero, nel suo riquadro
  // perché lo ha scritto un modello. I suoi gesti li disegna la home (dashboard-attivita-ricordi.js).
  function lezioneImparata(a) {
    const r = a && a._output && a._output.imparato;
    return isType(a, 'LEZIONE_IMPARATA') && a._executed !== false && !!r && typeof r.text === 'string' && !!r.text.trim();
  }
  function rigaLezioneImparata(a) {
    if (!lezioneImparata(a)) return null;
    const o = a._output;
    const testo = suo(o.imparato.text);
    const com = { icona: 'LEZIONE_IMPARATA' };
    // Fermato dal guardiano (#4500): la riga chiusa non ne ripete il testo, che può averlo dettato una pagina.
    if (o.stato === 'bloccato') { const f = fraseRicordoFermo(o.mossa); return aPezzi([f[0].toUpperCase() + f.slice(1)], com); }
    const cosi = o.mossa === 'correggi' && o.prima ? [testo, ' (prima: ', suo(o.prima), ')'] : [testo];
    if (o.stato === 'attesa') return aPezzi(['Da controllare: ', ...(o.mossa === 'dimentica' ? ['dimenticare '] : []), ...cosi], com);
    if (o.tolta === 'si' && o.mossa === 'correggi') return aPezzi(['Ho rimesso com\'era: ', suo(o.prima)], com);
    if (o.tolta === 'si' && o.mossa === 'dimentica') return aPezzi(['Lo ricordo di nuovo: ', testo], com);
    if (o.mossa === 'correggi') return aPezzi(['Ho corretto: ', ...cosi], com);
    if (o.mossa === 'dimentica') return aPezzi(['Ho dimenticato: ', testo], com);
    // 'tardi': unita ad altro da un riordino che non ne teneva il testo; si toglie dal quaderno, che la riga apre.
    return aPezzi([o.tolta === 'si' ? 'Non lo ricordo più: ' : o.tolta === 'tardi' ? `${LEZIONE_UNITA}: ` : 'Ho imparato: ', testo], com);
  }
  // Quello che di un ricordo fermato sa anche il modello, che lo legge al posto del testo.
  const fraseRicordoFermo = (mossa) => (mossa === 'correggi' || mossa === 'dimentica' ? 'un ricordo non è stato cambiato' : 'un ricordo non è stato salvato');
  // Le righe salvate prima di #4500 non hanno un nome loro.
  const idRicordo = (o) => (o && (o.id || (o.imparato ? `${o.imparato.ts}|${o.imparato.text}` : ''))) || '';
  const fermataDalGuardiano = (a) => !!(a && a._executed === false && a._output && a._output.blocked === 'guardiano');
  // Le fermate di una risposta che valgono ancora: se la stessa azione poi è partita, o è chiesta qui sotto, la riga mentirebbe.
  function fermateRimaste(azioni) {
    const l = (Array.isArray(azioni) ? azioni : []).filter(Boolean);
    const firma = (a) => (global.SN_ACTION_LEVELS ? global.SN_ACTION_LEVELS.firmaModifica(a) : '');
    const poi = new Set(l.filter((a) => !fermataDalGuardiano(a) && (a._executed === true || a._confirm)).map(firma));
    const viste = new Set();
    return l.filter((a) => {
      if (!fermataDalGuardiano(a)) return false;
      if (a._output.url || a._output.riga) return true;
      const f = firma(a);
      if (poi.has(f) || viste.has(f)) return false;
      viste.add(f);
      return true;
    });
  }
  // Vale anche per «Mi ricorderò» del benvenuto: la riga può stare nel profilo o nelle preferenze, e non si nomina.
  const LEZIONE_UNITA = 'L\'ho già unito ad altro che so di te, si toglie dal quaderno delle memorie';
  function rigaArchivio(a) {
    const r = rigaAttivita(a);
    if (r) return r;
    const fn = a && DOPO_IL_BOTTONE[String(a.type || '').toUpperCase()];
    return fn ? conIcona(fn(a), a) : null;
  }

  // ── Cosa resta da cliccare sotto la risposta (#1685.5) ─────────────────────
  // La scelta è una sola, per la risposta in diretta e per la chat riaperta: così un tipo nuovo non resta indietro. I
  // bottoni li disegna la home (dashboard-attivita-bottoni.js). Sentinella: tests/unit/bottoniRiaperti.test.mjs.
  // Aspetta una risposta dell'utente, da un popup o dal pannello dell'azione: non è un'azione fallita, e il suo bottone resta.
  const aspettaUtente = (a) => !!(a && (a._confirm || a._domanda));
  // Riga e bottone che porta altrove: l'editor dell'appunto, il controllo della tinta esatta, i nomi di prima, la bozza
  // da rileggere. Senza questa voce la riga si mangia il bottone e la funzione sparisce dalla chat.
  const ROW_AND_BUTTON = ['SALVA_APPUNTO', 'IMPOSTA_ESTETICA', 'RINOMINA_FILE', 'POSTA_BOZZA'];
  // Lo stile proposto nell'intervista di benvenuto si imposta senza riquadro (#592.2): una riga col suo Annulla.
  function stileAccoglienza(a) {
    const o = a && a._output;
    return isType(a, 'IMPOSTA_PREFERENZA') && a._executed !== false && !!o && typeof o.stile === 'string' && !!o.stile.trim();
  }
  // #1297 — quello che Filo si scrive in memoria (nel benvenuto e, dal #1565, in ogni chat): la stessa riga dello stile.
  function lezioneAccoglienza(a) {
    const r = a && a._output && a._output.ricordo;
    return isType(a, 'SALVA_LEZIONE') && a._executed !== false && !!r && typeof r.text === 'string' && !!r.text.trim();
  }
  // Una pagina fermata dalla lista dei siti bloccati: la chat le tiene il suo «Apri comunque» (#590).
  function apribileComunque(a) {
    const o = a && a._output;
    return isType(a, 'NAVIGA') && a._executed === false && !!o && o.blocked === 'site' && /^https?:\/\//i.test(String(o.url || ''));
  }
  // #874 — un comando del sistema fermato da un permesso che manca: il tasto apre il posto delle impostazioni.
  function permessoDaConcedere(a) {
    const o = a && a._output;
    return ['VOLUME', 'BLUETOOTH', 'WIFI', 'BATTERIA', 'VEDI_SCHERMO', 'ORDINA_DESKTOP'].some((t) => isType(a, t)) && a._executed === false
      && !!o && typeof o.apri === 'string' && !!o.apri;
  }
  // #845 — le pagine salvate che la risposta nomina.
  function salvateDaMostrare(a) {
    const o = a && a._output;
    if (!isType(a, 'CERCA_SALVATE') || a._executed === false || !o || !Array.isArray(o.pagine) || !Array.isArray(o.nominate)) return [];
    return o.nominate.map((id) => o.pagine.find((p) => p && p.id === id)).filter((p) => p && /^https?:\/\//i.test(String(p.url || '')));
  }
  // Riga e bottone insieme anche quando lo decide l'esito: il comando non partito, l'evento da aggiungere, la home già qui.
  function rigaEBottone(a) {
    const type = String((a && a.type) || '').toUpperCase();
    const o = a && a._output;
    if (ROW_AND_BUTTON.includes(type) && a._executed !== false) return true;
    if (type === 'ESEGUI_COMANDO' && o && o.blocked) return true;
    if (type === 'COMANDO_FINESTRA' && o && o.already) return true;
    // #845.1 — una pagina tolta a parole ha il suo «Annulla», come «Rimuovi» nella lista.
    if (type === 'TOGLI_SALVATA' && o && o.tolta && a._executed !== false) return true;
    // #1909.2 — «Rimetti» accanto a ciò che è andato nel cestino.
    if (type === 'ELIMINA_FILE' && o && Array.isArray(o.cestinati) && o.cestinati.length && a._executed !== false) return true;
    // Una scheda riaperta la cui pagina non c'è più (#884): sotto resta il riassunto salvato.
    if (type === 'RIAPRI_SCHEDA' && o && (o.nonRaggiungibile || o.tagliato)) return true;
    // Ciò che Filo lascia finire all'utente (l'evento): senza il bottone non si raggiunge.
    return !!(o && o.proposta);
  }
  // `anche`: ha la riga nel diario E il bottone sotto la risposta.
  function rigaEBottoneInsieme(a) {
    return aspettaUtente(a) || rigaEBottone(a) || apribileComunque(a) || permessoDaConcedere(a) || stileAccoglienza(a)
      || lezioneAccoglienza(a) || sceltaAutonomia(a) || sceltaContatori(a) || salvateDaMostrare(a).length > 0;
  }
  // Un'azione senza niente da cliccare (`_traccia`) o non riuscita non diventa mai un bottone: un chip che al clic non fa
  // niente è un vicolo cieco. Una in attesa di conferma non è «fallita»: il suo bottone è tutto il punto.
  function nienteDaCliccare(a) {
    const anche = rigaEBottoneInsieme(a);
    return !aspettaUtente(a) && !apribileComunque(a) && !permessoDaConcedere(a) && !rigaEBottone(a)
      && ((a._traccia && !anche) || a._executed === false);
  }
  // L'esito di un comando partito davvero: nel diario sta il suo riquadro, sotto la risposta niente.
  function esitoDiComando(a) {
    return isType(a, 'ESEGUI_COMANDO') && !a._confirm && !!a._output && !a._output.blocked && !rifiutataDallaRegola(a);
  }
  // Lascia un bottone sotto la risposta della home, che ha il diario: chi ha una riga lo tiene solo se è dei due.
  function bottoneSotto(a) {
    if (!a || !a.type) return false;
    if (!rigaEBottoneInsieme(a) && (rigaAttivita(a) || esitoDiComando(a))) return false;
    return !nienteDaCliccare(a);
  }

  global.SN_RIGHE_ATTIVITA = {
    riga: rigaAttivita, rigaArchivio, contoCancellazione, proveSenzaEffetto, fraseDiOggi, testoSegnalazione, pulito, FAILED_LABELS, etichettaFallita, etichettaNonFatta, NO_LABELS, SOLO_BOTTONE, DOMANDE_PANNELLO, rigaLetturaPagina, indirizzoLetto,
    rifiutataDallaRegola, sceltaContatori, sceltaAutonomia, testoRicercaDocumenti, testoRicercaSalvate, testoRinominati, testoEliminati,
    rigaConfermaChiesta, rigaNonRiuscita, LEZIONE_UNITA, fraseRicordoFermo, idRicordo, fermataDalGuardiano, fermateRimaste,
    aspettaUtente, stileAccoglienza, lezioneAccoglienza, lezioneImparata, rigaLezioneImparata, apribileComunque, permessoDaConcedere, salvateDaMostrare, rigaEBottone,
    rigaEBottoneInsieme, nienteDaCliccare, esitoDiComando, bottoneSotto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
