// A quante persone va un invio (#2187): la regola dei «molti destinatari» del registro delle azioni e la riga che la
// conferma mostra. La usano le pagine web (ricopiata nel mondo isolato da motorePagina.js), le altre applicazioni e il
// terminale. Prove: tests/unit/elencoFisso.test.mjs.
(function (global) {
  'use strict';

  // Oltre, l'invio chiede a ogni livello di autonomia.
  const SOGLIA = 5;
  const NEL_RIQUADRO = 200;
  const INDIRIZZO = /[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
  const norma = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Il nome di un campo dei destinatari. «A» e «To» da soli sono anche la meta di un viaggio: lì contano solo gli
  // indirizzi di posta, non le parole. Al singolare («Città destinatario») sono i dati di una persona sola: lo stesso.
  const NASCOSTA = /\b(ccn|bcc|cci|cco)\b|copia (nascosta|oculta)|copie cachée|blind( carbon)? copy|blindkopie/;
  const PIU_PERSONE = /destinatari(os|as)?(?![a-z])|recipients|empfänger$|destinataires|^cc\b|copia (per )?conoscenza|carbon copy/;
  const POSTA = /destinatar|recipient|empfänger|destinataire|^(a|to|an|à|para)( |:|$)/;
  function genereCampo(nomi) {
    const l = (Array.isArray(nomi) ? nomi : [nomi]).map(norma).filter(Boolean);
    const nascosta = l.some((n) => NASCOSTA.test(n));
    const certo = nascosta || l.some((n) => PIU_PERSONE.test(n));
    return certo || l.some((n) => POSTA.test(n)) ? { certo, nascosta } : null;
  }

  const indirizzi = (testo) => (String(testo || '').match(INDIRIZZO) || []).map((x) => x.toLowerCase());
  // «Rossi, Mario <m@x.it>; Anna»: un pezzo senza indirizzo subito prima di uno fra parentesi è il suo cognome.
  function voci(testo, ancheNomi) {
    const pezzi = String(testo || '').split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
    const out = [];
    pezzi.forEach((p, i) => {
      const trovati = indirizzi(p);
      if (trovati.length) { out.push(...trovati); return; }
      if (/^[^<]*<[^>]*@/.test(pezzi[i + 1] || '')) return;
      if (ancheNomi && /[\p{L}\p{N}]{2}/u.test(p)) out.push(p);
    });
    return out;
  }

  // campi: [{ nomi, testo, ancheNomi? }] → { quanti, indirizzi, nascosti } o null se non ce ne sono.
  function daCampi(campi) {
    const vista = new Map();
    for (const c of Array.isArray(campi) ? campi : []) {
      const g = c && genereCampo(c.nomi);
      if (!g) continue;
      for (const v of voci(c.testo, g.certo || c.ancheNomi)) {
        const k = v.toLowerCase();
        vista.set(k, { v, nascosta: g.nascosta && (!vista.has(k) || vista.get(k).nascosta) });
      }
    }
    if (!vista.size) return null;
    const tutti = [...vista.values()];
    return { quanti: tutti.length, indirizzi: tutti.map((x) => x.v), nascosti: tutti.filter((x) => x.nascosta).length };
  }

  // Dal pulsante che invia, i destinatari del messaggio in cui sta. Gira nella pagina: legge, non tocca niente.
  const CAMPI_PAGINA = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]';
  const TESSERE = '[email], [data-hovercard-id*="@"], [data-email]';
  function nellaPagina(el) {
    const nomiDi = (c) => {
      const lb = String(c.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
        .map((id) => { const x = c.ownerDocument.getElementById(id); return x ? x.textContent : ''; }).join(' ');
      return [c.getAttribute('aria-label'), lb, ...Array.from(c.labels || []).map((l) => l.textContent), c.getAttribute('name'), c.id, c.getAttribute('placeholder')];
    };
    const testoDi = (c) => (c.selectedOptions && c.multiple ? Array.from(c.selectedOptions).map((o) => o.textContent).join('\n')
      : typeof c.value === 'string' ? c.value : c.innerText || c.textContent || '');
    let casa = el.parentElement;
    let campi = [];
    for (; casa; casa = casa.parentElement) {
      campi = Array.from(casa.querySelectorAll(CAMPI_PAGINA)).slice(0, 500).filter((c) => !c.contains(el) && genereCampo(nomiDi(c)));
      if (campi.length) break;
    }
    if (!casa) return null;
    const letti = campi.map((c) => ({ nomi: nomiDi(c), testo: testoDi(c), ancheNomi: !!c.isContentEditable || c.multiple === true }));
    // Le tessere accanto al campo (una per persona): il campo più vicino dice se sono in copia nascosta.
    for (const t of Array.from(casa.querySelectorAll(TESSERE)).slice(0, 2000)) {
      if (t.closest('[contenteditable="true"]') && !campi.some((c) => c.contains(t))) continue;
      let suo = null;
      for (let p = t.parentElement; p && !suo; p = p === casa ? null : p.parentElement) suo = campi.find((c) => p.contains(c)) || null;
      if (suo) letti.push({ nomi: nomiDi(suo), testo: t.getAttribute('email') || t.getAttribute('data-hovercard-id') || t.getAttribute('data-email') });
    }
    return daCampi(letti);
  }

  // Un comando di posta: chi riceve si legge dal comando. Un elenco che arriva da fuori (un ciclo, un file) non si conta.
  const PROGRAMMA = /(?:^|[|;&\n({]|\b(?:do|then|sudo|xargs)\b[^|;&\n]*?)\s*(?:[\w./\\-]*[/\\])?(mail|mailx|s-nail|mutt|neomutt|sendmail|msmtp|swaks|send-mailmessage)(?:\.exe)?(?=\s|$)/gi;
  const DA_FUORI = /\b(?:for|while|foreach|foreach-object|xargs|parallel)\b/i;
  const SENZA_PERSONE = /^(?:-s|-r|-f|-F|-A|-S|-a|-i|-e|--?from|--?subject|--?attachments?|--?server|--?body|--?header|--?h-from|-au|-ap|--auth-user|--auth-password|-u|--user)$/;
  // Gli argomenti di un programma. Il file dopo «<» o «>» non è un argomento, e dopo di lui possono essercene altri.
  function pezziDi(testo) {
    const out = [];
    let rimando = false;
    for (const m of String(testo).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|([|;&\n<>])|([^\s"'|;&\n<>]+)/g)) {
      if (m[3] === '<' || m[3] === '>' || (m[3] === '&' && rimando)) { rimando = true; continue; }
      if (m[3]) break;
      if (!rimando) out.push(m[1] ?? m[2] ?? m[4]);
      rimando = false;
    }
    return out;
  }
  // Send-MailMessage: chi riceve sta in -To, -Cc e -Bcc, o nel primo valore senza nome. Lì ciò che non è un indirizzo (un
  // file da leggere, una variabile) è un elenco che non si vede.
  function diPowerShell(pezzi, campi) {
    let ignoti = false;
    let letti = false;
    let par = '';
    let aperte = 0;
    pezzi.forEach((p, i) => {
      const m = /^-([a-z]+)(?::(.*))?$/i.exec(p);
      if (m) { par = /^(usessl|bodyashtml)$/i.test(m[1]) ? '' : m[1].toLowerCase(); aperte = 0; }
      const v = m ? m[2] : p;
      if (!v) return;
      const suo = /^(to|cc|bcc?)$/.test(par) || (!par && !letti);
      if (suo && !/^[@(),]+$/.test(v)) {
        if (indirizzi(v).length) campi.push({ nomi: /^b/.test(par) ? 'bcc' : 'cc', testo: v }); else ignoti = true;
      }
      if (suo && !/^c|^b/.test(par)) letti = true;
      aperte += v.split('(').length - v.split(')').length;
      // Un elenco continua dopo la virgola o finché la parentesi è aperta.
      if (aperte > 0 || /,$/.test(v) || /^,/.test(pezzi[i + 1] || '')) par = par || (suo ? 'to' : 'altro');
      else par = '';
    });
    return ignoti;
  }
  function delComando(comando) {
    // Una riga che continua sotto è lo stesso comando.
    const cmd = String(comando || '').replace(/[\\`]\r?\n/g, ' ');
    const campi = [];
    let ignoti = false;
    const aggiungi = (nome, v) => { if (indirizzi(v).length) campi.push({ nomi: nome, testo: v }); else if (/[$`%*]/.test(v)) ignoti = true; };
    for (const m of cmd.matchAll(PROGRAMMA)) {
      const pezzi = pezziDi(cmd.slice(m.index + m[0].length));
      if (/^send-mailmessage$/i.test(m[1])) { ignoti = diPowerShell(pezzi, campi) || ignoti; continue; }
      for (let i = 0; i < pezzi.length; i++) {
        const p = pezzi[i];
        if (SENZA_PERSONE.test(p)) { i++; continue; }
        if (/^(?:-b|--?bcc)$/i.test(p)) { aggiungi('bcc', pezzi[++i] || ''); continue; }
        if (p === '-t' && /sendmail|msmtp/i.test(m[1])) { ignoti = true; continue; }
        if (!p.startsWith('-')) aggiungi('cc', p);
      }
      if (/xargs/i.test(m[0])) ignoti = true;
    }
    for (const m of cmd.matchAll(/--mail-rcpt[=\s]+("[^"]*"|'[^']*'|\S+)/g)) aggiungi('bcc', m[1]);
    const d = daCampi(campi);
    if (ignoti || (d && DA_FUORI.test(cmd))) return { quanti: null, indirizzi: d ? d.indirizzi : [], nascosti: 0 };
    return d;
  }

  const programmaDiPosta = (comando) => String(comando || '').search(PROGRAMMA) >= 0;

  const molti = (d) => !!d && (d.quanti == null || d.quanti > SOGLIA);
  const PERCHE = `Te lo chiedo a ogni livello di autonomia, perché può andare a più di ${SOGLIA} destinatari insieme.`;
  // Al sì vale l'elenco mostrato: uno diverso è un altro invio.
  const uguali = (a, b) => JSON.stringify((a && a.indirizzi) || []) === JSON.stringify((b && b.indirizzi) || []);

  // I pezzi per la conferma: quanti sono, se si vedono fra loro, chi sono. Uno solo non si conta.
  function parti(d) {
    if (!d) return [];
    if (d.quanti == null) return ['\n\nDa qui non si vede quanti sono i destinatari: possono essere molti.'];
    if (d.quanti < 2) return [];
    const inVista = d.quanti - d.nascosti;
    const come = !d.nascosti ? 'e si vedono fra loro'
      : inVista ? `${d.nascosti} in copia nascosta, ${inVista} in vista` : 'in copia nascosta: non si vedono fra loro';
    const oltre = d.indirizzi.length - NEL_RIQUADRO;
    return [`\n\nVa a ${d.quanti} destinatari, ${come}:\n`, { elenco: d.indirizzi.slice(0, NEL_RIQUADRO) }, ...(oltre > 0 ? [`\ne altri ${oltre}.`] : [])];
  }

  global.SN_DESTINATARI = { SOGLIA, PERCHE, genereCampo, daCampi, nellaPagina, delComando, programmaDiPosta, molti, uguali, parti };
})(typeof globalThis !== 'undefined' ? globalThis : self);
