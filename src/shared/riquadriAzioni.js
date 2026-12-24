// I riquadri di conferma per tipo d'azione (#1908, D-122), nati da actionLevels.js: ogni voce riempie un modello fisso di
// SN_RIQUADRO coi campi che scrive il main (`_file`, `_righe`, `_titolo`…), mai coi testi del modello della conversazione.
// Un tipo senza voce qui ha il riquadro della sua descrizione (SN_RIQUADRO.daParti). Prove: tests/unit/riquadroConferma.test.mjs.

(function (global) {
  'use strict';

  const carica = (nome, file) => {
    if (!global[nome] && typeof require === 'function') { try { require(file); } catch (_) {} }
    return global[nome];
  };
  const riq = () => carica('SN_RIQUADRO', './riquadroConferma.js');
  const maiuscola = (s) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : '');
  const comandoDi = (a) => String((a && (a.comando ?? a.command ?? a.cmd)) ?? '').trim();

  // `dip`: le regole del registro che un riquadro legge (chi cancella per sempre, il conto, il costo di un comando).
  function crea(dip) {
    const RIQUADRI = {
      ELIMINA_FILE: (a) => {
        const r = riq().file({ voci: Array.isArray(a._file) ? a._file : [], perSempre: dip.perSempre(a) });
        const saltati = Array.isArray(a._saltati) ? a._saltati : [];
        if (saltati.length) r.fatti.push('Restano dove sono:', ...saltati.map((x) => riq().inRiga([{ citazione: dip.nomeLeggibile(x && x.nome) }, `: ${dip.nomeLeggibile(x && x.perche)}`])));
        if (a._oltre > 0) r.fatti.push(`Ne restano altri ${Number(a._oltre)}: si cancellano dopo questi`);
        return r;
      },
      CANCELLA_ARCHIVIO: (a) => riq().archivio({ tutto: a.tutto === true, query: a.query || a.testo || '', quante: Number.isInteger(a._n) ? a._n : null }),
      PULISCI_TAB: () => riq().riordino(),
      CANCELLA_PAGINE: (a) => riq().pagine({ conto: dip.contoCancellazione(a._n, a._schede), periodo: dip.periodoDetto(a), sito: String(a._sito || a.sito || '').trim() }),
      CANCELLA_MEMORIA: () => riq().memoria(),
      DIMENTICA: (a) => (dip.perSempre(a) ? riq().righeMemoria({ righe: Array.isArray(a._righe) ? a._righe : [], altro: a._larga === 'altro' }) : null),
      TOGLI_CHAT: (a) => (dip.perSempre(a) ? riq().conversazione({
        titolo: a._titolo, messaggi: Number.isInteger(a._messaggi) ? a._messaggi : null, dal: a._dal, al: a._al, resta: dip.perCancellare(a).resta,
      }) : null),
      IMPOSTA_PREFERENZA: (a, ctx) => {
        const at = (ctx && ctx.impostazioni) || null;
        const built = dip.prefBuilt(a, at);
        if (!built || built.rifiuto || !built.allenta) return null;
        const setter = global.SN_PREF.setterDellaChiave(a.chiave ?? a.key ?? a.nome ?? a.name ?? a.preferenza);
        const percorso = setter && Array.isArray(setter.scrive) ? String(setter.scrive[0] || '') : '';
        return carica('SN_RIQUADRO_PREFERENZE', './riquadroPreferenze.js').perCambio({ percorso, built, at, storia: a._storia || null });
      },
      // Il valore del cambio può averlo scritto il modello: nella frase sta fra «» (#2648.1).
      ANNULLA_CAMBIO: (a) => {
        const f = dip.fraseDelCambio(a);
        return riq().generico({
          // La frase è il cambio fatto allora (spento → attivo): senza «da disfare» si legge come quello che succede adesso.
          titolo: 'Rimettere com\'era ', dato: 'il cambio', fatti: f ? [`Il cambio da disfare: ${riq().inRiga(f)}`] : [],
          parole: 'rimetti cambio', ok: 'Rimetti com\'era', annulla: 'Lascia così',
        });
      },
      PULSANTE_PREFERENZE: (a) => {
        if (dip.pulsante(a) !== 'ripristina_tutto') return null;
        return riq().generico({
          titolo: 'Rimettere tutte le ', dato: 'impostazioni', dopo: ' di serie?',
          fatti: [...dip.frasiRipristino(a).map((x) => riq().inRiga([{ citazione: x }])),
            'Restano le chiavi API, i proxy, la chiave del controllo dei siti pericolosi, il registro dei modelli e l\'autonomia di Filo',
            'Si rimette com\'era con «annulla» sul segno accanto al tuo messaggio'],
          parole: 'ripristina impostazioni', ok: 'Ripristina', annulla: 'Lascia così',
        });
      },
      INVIA_FEEDBACK: (a) => {
        const { titolo, testo } = dip.campiSegnalazione(a);
        return riq().generico({
          titolo: 'Mandare questa ', dato: 'segnalazione', dopo: ' agli sviluppatori di Filo?', fatti: ['Parte a tuo nome', titolo ? riq().inRiga(['Titolo: ', { citazione: titolo }]) : ''],
          testo, parole: 'manda segnalazione', ok: 'Manda', cosa: 'questo invio',
        });
      },
      SALVA_LEZIONE: (a) => {
        const l = dip.lezione(a);
        if (!l.testo || l.rifiuto) return null;
        return riq().generico({
          titolo: 'Ricordare questa ', dato: 'cosa', dopo: ' in ogni conversazione?', fatti: [dip.rischioLezione],
          testo: l.testo, parole: 'ricorda cosa', ok: 'Ricorda', annulla: 'Non ricordare', cosa: 'di ricordarla',
        });
      },
      // Un acquisto: lo scontrino a cinque righe del motore (src/shared/agirePagina.js), e il sito a cui vanno i soldi.
      CLICCA: (a) => {
        const b = (a && a._bersaglio) || {};
        if (b.genere !== 'acquisto') return null;
        const sito = String(b.sito || '').trim();
        return riq().generico({
          titolo: sito ? 'Comprare su ' : 'Comprare da ', dato: sito || 'questo sito', parole: `compra su ${sito || 'questo sito'}`, ok: 'Compra', annulla: 'Non comprare', cosa: 'questo acquisto',
          fatti: [...dip.righeScontrino(a._scontrino), b.etichetta ? `Filo preme «${b.etichetta}»` : '', 'Il sito riceve l\'ordine e il pagamento: non si annulla da Filo'],
        });
      },
      // #781: il gesto di livello 3 in un'altra applicazione vuole le parole; il dato è il nome del controllo o il tasto.
      USA_COMPUTER: (a) => dip.riquadroAltraApp().riquadro(a, riq()),
      ESEGUI_COMANDO: (a, ctx) => {
        const comando = comandoDi(a);
        const d = dip.dettaglioComando(a);
        // La cartella come nel testo della conferma (#1317): fra virgolette e su una riga, o niente.
        const cartella = dip.cartellaInFrase(a._cwd);
        let cancella = null;
        if (dip.cancellaColComando(a)) {
          // I fatti dal disco li scrive il main (fattiDelDisco.js); senza, restano i nomi che dice il comando.
          const nomi = () => {
            const b = global.SN_CMD_CLASSIFY.bersagliCancellati(comando, a._perimetro);
            return { voci: b.bersagli.map(({ nome, jolly }) => ({ nome, ...(jolly ? { cartella: jolly.cartella, jolly: true } : {}) })), altri: 0, completo: b.completo };
          };
          cancella = a._cancella || nomi();
        }
        const autore = (f) => (String(f.autore).startsWith('file:') ? { file: String(f.autore).slice(5) } : { nome: f.autore });
        const chi = destinatarioDi(a);
        return riq().comando({
          comando, cartella: cartella ? cartella.citazione : '', tipo: d.tipo, motivo: maiuscola(d.motivo || ''), avvertenza: maiuscola(dip.percheDellaRete(a)),
          digita: !!(ctx && ctx.digita), cancella, ingressi: a._ingressi || d.ingressi, fiducia: d.fiducia.map(autore), esce: d.esce, delicati: d.delicati, cestino: d.cestino,
          installati: d.installati, lanciati: d.lanciati, clonati: d.clonati, admin: d.admin, sito: chi.verso, perimetro: a._perimetro,
          pezzo: dip.pezzoIgnoto(a), ignotoForte: !!dip.avvisoDelComando(a), conSpiega: !!(ctx && ctx.spiega),
        });
      },
    };

    // Chi riceve quello che esce, per ogni tipo che dichiara una `uscita`: { verso } un sito, { aChi } a parole. Un
    // campo che il modello può scrivere in più non decide mai: conta dove l'azione manda davvero.
    const alSito = (a) => {
      const s = dip.indirizzoDi(a);
      try { return { verso: new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `http://${s}`).hostname.replace(/^www\./, '') }; } catch (_) { return { verso: '' }; }
    };
    const alMotore = () => ({ verso: '', aChi: 'al motore di ricerca' });
    const DESTINATARI = {
      INVIA_FEEDBACK: () => ({ verso: '', aChi: 'agli sviluppatori di Filo' }),
      CERCA_WEB: alMotore,
      IMMAGINI_WEB: alMotore,
      NAVIGA: alSito,
      LEGGI_PAGINA: alSito,
      TRASCRIVI_MEDIA: alSito,
      RITAGLIA_VIDEO: alSito,
      SALVA_PER_DOPO: alSito,
      SCRIVI_NELLA_PAGINA: (a) => {
        const sito = String((a._bersaglio && a._bersaglio.sito) || '').trim();
        return sito ? { verso: sito } : { verso: '', aChi: 'a una pagina aperta' };
      },
      USA_COMPUTER: (a) => {
        const app = a._altraApp && String(a._altraApp.applicazione || '').trim();
        return { verso: '', aChi: app ? `a ${app}` : 'a un\'altra applicazione' };
      },
      ESEGUI_COMANDO: (a) => {
        const C = global.SN_CMD_CLASSIFY;
        const d = C && C.destinatarioDelComando ? C.destinatarioDelComando(comandoDi(a), a._perimetro) : { sito: '', certo: false };
        return d.certo && d.sito ? { verso: d.sito } : { verso: '', aChi: 'a un altro computer' };
      },
    };
    function destinatarioDi(a) {
      const f = DESTINATARI[String((a && a.type) || '').toUpperCase()];
      try { return (f && f(a)) || { verso: '' }; } catch (_) { return { verso: '' }; }
    }

    function segreto(a, ctx) {
      const tipo = String(a.type || '').toUpperCase();
      const chi = destinatarioDi(a);
      if (tipo !== 'ESEGUI_COMANDO') {
        const campo = tipo === 'SCRIVI_NELLA_PAGINA' && a._bersaglio && a._bersaglio.etichetta ? `Nel campo «${String(a._bersaglio.etichetta).trim()}»` : '';
        return riq().segreto({ tipo: ctx.segreto, ...chi, fatti: [campo], testo: dip.uscitaDi(a) });
      }
      const r = riq().segreto({ tipo: ctx.segreto, ...chi, comando: comandoDi(a) });
      // Il segreto non è il solo danno: quello che il comando fa in più si dice, e il comando resta in vista.
      if (dip.dettaglioComando(a).costo < 4 && !dip.cancellaColComando(a)) return r;
      const altro = RIQUADRI.ESEGUI_COMANDO(a, { ...ctx, segreto: '' });
      if (!altro || !altro.titolo) return r;
      const domanda = altro.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('').replace(/\?$/, '');
      return { ...r, fatti: [...r.fatti, `Lo stesso comando fa anche questo: ${domanda.charAt(0).toLowerCase()}${domanda.slice(1)}`, ...altro.fatti], comandoAperto: true };
    }

    // `ctx`: { impostazioni, digita, spiega, segreto (il tipo che esce, da `ingressi`) }. null = il tipo non ha un modello suo.
    function riquadroFor(action, ctx = {}) {
      if (!action || typeof action !== 'object' || !riq()) return null;
      try {
        if (ctx.segreto) return segreto(action, ctx);
        const f = RIQUADRI[String(action.type || '').toUpperCase()];
        return f ? f(action, ctx) || null : null;
      } catch (e) {
        console.warn('[Filo] riquadro di conferma non riuscito', action.type, e);
        return null;
      }
    }
    return { riquadroFor, destinatarioDi, tipiConDestinatario: Object.freeze(Object.keys(DESTINATARI)) };
  }

  global.SN_RIQUADRI_AZIONI = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : self);
