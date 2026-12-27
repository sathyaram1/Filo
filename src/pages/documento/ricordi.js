// I dati che l'utente scrive sempre nei moduli (nome, codice fiscale, indirizzo): Filo li ritrova dal nome del campo e li
// propone nel modulo dopo. Tutto sul computer e senza modello: niente esce, e il suggerimento è già pronto col cursore lì.

(function (global) {
  'use strict';

  const piano = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Lo stesso dato chiamato in modi diversi: [nome comune, come lo scrivono i moduli].
  const STESSI = [
    ['nome e cognome', /^(?:(?:io|il|la|i|le|l|lo) )*sottoscritt[oaie](?: [oaie])?(?: nome e cognome| cognome e nome)?$|^(?:nome e cognome|cognome e nome|nominativo|nome cognome|cognome nome|full name|nome completo)(?: del.*)?$/],
    ['codice fiscale', /^(?:c f|cod fisc(?:ale)?|codice fiscale(?: n(?:umero)?)?|cf)$/],
    ['partita iva', /^(?:p i(?:va)?|partita iva|p iva|vat)$/],
    ['email', /^(?:e mail|email|mail|indirizzo e ?mail|posta elettronica|indirizzo di posta elettronica)$/],
    ['telefono', /^(?:tel(?:efono)?|cell(?:ulare)?|recapito telefonico|numero di telefono|tel cell|telefono cellulare|n tel)$/],
    ['nato a', /^(?:nat[oa](?: [oa])? a|luogo di nascita)$/],
    ['nato il', /^(?:nat[oa](?: [oa])? il|data di nascita|nato a il)$/],
    ['residente a', /^(?:(?:e )?residente (?:a|in|nel comune di)|comune di residenza|citta di residenza|residenza)$/],
    ['indirizzo', /^(?:via|indirizzo|in via|via piazza|via p zza|indirizzo di residenza|domicilio)$/],
    ['cap', /^(?:c a p|cap)$/],
    ['iban', /^(?:iban|codice iban|coordinate bancarie iban)$/],
  ];
  const SOLITI = new Set([...STESSI.map(([n]) => n), 'nome', 'cognome', 'provincia', 'cittadinanza', 'nazionalita', 'professione', 'ragione sociale', 'pec', 'carta d identita', 'documento d identita']);
  // Segreti e soldi non si ricordano, e una firma non è un dato.
  const MAI = /\b(password|pin|puk|cvv|cvc|otp|codice (?:di )?sicurezza|carta di credito|numero (?:della )?carta|firma|firmato|signature)\b/;
  const OGGI = /^(?:data|in data|data odierna|addi|li|lo|date)$/;
  const CARTA = /^(?:\d[ -]?){13,19}$/;

  const comune = (t) => { const s = STESSI.find(([, r]) => r.test(t)); return s ? s[0] : t; };

  /** I campi col loro nome confrontabile. Quello ripetuto nello stesso documento (padre e madre) non dice di chi è: null. */
  function nomina(campi, lista) {
    const out = [];
    let prima = { P: null, chiave: '' };
    for (const { P, c } of lista) {
      const e = piano(campi.etichetta(P, c));
      const corta = e.replace(/[^\p{L}]/gu, '').length < 4;
      const dopo = prima.P === P ? prima.chiave : '';
      // «nato a ____ il ____»: il secondo si capisce solo col primo.
      const chiave = dopo === 'nato a' && /^(?:il|in data)$/.test(e) ? 'nato il'
        : dopo && corta && !STESSI.some(([, r]) => r.test(e)) ? `${dopo} › ${e}` : comune(e);
      prima = { P, chiave };
      out.push({ P, c, nome: campi.etichetta(P, c), chiave: chiave.slice(0, 160) });
    }
    const quante = new Map();
    for (const x of out) quante.set(x.chiave, (quante.get(x.chiave) || 0) + 1);
    return out.map((x) => ({ ...x, chiave: x.chiave && quante.get(x.chiave) === 1 && !MAI.test(x.chiave) ? x.chiave : null }));
  }

  const oggi = () => new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });

  /** Cosa proporre in ogni campo vuoto: [{ P, c, nome, valore }]. Un nome poco comune solo se due documenti dicevano lo stesso. */
  function proposti(nominati, voci) {
    const di = new Map((voci || []).map((v) => [v.chiave, v]));
    return nominati.filter((x) => x.chiave && x.c.vuoto).map((x) => {
      if (OGGI.test(x.chiave)) return { ...x, valore: oggi() };
      const v = di.get(x.chiave);
      const valore = v && (SOLITI.has(x.chiave) || v.volte > 1) ? global.SN_DOC_CAMPI.voce(x.c, v.valore) : null;
      return valore ? { ...x, valore } : null;
    }).filter(Boolean);
  }

  /** Cosa imparare da ciò che l'utente ha scritto di suo pugno. */
  const imparati = (nominati) => nominati.filter((x) => x.chiave && !OGGI.test(x.chiave) && !x.c.vuoto && !x.c.saputo)
    .map((x) => ({ chiave: x.chiave, nome: x.nome.slice(-90), valore: x.c.valore.replace(/\s+/g, ' ').trim() }))
    .filter((x) => x.valore.length > 1 && x.valore.length <= 200 && !CARTA.test(x.valore));

  global.SN_DOC_RICORDI = Object.freeze({ nomina, proposti, imparati, piano });
})(typeof globalThis !== 'undefined' ? globalThis : this);
