// Le azioni sui file e sui documenti nel registro delle azioni (actionLevels.js): aprire, rinominare, cancellare, leggere
// e cercare.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');  const { cit, elenco, cartellaFotoFuori } = global.SN_LIVELLI_COMUNI;
  // Perché la cartella di CERCA_DOCUMENTI esce dal perimetro ('' se ci sta, o se si cerca nelle cartelle di sempre).
  // Si misura la cartella che la ricerca leggerà: `_cartella` la risolve il main come la risolve l'indice ('' = una di
  // serie o nessuna); senza, il nome pulito come lo pulisce lui (#1499).
  function cartellaDocumentiFuori(a) {
    const C = global.SN_CMD_CLASSIFY;
    const pulisci = C && C.pulisciPercorso ? C.pulisciPercorso : (v) => String(v || '').trim();
    const c = pulisci(a && a.cartella);
    if (!c) return '';
    if (!C || !C.fuoriPerimetro) return 'non si sa dove legge';
    if (typeof a._cartella === 'string') return a._cartella ? C.fuoriPerimetro(a._cartella, a._perimetro) : '';
    if (/^(documenti|documents|download|downloads|scaricati|scrivania|desktop)$/i.test(c)) return '';
    return C.fuoriPerimetro(c, a && a._perimetro);
  }

  // Perché LEGGI_DOCUMENTO esce dal perimetro di lettura ('' se ci sta). Senza
  // classificatore non si sa: si chiede.
  function documentoFuori(a) {
    const C = global.SN_CMD_CLASSIFY;
    if (!C || !C.fuoriPerimetro) return 'non si sa dove legge';
    const p = a && (a.percorso ?? a.path ?? a.file ?? a.documento ?? a.nome);
    return C.fuoriPerimetro(p, a && a._perimetro);
  }

  function nomeLeggibile(n) {
    const N = global.SN_NOMI_FILE;
    const s = N ? N.nomeVisibile(n) : String(n == null ? '' : n).replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '');
    return s.trim();
  }
  function elencoRinomine(a) {
    const proposte = Array.isArray(a && a._proposte) ? a._proposte : [];
    const saltati = Array.isArray(a && a._saltati) ? a._saltati : [];
    const n = proposte.length;
    // I nomi li scelgono chi ha salvato il file e il modello: stanno nell'elenco, una voce per file.
    const t = [`${n === 1 ? 'Rinominare questo file' : `Rinominare questi ${n} file`}:\n`,
      elenco(proposte.map((p) => `«${nomeLeggibile(p && p.prima)}» → «${nomeLeggibile(p && p.nome)}»`))];
    if (saltati.length) {
      t.push('\n\nRestano come sono:\n', elenco(saltati.map((x) => `«${nomeLeggibile(x && x.nome)}»: ${nomeLeggibile(x && x.perche)}`)));
    }
    if (a && a._oltre > 0) t.push(`\n\nNe restano altri ${Number(a._oltre)}: chiedimelo di nuovo dopo questi.`);
    t.push('\n\nL\'estensione non cambia e nessun file viene sovrascritto. Dopo puoi rimettere i nomi di prima con «Annulla».');
    return t;
  }

  const perSempre = (a) => !!(a && a.per_sempre === true);
  // Nomi e cartelle vengono dal disco: stanno nei riquadri, una voce per elemento.
  function descriviEliminazione(a) {
    const file = (Array.isArray(a && a._file) ? a._file : []).filter((f) => f && f.nome);
    const saltati = Array.isArray(a && a._saltati) ? a._saltati : [];
    const per = perSempre(a);
    const quanti = (f) => (f.dentro > 0 ? `con ${f.oltre ? 'più di ' : ''}${f.dentro} ${f.dentro === 1 ? 'elemento' : 'elementi'} dentro` : 'vuota');
    const verbo = per ? 'Cancellare per sempre' : 'Spostare nel cestino';
    let t;
    if (!file.length) t = [per ? 'Cancellare per sempre dei file' : 'Spostare dei file nel cestino'];
    else if (file.length === 1) {
      const f = file[0];
      t = [`${verbo} ${f.tipo === 'cartella' ? `questa cartella, ${quanti(f)}` : 'questo file'}:\n`, cit(nomeLeggibile(f.nome)),
        ...(f.cartella ? ['\nNella cartella:\n', cit(f.cartella, true)] : [])];
    } else {
      t = [`${verbo} questi ${file.length} elementi:\n`,
        elenco(file.map((f) => `${f.percorso || nomeLeggibile(f.nome)}${f.tipo === 'cartella' ? ` (cartella ${quanti(f)})` : ''}`))];
    }
    if (saltati.length) {
      t.push('\n\nRestano dove sono:\n', elenco(saltati.map((x) => `«${nomeLeggibile(x && x.nome)}»: ${nomeLeggibile(x && x.perche)}`)));
    }
    if (a && a._oltre > 0) t.push(`\n\nNe restano altri ${Number(a._oltre)}: chiedimelo di nuovo dopo questi.`);
    const uno = file.length <= 1;
    const cartella = uno && file.length === 1 && file[0].tipo === 'cartella';
    let dopo = 'Li ritrovi nel cestino, se vuoi rimetterli al loro posto.';
    if (uno) dopo = cartella ? 'La ritrovi nel cestino, se vuoi rimetterla al suo posto.' : 'Lo ritrovi nel cestino, se vuoi rimetterlo al suo posto.';
    t.push(per
      ? `\n\nNon ${uno ? 'passa' : 'passano'} dal cestino: non si ${uno ? 'potrà' : 'potranno'} più recuperare.`
      : `\n\n${dopo}`);
    return t;
  }

  const FUORI = 'Te lo chiedo perché tocca cartelle fuori dalla tua cartella personale.';
  // `_verso.altre`: le cartelle col nome simile a quella scelta. Chi dice sì vede anche che non erano una sola.
  function descriviSpostamento(a) {
    const file = (Array.isArray(a && a._file) ? a._file : []).filter((f) => f && f.nome);
    const saltati = Array.isArray(a && a._saltati) ? a._saltati : [];
    const v = (a && a._verso) || {};
    const verbo = a && a.copia === true ? 'Copiare' : 'Spostare';
    const nome = (f) => `${nomeLeggibile(f.nome)}${f.tipo === 'cartella' ? ' (cartella)' : ''}`;
    if (!file.length) return `${verbo} dei file in un'altra cartella`;
    const t = file.length === 1 ? [`${verbo}:\n`, cit(nome(file[0]))] : [`${verbo} questi ${file.length} elementi:\n`, elenco(file.map(nome))];
    t.push('\nNella cartella:\n', cit(v.p, true));
    if (Array.isArray(v.altre) && v.altre.length) t.push('\nAltre hanno un nome simile, e non le tocco:\n', elenco(v.altre.map((x) => String((x && x.p) || ''))));
    if (saltati.length) t.push('\n\nRestano dove sono:\n', elenco(saltati.map((x) => `«${nomeLeggibile(x && x.nome)}»: ${nomeLeggibile(x && x.perche)}`)));
    if (a._oltre > 0) t.push(`\n\nNe restano altri ${Number(a._oltre)}: chiedimelo di nuovo dopo questi.`);
    t.push('\n\nNiente viene sovrascritto: se un nome c\'è già, il nuovo prende un numero. Dopo puoi tornare indietro con «Annulla».');
    return t;
  }

  const REGISTRY = {
    // Mette in chat il bottone del file e basta: ad aprirlo è il clic dell'utente (#947) → resta in chat, costo 0.
    APRI_FILE: {
      costo: 0,
      describe: (a) => {
        const f = String(a.percorso || a.path || '').trim();
        return f ? ['Mostrare in chat il file ', cit(f, true)] : 'Mostrare in chat un file';
      },
    },
    // Rinominare file dell'utente (#950): si torna indietro con «Annulla», ma un programma che cercava il file
    // per nome non lo trova più → costo 2. L'elenco vecchio → nuovo lo prepara il main (`_proposte`), mai il modello.
    RINOMINA_FILE: {
      costo: 2,
      describe: (a) => elencoRinomine(a),
      describeDone: (a) => {
        const fatti = a && a._output && Array.isArray(a._output.rinominati) ? a._output.rinominati : null;
        const n = fatti ? fatti.length : (Array.isArray(a && a._proposte) ? a._proposte.length : 0);
        return n === 1 ? 'Rinominato un file (si rimette com\'era con «Annulla»)' : `Rinominati ${n} file (si rimettono com'erano con «Annulla»)`;
      },
    },
    // #1909 — cancellare un file del computer vuol dire spostarlo nel cestino: si rimedia, costo 2. Il «per
    // sempre» non si recupera: costo 4. I file li trova il main (`_file`) prima del gate, mai il modello.
    ELIMINA_FILE: {
      costo: (a) => (perSempre(a) ? 4 : 2),
      describe: (a) => descriviEliminazione(a),
      // Senza i nomi: vengono dal disco, e questa frase torna al modello fuori dal recinto. Li dicono riga e bottone.
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const n = Array.isArray(o.eliminati) ? o.eliminati.length : 0;
        if (o.perSempre) return n === 1 ? 'Cancellato per sempre un elemento, senza cestino' : `Cancellati per sempre ${n} elementi, senza cestino`;
        return n === 1 ? 'Spostato nel cestino un elemento (torna al suo posto con «Rimetti»)' : `Spostati nel cestino ${n} elementi (tornano al loro posto con «Rimetti»)`;
      },
    },
    APRI_CARTELLA: {
      costo: 0,
      describe: (a) => ['Aprire in File la cartella ', cit(String((a && (a.cartella ?? a.percorso)) || ''), true)],
    },
    // Una cartella vuota non tocca niente di ciò che c'è, e si toglie con «Annulla».
    CREA_CARTELLA: {
      costo: 1,
      consenso: (a) => (a && a._verso && a._verso.fuori ? FUORI : ''),
      describe: (a) => ['Creare la cartella ', cit(nomeLeggibile(a && a.nome)), ...(a && a._verso ? ['\nDentro:\n', cit(a._verso.p, true)] : [])],
      describeDone: (a) => (a && a._output && a._output.gia ? 'La cartella c\'era già' : 'Creata una cartella (si toglie con «Annulla»)'),
    },
    // Come rinominare: si torna indietro con «Annulla», ma un programma che cercava il file lì non lo trova più. I file e la
    // cartella li trova il main (`_file`, `_verso`) prima del gate.
    SPOSTA_FILE: {
      costo: (a) => (a && a.copia === true ? 1 : 2),
      consenso: (a) => (a && a._verso && a._verso.fuori ? FUORI : ''),
      describe: (a) => descriviSpostamento(a),
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const n = Number(o.portati) || 0;
        const verbo = o.copia ? (n === 1 ? 'Copiato' : 'Copiati') : (n === 1 ? 'Spostato' : 'Spostati');
        return n ? `${verbo} ${n === 1 ? 'un elemento' : `${n} elementi`} (si torna indietro con «Annulla»)` : 'Erano già lì';
      },
    },
    // #1909.2 — il contrario di ELIMINA_FILE: non copre mai un altro file, e un «cancellalo» lo disfa.
    RIMETTI_FILE: {
      costo: 1,
      describe: (a) => {
        const nomi = [].concat((a && (a.percorsi ?? a.percorso ?? a.path ?? a.file ?? a.files)) ?? []).filter((x) => typeof x === 'string' && x.trim());
        if (!nomi.length) return 'Rimettere al suo posto l\'ultima cosa spostata nel cestino';
        return ['Rimettere al suo posto dal cestino:\n', nomi.length === 1 ? cit(nomi[0], true) : elenco(nomi)];
      },
      describeDone: (a) => {
        const n = a && a._output && Array.isArray(a._output.rimessi) ? a._output.rimessi.length : 0;
        return n === 1 ? 'Rimesso dal cestino un elemento' : `Rimessi dal cestino ${n} elementi`;
      },
    },
    LEGGI_FILE: {
      // Filo apre per intero un file dell'EDITOR di cui vede solo il riassunto
      // (#379.5). Sola lettura di dati che sono già in parte nel contesto (i
      // riassunti ci stanno sempre), nessuna scrittura e nessuna uscita → costo 0.
      // Mancava dal registro: senza una voce qui il dispatch rifiuta l'azione,
      // quindi la lettura on-demand dei documenti dell'editor non partiva mai.
      costo: 0,
      describe: (a) => {
        const id = a && (a.fileId ?? a.id ?? a.file);
        return id ? ['Leggere per intero un documento dell\'editor ', cit(String(id), true)] : 'Leggere per intero un documento dell\'editor';
      },
    },
    LEGGI_DOCUMENTO: {
      // Filo legge un documento dal DISCO dell'utente — un PDF (bolletta,
      // estratto conto, contratto) o un file di testo — perché l'utente gli ha
      // chiesto di leggerlo. Costo 0: leggere è sempre libero, non modifica niente, non
      // esegue niente, non manda niente fuori dal computer — il testo entra solo
      // nel contesto del modello. Una conferma a ogni documento sarebbe attrito
      // su una cosa che l'utente ha appena chiesto, e una conferma che si accetta
      // sempre smette di essere un controllo. Fuori dal perimetro di lettura
      // (#587: altri dischi, file nascosti, profilo) costo 2, come `cat`.
      costo: (a) => (documentoFuori(a) ? 2 : 0),
      describe: (a) => {
        const p = a && (a.percorso ?? a.path ?? a.file ?? a.documento);
        const perche = documentoFuori(a);
        const motivo = perche ? [`\nPerché te lo chiedo: ${perche}`] : [];
        return p ? ['Leggere il documento ', cit(p, true), ...motivo] : ['Leggere il documento', ...motivo];
      },
    },
    CERCA_DOCUMENTI: {
      // #947 — Filo cerca fra i documenti dell'utente per contenuto, nell'indice che tiene sul computer. Sola lettura
      // come LEGGI_DOCUMENTO: costo 0 nelle cartelle dell'elenco e nella cartella personale, 2 se la cartella chiesta
      // sta fuori (#587).
      costo: (a) => (cartellaDocumentiFuori(a) ? 2 : 0),
      describe: (a) => {
        const q = String((a && (a.cosa ?? a.query ?? a.testo)) || '').trim();
        // La cartella che si leggerà davvero, se il main l'ha risolta: «"/etc» del modello è /etc.
        const c = String((a && (a._cartella || a.cartella)) || '').trim();
        const perche = cartellaDocumentiFuori(a);
        // Richiesta e cartella le scrive il modello: intere, nel loro riquadro, come nell'Aiuto.
        return ['Cercare fra i tuoi documenti', ...(q ? [' ', cit(q)] : []), ...(c ? [' nella cartella ', cit(c, true)] : []),
          ...(perche ? [`\nPerché te lo chiedo: ${perche}`] : [])];
      },
    },
    // #3498 — le foto dell'utente vanno a un modello: `_daSola` lo decide il main (azioni/immagini.js) da autonomia, privacy,
    // cartella e tetto. Senza, chiede sempre, anche dove un guardiano direbbe di sì.
    CERCA_FOTO: {
      costo: (a) => (a && a._daSola === true ? 1 : 2),
      consenso: (a) => (a && a._daSola === true ? '' : 'Te lo chiedo perché le foto uscirebbero dal computer.'),
      describe: (a) => {
        const f = (a && a._foto) || {};
        const c = String((a && (a._cartella || a.cartella)) || '').trim();
        const costo = (/^(?:circa |meno di )?[\d.,]+ (?:\$|credit[oi])$/.exec(String((a && a._costoFoto) || '').trim()) || [''])[0];
        const fuori = cartellaFotoFuori(a);
        const gia = Number(a && a._giaGuardate) || 0;
        return [
          `${gia ? `Ne ho già guardate ${gia}: continuare a guardare` : 'Guardare'} fra le tue foto per trovare `, cit(String((a && (a.cosa ?? a.query)) || '').trim()),
          ...(c ? [' nella cartella ', cit(c, true)] : []),
          ...(f.n ? [`\n\nNe manderei al modello ${f.n === 1 ? 'una' : `al massimo ${f.n}`}${f.totale > f.n ? ` delle ${f.totale} che hai` : ''}, rimpicciolit${f.n === 1 ? 'a' : 'e'}${costo ? ` (${costo})` : ''}. Le altre restano sul computer.`] : []),
          ...(fuori ? [`\nPerché te lo chiedo: ${fuori}`] : []),
        ];
      },
      describeDone: (a) => {
        const n = a && a._output && a._output.foto ? Number(a._output.foto.guardate) || 0 : 0;
        return n ? `Guardate ${n} delle tue foto` : 'Guardate le tue foto';
      },
    },
  };

  // Quanti file per richiesta si cancellano (#1909) e si rinominano (#950: ognuno costa una lettura e una chiamata al
  // modello). Oltre, il popup dice quanti ne restano; il manifesto delle capacità legge gli stessi numeri.
  const LOTTO_ELIMINA = 200;
  const LOTTO_RINOMINA = 40;

  global.SN_LIVELLI_FILE = { REGISTRY, LOTTO_ELIMINA, LOTTO_RINOMINA };
})(typeof globalThis !== 'undefined' ? globalThis : self);
