// Le voci degli avvisi al centro dello schermo (#4306), a parole: quali, a che carica, quanto pieni, quanto restano, dove,
// quanto grandi, col suono. Le usa preferences.js; limiti e soglie valide sono quelli di avvisiCentro.js.

(function (global) {
  'use strict';

  const { parsePrefBool, parseItalianNumber, conVirgola, cifre, msDaTesto, predefinito } = global.SN_PREFERENZE_COMUNI;
  if (!global.SN_AVVISI_CENTRO && typeof require === 'function') require('./avvisiCentro.js');
  const centro = () => global.SN_AVVISI_CENTRO;
  const { LIMITI } = centro();

  function piattaforma() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI.piattaforma();
  }
  // Su Mac il sistema non dice a Filo quali dispositivi si collegano: la voce prometterebbe avvisi che non escono.
  const suMac = () => piattaforma() === 'darwin';
  const fuoriDaWindows = () => piattaforma() !== 'win32';
  const testo = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
  const diPartenza = () => global.SN_CONST.DEFAULT_SETTINGS.avvisiCentro;
  const adesso = (attuali) => centro().normalizza(attuali && attuali.avvisiCentro);

  // L'avviso di Windows tace solo finché Filo copre quel momento: se questo cambio lo scopre (o lo ricopre), si dice subito.
  function conWindows(pezzo, label, attuali) {
    const prima = adesso(attuali);
    const dopo = centro().normalizza({ ...prima, ...pezzo });
    const tace = (c) => centro().copreWindows(c) && !c.avvisoWindows;
    const coda = fuoriDaWindows() || tace(prima) === tace(dopo) ? ''
      : tace(dopo) ? '; l\'avviso di Windows al 10% ora tace' : '; al 10% torna ad avvisare Windows';
    return { partial: { avvisiCentro: pezzo }, label: label + coda };
  }

  const siNo = (k, nome, aiuto, keys, o = {}) => ({
    scrive: [`avvisiCentro.${k}`], aiuto: `true | false (${aiuto})`, keys, costo: 1, ...o,
    build(v, attuali) {
      const b = parsePrefBool(v);
      return b === null ? null : conWindows({ [k]: b }, `${nome} → ${b ? 'accesi' : 'spenti'}`, attuali);
    },
  });

  // Un numero detto in assoluto («150%») o rispetto ad adesso («più grandi»): `passo` è quanto vale un «più».
  const quanto = (k, nome, aiuto, keys, passo, piu, meno) => ({
    scrive: [`avvisiCentro.${k}`], aiuto: `numero ${LIMITI[k][0]}-${LIMITI[k][1]} | "${piu[0]}" | "${meno[0]}" (${aiuto})`, keys, costo: 1,
    build(v, attuali) {
      const s = testo(v);
      const [min, max] = LIMITI[k];
      let n = predefinito(v) ? diPartenza()[k] : parseItalianNumber(s);
      if (!Number.isFinite(n)) {
        const verso = piu.some((p) => s.includes(p)) ? 1 : meno.some((p) => s.includes(p)) ? -1 : 0;
        if (!verso) return null;
        n = Math.min(max, Math.max(min, adesso(attuali)[k] + verso * passo));
      }
      n = Math.round(n);
      if (n < min || n > max) return { rifiuto: `${cifre(n)} è fuori dai limiti: da ${min} a ${max}` };
      return { partial: { avvisiCentro: { [k]: n } }, label: `${nome} → ${n}%` };
    },
  });

  const tempo = (k, nome, aiuto, keys) => ({
    scrive: [`avvisiCentro.${k}`], aiuto: `secondi ${conVirgola(LIMITI[k][0] / 1000)}-${conVirgola(LIMITI[k][1] / 1000)} (${aiuto})`, keys, costo: 1,
    build(v) {
      // «0,5» e «2» senza unità sono secondi: in millisecondi non li dice nessuno.
      const n = predefinito(v) ? diPartenza()[k] : msDaTesto(v, 50);
      if (n == null || n.rifiuto) return n;
      const [min, max] = LIMITI[k];
      if (n < min || n > max) return { rifiuto: `${conVirgola(n / 1000)} s è fuori dai limiti: da ${conVirgola(min / 1000)} a ${conVirgola(max / 1000)} secondi` };
      return { partial: { avvisiCentro: { [k]: n } }, label: `${nome} → ${conVirgola(n / 1000)} s` };
    },
  });

  // Le due parole approvate: «meno spesso» lascia tre avvisi, l'ultimo ancora in tempo per il caricatore.
  const RITMI = [
    [/meno|di rado|raramente|pochi/, { soglie: [20, 10, 5], ogniUno: 0 }],
    [/pi[uù] spesso|tanti|di pi[uù]/, { soglie: [50, 40, 30, 25, 20, 15, 10], ogniUno: 10 }],
  ];

  const VOCI = [
    siNo('batteria', 'Avvisi al centro sulla batteria', 'il simbolo che compare al centro dello schermo quando la batteria del computer cala, o si stacca il caricatore',
      ['avvisi_centro_batteria', 'avvisi di batteria', 'avvisi sulla batteria', 'avvisi della batteria', 'avviso di batteria', 'avvisicentro.batteria']),
    siNo('dispositivi', 'Avvisi al centro sui dispositivi', 'il simbolo quando un dispositivo Bluetooth si collega, si stacca o ha poca carica; per uno solo: avvisi_dispositivo_zittito',
      ['avvisi_centro_dispositivi', 'avvisi sui dispositivi', 'avvisi dei dispositivi', 'avvisi bluetooth', 'avvisicentro.dispositivi'], { nascosta: suMac }),
    siNo('rete', 'Avvisi al centro sulla rete', 'il simbolo quando la rete cade, torna o cambia',
      ['avvisi_centro_rete', 'avvisi sulla rete', 'avvisi di rete', 'avvisi della rete', 'avvisicentro.rete']),
    siNo('download', 'Avvisi al centro sui download', 'il simbolo a download lungo finito con Filo dietro un altro programma; spento torna la notifica di sistema',
      ['avvisi_centro_download', 'avvisi sui download', 'avvisi dei download', 'avvisicentro.download']),
    {
      nascosta: fuoriDaWindows,
      scrive: ['avvisiCentro.avvisoWindows'],
      aiuto: 'true | false (l\'avviso di Windows al 10% di batteria, che Filo spegne finché avvisa lui; true li tiene tutti e due)',
      keys: ['avviso_windows_batteria', 'avviso di windows al 10%', 'avviso di windows', 'avviso batteria di windows', 'avvisicentro.avvisowindows'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { avvisiCentro: { avvisoWindows: b } }, label: `Avviso di Windows al 10% → ${b ? 'acceso' : 'spento finché avvisa Filo'}` };
      },
    },
    {
      scrive: ['avvisiCentro.soglie', 'avvisiCentro.ogniUno'],
      aiuto: '"meno spesso" | "più spesso" | "di serie" | percentuali separate da virgole, come "30, 15, 10" (a che carica del computer compare l\'avviso; un elenco sostituisce tutto, anche gli avvisi a ogni 1%)',
      keys: ['soglie_batteria', 'frequenza avvisi', 'frequenza degli avvisi', 'quando avvisa la batteria', 'soglie della batteria', 'soglie avvisi', 'avvisicentro.soglie'],
      costo: 1,
      build(v, attuali) {
        const s = testo(Array.isArray(v) ? v.join(', ') : v);
        const d = diPartenza();
        const ritmo = predefinito(v) || s === 'normale' ? { soglie: d.soglie, ogniUno: d.ogniUno } : (RITMI.find(([re]) => re.test(s)) || [])[1];
        const numeri = (s.match(/\d+/g) || []).map(Number);
        if (!ritmo && numeri.some((n) => n < 1 || n > 99)) return { rifiuto: 'le soglie vanno da 1 a 99 per cento' };
        const pezzo = ritmo || (numeri.length ? { soglie: centro().soglieValide(numeri), ogniUno: 0 } : null);
        if (!pezzo) return null;
        if (pezzo.soglie.length < new Set(numeri).size) return { rifiuto: `le soglie possono essere al massimo ${pezzo.soglie.length}` };
        const detto = `al ${pezzo.soglie.join(', ')}%${pezzo.ogniUno ? `, poi ogni 1% dal ${pezzo.ogniUno}% in giù` : ''}`;
        return conWindows(pezzo, `Avvisi di batteria → ${detto}`, attuali);
      },
    },
    {
      scrive: ['avvisiCentro.ogniUno'],
      aiuto: `numero ${LIMITI.ogniUno[0]}-${LIMITI.ogniUno[1]} (da questa carica in giù l'avviso della batteria compare a ogni 1%; 0 = mai)`,
      keys: ['avvisi_ogni_uno', 'ogni 1%', 'avviso a ogni punto', 'avvisicentro.ogniuno'],
      costo: 1,
      build(v, attuali) {
        const n = parsePrefBool(v) === false ? 0 : Math.round(parseItalianNumber(v));
        if (!Number.isFinite(n)) return null;
        const [min, max] = LIMITI.ogniUno;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} è fuori dai limiti: da ${min} a ${max}` };
        return conWindows({ ogniUno: n }, n ? `Avvisi di batteria → ogni 1% dal ${n}% in giù` : 'Avvisi di batteria a ogni 1% → mai', attuali);
      },
    },
    siNo('suono', 'Suono degli avvisi di batteria', 'suona al 10%, al 6% e se si stacca il caricatore dal 10% in giù',
      ['suono_batteria', 'suono della batteria', 'suono avviso batteria', 'suono degli avvisi al centro', 'avvisicentro.suono']),
    quanto('suonoVolume', 'Volume del suono di batteria', 'percentuale: 100 è quello di partenza', ['volume_suono_batteria', 'volume della batteria', 'avvisicentro.suonovolume'],
      40, ['più forte', 'piu forte', 'più alto', 'alza'], ['più piano', 'piu piano', 'più basso', 'abbassa']),
    quanto('opacita', 'Quanto sono pieni gli avvisi al centro', 'percentuale di quella di partenza: di più si vede meglio, di meno copre meno', ['opacita_avvisi', 'opacità degli avvisi', 'trasparenza degli avvisi', 'avvisicentro.opacita'],
      25, ['più pieni', 'più pieno', 'più visibil', 'più opac', 'meno trasparent'], ['più trasparent', 'meno pien', 'meno visibil', 'più leggeri', 'meno opac']),
    quanto('grandezza', 'Grandezza degli avvisi al centro', 'percentuale di quella di partenza', ['grandezza_avvisi', 'grandezza degli avvisi', 'dimensione avvisi', 'dimensione degli avvisi', 'avvisicentro.grandezza'],
      30, ['più grand', 'piu grand', 'ingrandisci'], ['più piccol', 'piu piccol', 'meno grand', 'rimpicciolisci']),
    quanto('altezza', 'Posto degli avvisi al centro, dall\'alto', 'percentuale dello schermo dall\'alto: 50 è il centro', ['posto_avvisi', 'posizione degli avvisi', 'altezza degli avvisi', 'avvisicentro.altezza'],
      15, ['più in basso', 'più basso', 'più giù'], ['più in alto', 'più alto', 'più su']),
    tempo('comparsaMs', 'Gli avvisi al centro compaiono in', 'in quanto compare l\'avviso al centro', ['comparsa_avvisi', 'avvisicentro.comparsams']),
    tempo('restaMs', 'Gli avvisi al centro restano', 'quanto resta pieno l\'avviso al centro senza testo', ['durata_avvisi_centro', 'quanto restano gli avvisi al centro', 'avvisicentro.restams']),
    tempo('restaTestoMs', 'Gli avvisi al centro con un testo restano', 'quanto resta pieno l\'avviso al centro con un testo', ['durata_avvisi_centro_testo', 'avvisicentro.restatestoms']),
    tempo('svanisceMs', 'Gli avvisi al centro svaniscono in', 'in quanto svanisce l\'avviso al centro', ['svanisce_avvisi', 'dissolvenza degli avvisi', 'avvisicentro.svaniscems']),
    {
      nascosta: suMac,
      scrive: ['avvisiCentroZittiti'],
      aiuto: '"taci <nome>" | "riparla <nome>" | "riparlano tutti" (un dispositivo Bluetooth solo, che non deve più comparire negli avvisi al centro)',
      keys: ['avvisi_dispositivo_zittito', 'avvisi di un dispositivo', 'zittisci dispositivo', 'avvisicentrozittiti'],
      costo: 1,
      build(v, attuali) {
        const ora = { ...((attuali && attuali.avvisiCentroZittiti) || {}) };
        const s = String(v == null ? '' : v).trim();
        if (/^riparl(?:ano|a|ino) tutti$/i.test(s)) return { partial: { avvisiCentroZittiti: {} }, label: 'Avvisi dei dispositivi → di nuovo per tutti' };
        const m = s.match(/^(taci|zittisci|riparla)\s+(.+)$/i);
        if (!m) return null;
        const nome = m[2].trim();
        if (/^riparla$/i.test(m[1])) {
          const id = Object.keys(ora).find((k) => k === nome || String(ora[k]).toLowerCase() === nome.toLowerCase());
          if (!id) return { rifiuto: `«${nome}» non è fra i dispositivi zittiti` };
          const detto = ora[id] || nome;
          delete ora[id];
          return { partial: { avvisiCentroZittiti: ora }, label: `Avvisi di ${detto} → accesi` };
        }
        const d = global.SN_AVVISI_CENTRO_MAIN && global.SN_AVVISI_CENTRO_MAIN.trovaDispositivo(nome);
        if (!d) return { rifiuto: `non trovo un dispositivo Bluetooth chiamato «${nome}»` };
        ora[d.id] = d.nome;
        return { partial: { avvisiCentroZittiti: ora }, label: `Avvisi di ${d.nome} → spenti` };
      },
    },
  ];

  global.SN_PREFERENZE_AVVISICENTRO = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
