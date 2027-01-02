// Un comando del terminale nel registro delle azioni (actionLevels.js): il costo, se esce dal computer, e cosa dice la
// conferma.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit, costoIndirizzo, questoComputer, restaSulComputer, destinatari } = global.SN_LIVELLI_COMUNI;

  // Se un comando si collega a un altro computer lo decide urlExfil, la stessa regola del controllo delle uscite (#2293); caricato
  // senza, un indirizzo o l'elenco dei programmi di cmdClassify, e senza neanche quello ogni comando conta come uno di rete.
  function scaricaDallaRete(cmd, perimetro) {
    const X = global.SN_URL_EXFIL;
    if (X && typeof X.comandoInRete === 'function') return X.comandoInRete({ comando: cmd, _perimetro: perimetro });
    const re = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.PROGRAMMI_RETE;
    const c = String(cmd || '').replace(/[\^"'`]/g, '');
    return /\b[a-z][a-z0-9+-]+:\/\//i.test(c) || !re || re.test(c);
  }

  // Un comando esce dal computer se nomina un indirizzo che non è il computer stesso, o se usa un programma di rete
  // verso un posto che non sa dire. I nomi risolti dal DNS escono sempre, anche chiesti a un resolver locale.
  // I programmi di rete sono l'elenco di cmdClassify (#2293); senza il modulo ogni comando conta come uno di rete. Qui si
  // cercano segreti che escono: basta che lo dica una delle due letture, il nome ovunque o il comando letto come la shell.
  const usaLaRete = (testo, a) => {
    const re = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.PROGRAMMI_RETE;
    return !re || re.test(testo) || scaricaDallaRete(String((a && (a.comando ?? a.command ?? a.cmd)) || ''), a && a._perimetro);
  };
  const DNS = /\b(?:ping|nslookup|dig|whois|traceroute|tracert|resolve-dnsname|test-netconnection)\b/i;
  const HOST_URL = /\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s\/?#@"'`^]*@)?(\[[^\]\s]*\]|[^\s\/:?#@"'`^]*)/gi;
  const HOST_UTENTE = /[\w.+-]+@((?:[\w-]+\.)*[\w-]+)(?=[:\s\/]|$)/g;
  const HOST_NUDO = /(?<![\w@.\/-])((?:[\w-]+\.)+[a-z]{2,}|\d{1,3}(?:\.\d{1,3}){3})(?![\w-])/gi;
  const URL_INTERO = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`^<>|;]+/gi;
  // I client dei database e i login ai registri si collegano al server che nominano (#1312): un database senza
  // server nominato è quello del computer, un login senza registro va al registro pubblico. Una cartella è un socket.
  const CLIENT_DB = /\b(?:mysql|mariadb|mysqldump|psql|pg_dump|pg_dumpall|pg_restore|mongo|mongosh|mongodump|mongorestore|redis-cli|sqlcmd|cqlsh|clickhouse-client)\b/i;
  const LOGIN_REGISTRO = /\b(?:docker|podman|buildah|helm(?:\s+registry)?|oras|skopeo)\s+login\b/i;
  const HOST_OPZIONE = /(?:^|\s)(?:-h|--host|--hostname)(?:=|\s*)["']?([^\s"';|&]+)/g;
  const HOST_VARIABILE = /\b(?:PGHOST|MYSQL_HOST|REDIS_HOST|MONGO_HOST|DB_HOST|DATABASE_HOST)=["']?([^\s"';|&]+)/g;
  function serverNominati(testo) {
    return [...testo.matchAll(HOST_OPZIONE), ...testo.matchAll(HOST_VARIABILE), ...testo.matchAll(HOST_UTENTE)].map((m) => m[1])
      .filter((h) => h && !h.startsWith('/') && !h.startsWith('-'));
  }
  function comandoEsce(testo, a) {
    if (DNS.test(testo)) return true;
    // Una lettura che nomina un altro computer (`lsof -i @host`, `-ComputerName`) gli porta il testo del comando (#3782).
    const C = global.SN_CMD_CLASSIFY;
    const comando = (a && (a.comando ?? a.command ?? a.cmd)) || '';
    if (C && C.hostNelleLetture && C.hostNelleLetture(comando, a && a._perimetro).some((h) => !questoComputer(h))) return true;
    const dagliIndirizzi = [...testo.matchAll(HOST_URL)].map((m) => m[1]).filter(Boolean);
    if (dagliIndirizzi.some((h) => !questoComputer(h))) return true;
    if ([...testo.matchAll(URL_INTERO)].some((m) => !restaSulComputer(m[0]))) return true;
    if (CLIENT_DB.test(testo) && serverNominati(testo).some((h) => !questoComputer(h))) return true;
    if (LOGIN_REGISTRO.test(testo)) {
      const registri = [...[...testo.matchAll(HOST_NUDO)].map((m) => m[1]), ...(testo.match(/\blocalhost\b/gi) || [])];
      return !registri.length || registri.some((h) => !questoComputer(h));
    }
    if (!usaLaRete(testo, a)) return false;
    const altri = [...testo.matchAll(HOST_UTENTE)].map((m) => m[1]);
    if (!dagliIndirizzi.length) altri.push(...[...testo.matchAll(HOST_NUDO)].map((m) => m[1]));
    const nominati = [...dagliIndirizzi, ...altri];
    return !nominati.length || nominati.some((h) => !questoComputer(h));
  }

  // Cosa fa un comando, a parole (#892): la scrive il modello e apre bottone e
  // popup, sopra il comando vero. È solo testo, il costo non la legge mai.
  // Via i caratteri invisibili o che rigirano il testo; il tetto si vede (…).
  const SPIEGAZIONE_MAX = 300;
  function spiegazioneComando(a) {
    const v = a && (a.spiegazione ?? a.descrizione);
    let t = (typeof v === 'string' ? v : '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const segni = Array.from(t);
    if (segni.length > SPIEGAZIONE_MAX) t = `${segni.slice(0, SPIEGAZIONE_MAX - 1).join('').trimEnd()}…`;
    return t || SPIEGAZIONE_DI_FILO;
  }
  const SPIEGAZIONE_DI_FILO = 'Uso il terminale del computer';
  // La cartella del comando nella conferma, per i comandi di Filo e per quelli scritti a mano: il suo nome può portare
  // una riga o una frase scelta da altri, quindi sta su una riga sola (#1317). null senza cartella; senza la porta del
  // contenuto esterno la cartella non si mostra, piuttosto che mostrarla nuda.
  function cartellaInFrase(cwd) {
    let E = global.SN_ESTERNO;
    if (!E && typeof require === 'function') { try { require('./contenutoEsterno.js'); E = global.SN_ESTERNO; } catch (_) {} }
    const p = E && E.percorsoInFrase ? E.percorsoInFrase(cwd, { aVista: true }) : '';
    return p ? { citazione: p, nuda: true, riga: true } : null;
  }
  const PERCHE_SENZA_CESTINO = 'cancella per sempre, senza passare dal cestino';
  // Il costo del comando col suo perché e i suoi file (#1313): una misura sola per costo, perché e riquadro.
  const VUOTO_COMANDO = Object.freeze({ costo: 3, motivo: '', altrui: false, esce: [], cestino: [], fiducia: [], arrivati: [], lanciati: [], alVolo: '' });
  function dettaglioComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
    if (!cmd || !C || !C.costoDettaglio) return VUOTO_COMANDO;
    try { return C.costoDettaglio(cmd, a && a._perimetro); } catch (_) { return VUOTO_COMANDO; }
  }
  // Nel riquadro: quale file esce, quale va nel cestino prima di partire, di quale autore ci si fida. I percorsi e gli
  // autori vengono dal comando scritto dal modello: stanno nei riquadri, mai fra le parole di Filo.
  function partiDelComando(a) {
    const d = dettaglioComando(a);
    const out = [];
    if (d.esce.length) out.push(d.esce.length === 1 ? '\nIl file che esce:\n' : '\nI file che escono:\n', ...d.esce.map((f) => cit(f, true)));
    if (d.cestino.length) out.push(d.cestino.length === 1 ? '\nPrima va nel cestino, perché il comando lo sostituirebbe:\n' : '\nPrima vanno nel cestino, perché il comando li sostituirebbe:\n', ...d.cestino.map((f) => cit(f, true)));
    // Il sito da cui è arrivato il codice (#4503): se è quello ufficiale Filo non lo sa, e lo dice.
    const da = a && a._script ? String(a._script.da || '') : '';
    if (da && !/^(?:file(?::|$)|ignoto$)/.test(da) && !d.fiducia.length) out.push('\nIl codice viene da ', cit(da, true), ': non so se è il sito ufficiale.');
    // Chi riceve la fiducia si nomina sempre (il sito di uno script scaricato compreso); un file nella cartella dei
    // download non ha altro autore che sé stesso.
    const autori = d.fiducia.filter((f) => !String(f.autore).startsWith('file:'));
    if (d.fiducia.length) {
      out.push('\nÈ la prima volta che lanci codice di ',
        ...(autori.length ? autori.flatMap((f, i) => [...(i ? [', '] : []), cit(f.autore, true)]) : ['un file scaricato']),
        ': ti fidi di chi l\'ha scritto? Con la tua conferma sì, e da lì in poi il suo codice chiede un OK.');
    }
    out.push(...destinatari().parti(chiRiceve(a)));
    return out;
  }
  const chiRiceve = (a) => destinatari().delComando(String((a && (a.comando ?? a.command ?? a.cmd)) || ''));
  function cancellaColComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '');
    return !!(C && C.cancellaPerSempre && C.cancellaPerSempre(cmd, a && a._perimetro));
  }
  const battutoAMano = (ctx) => !!ctx && ctx.aMano === true;
  // Il pezzo del comando che Filo non riconosce, quando il perché della conferma è quello ('' altrimenti, #2873).
  function pezzoIgnoto(a) {
    if (!a || a._nonCompare || a._exfil || a._uscitaComando || cancellaColComando(a)) return '';
    return dettaglioComando(a).pezzo || '';
  }
  // La riga «Perché te lo chiedo» di un comando, per la chat e per il terminale della home: il pezzo è testo del
  // comando e sta citato come lui, mai fra le parole di Filo (#592.7).
  function percheDelComando(a, motivo) {
    const p = pezzoIgnoto(a);
    if (p) return ['\nPerché te lo chiedo: non riconosco ', cit(p, true)];
    return motivo ? [`\nPerché te lo chiedo: ${motivo}`] : [];
  }
  // «Non è reversibile» Filo non lo può dire di un comando che costa 3 solo perché non ne riconosce dei pezzi: tolti
  // quelli (uno alla volta, al posto di ognuno un `echo`) costerebbe meno.
  const AVVISO_NON_RICONOSCIUTO = 'Non riconosco questo comando: non so dire se si può disfare.';
  function avvisoDelComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    if (!C || !pezzoIgnoto(a)) return '';
    let cmd = String(a.comando ?? a.command ?? a.cmd ?? '');
    for (let i = 0; i < 16; i++) {
      let d = null;
      try { d = C.costoDettaglio(cmd, a._perimetro); } catch (_) { return ''; }
      if (d.costo < 3) return AVVISO_NON_RICONOSCIUTO;
      if (!d.pezzo || !cmd.includes(d.pezzo)) return '';
      cmd = cmd.replace(d.pezzo, () => 'echo');
    }
    return '';
  }

  const REGISTRY = {
    ESEGUI_COMANDO: {
      // Filo lancia un comando nel terminale (#146.6). Il costo 0–4 lo dà il comando EFFETTIVO, misurato dal main
      // (mai dall'LLM) con la mappa di src/shared/cmdClassify.js, costoDettaglio (#1313); una sequenza prende il più alto.
      // Comando assente o classificatore non caricato → 3 per massima cautela.
      // `ctx.aMano`: l'ha battuto l'utente nella home, non incollato; lo dice il main, mai un campo dell'azione.
      costo: (a, ctx) => {
        const C = global.SN_CMD_CLASSIFY;
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        if (!cmd || !C) return 3;
        // Cancellare senza cestino è un «per sempre» (#1909): costo 4. Battuto a mano vale 3, un OK (scelta dell'owner, #1909.7): il 4 resta per ciò che lo vale senza cancellare.
        const cancella = cancellaColComando(a);
        if (cancella && !battutoAMano(ctx)) return 4;
        const costo = Math.max(cancella ? 3 : 0, dettaglioComando(a).costo);
        // Un indirizzo che il comando contatta segue la regola di NAVIGA (#2293): `_nonCompare`/`_exfil` li scrive il main.
        return Math.max(costo, costoIndirizzo(a, costo));
      },
      destinatari: chiRiceve,
      ignota: (a) => !!dettaglioComando(a).ignoto,
      minimo: (a) => (a._nonCompare || a._exfil || a._uscitaComando ? 3 : dettaglioComando(a).noto),
      // Nessuno legge per intero uno script di altri: lo concede l'utente a ogni livello, anche quando l'autore è fidato.
      // Battuto a mano, cancellare vale 3 ma resta un «per sempre»: l'OK lo chiede ogni livello, Automatico compreso.
      consenso: (a, ctx) => {
        if (battutoAMano(ctx)) return cancellaColComando(a) ? 'Non si può annullare.' : '';
        return dettaglioComando(a).altrui ? 'Te lo chiedo perché lancia codice scritto da altri.' : '';
      },
      fatti: (a) => {
        const d = dettaglioComando(a);
        // Comando, cartella e nomi di file li ha scritti altri (#4501): citati, mai fra le parole del programma.
        const q = (v) => JSON.stringify(String(v));
        return [
          d.motivo && `il programma dice che ${d.motivo}`, a._nonCompare && 'indirizzo scritto dal modello',
          pezzoIgnoto(a) && `pezzo che il programma non riconosce: ${q(pezzoIgnoto(a))}`, a._cwd && `cartella di lavoro: ${q(a._cwd)}`,
          d.esce.length && `file che escono: ${d.esce.map(q).join(', ')}`, d.cestino.length && `file che prima vanno nel cestino: ${d.cestino.map(q).join(', ')}`,
        ];
      },
      // Il comando che si collega fuori dal computer porta fuori il suo testo, come link e ricerca (#530.3): una chiave
      // in un curl o in un git clone passa dagli stessi controlli dei segreti. Uno che resta sul computer (sola lettura,
      // un docker, un .env, un database su localhost) non porta fuori niente e chiede come gli altri (#1312).
      uscita: (a) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '');
        const C = global.SN_CMD_CLASSIFY;
        if (C && cmd.trim() && C.classify(cmd, a && a._perimetro) === 1) return '';
        const testo = `${cmd}\n${cmd.replace(/[\^"'`]/g, '')}`;
        return comandoEsce(testo, a) ? testo : '';
      },
      // Il perché della conferma, campo a sé (#2986): lo mostrano il riquadro e l'attesa del modello.
      motivo: (a, ctx) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        const C = global.SN_CMD_CLASSIFY;
        let perche = '';
        try { perche = (cmd && C && C.costoDettaglio) ? dettaglioComando(a).motivo : ''; } catch (_) {}
        if (a && a._nonCompare) {
          perche = `si collega a un indirizzo scritto a memoria da Filo, che non compare da nessuna parte${a._exfilReason ? ` e ${a._exfilReason}` : ''}. Può portare fuori tuoi dati: conferma solo se l'hai chiesto tu.`;
        } else if (a && a._uscitaComando === 'illeggibile') {
          perche = 'non riesco a leggere a quale sito si collega. Può portare fuori tuoi dati: conferma solo se l\'hai chiesto tu.';
        } else if (a && a._uscitaComando) {
          perche = `oltre all'indirizzo manda al sito un testo scritto da Filo${a._exfilReason ? `, e l'indirizzo ${a._exfilReason}` : ''}. Può contenere tuoi dati: conferma solo se l'hai chiesto tu.`;
        } else if (a && a._exfil) {
          perche = `si collega a un indirizzo che ${a._exfilReason || 'porta dei dati'}. Può inviare tuoi dati a un sito esterno: conferma solo se l'hai chiesto tu.`;
        }
        if (!cancellaColComando(a)) return perche;
        // Battuto a mano, cancellare chiede un OK: se vuole la parola è per altro, e il riquadro deve dirlo.
        return battutoAMano(ctx) && perche && dettaglioComando(a).costo >= 4 ? `${PERCHE_SENZA_CESTINO}; in più ${perche}` : PERCHE_SENZA_CESTINO;
      },
      describe: (a) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        // DOVE il comando agisce non si legge nel comando: la cartella di lavoro
        // è persistente e la sposta l'assistente da sé (`cd` è costo 1, non
        // chiede niente). Senza dirlo, `wget http://x/authorized_keys` ha lo
        // stesso identico testo nella home — dove è innocuo — e dentro ~/.ssh,
        // dove sovrascrive una chiave. La cartella la inietta il main come
        // `_cwd` (mai l'LLM); il costo non ci si appoggia mai.
        const cwd = cartellaInFrase(a && a._cwd);
        const perche = REGISTRY.ESEGUI_COMANDO.motivo(a);
        // La spiegazione la scrive il modello: sta in un riquadro come il comando, mai fra le parole di Filo (#592.7).
        const sp = spiegazioneComando(a);
        return [sp === SPIEGAZIONE_DI_FILO ? sp : cit(sp, true), '\n\nIl comando, nel terminale:\n', cmd ? cit(cmd, true) : '(comando vuoto)',
          ...(cwd ? ['\nCartella di lavoro:\n', cwd] : []), ...partiDelComando(a), ...percheDelComando(a, perche)];
      },
    },
  };

  global.SN_LIVELLI_TERMINALE = { REGISTRY, spiegazioneComando, cartellaInFrase, partiDelComando, percheDelComando, avvisoDelComando };
})(typeof globalThis !== 'undefined' ? globalThis : self);
