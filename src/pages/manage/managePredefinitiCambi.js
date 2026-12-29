// Modelli predefiniti e modelli di supporto: chi ha cambiato un modello, quando e perché, e «Torna a prima» (#3180, #3226),
// dal tasto destro sulla sua riga. Registro e annullo stanno sul server (ownerManutentore `modelli.*`): qui lettura e menu.
// Il motivo si mostra come testo. Prove: tests/modelli-cambi-gestione.spec.mjs, tests/modelli-servizio-gestione.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  let righe = [];
  // Gli slot dei modelli di supporto che il server segue nel registro: sugli altri il tasto destro non apre niente.
  let servizi = [];
  let errore = '';
  let lettura = null;

  function carica() {
    lettura = (async () => {
      try {
        const r = await chrome.runtime.sendMessage({ type: MSG.MODELLI_CAMBI_GET || 'modelli_cambi_get' });
        if (!r || !r.ok) throw new Error((r && r.error) || 'risposta vuota');
        righe = Array.isArray(r.righe) ? r.righe : [];
        servizi = Array.isArray(r.servizi) ? r.servizi : [];
        errore = '';
      } catch (e) {
        errore = (e && e.message) || String(e);
      }
    })();
    return lettura;
  }

  // Un valore assente è quello di partenza (la leggera fa come la normale), come lo dice la riga della pagina.
  // Gli slot dei modelli di supporto (#3226) hanno la partenza del server.
  const servizio = (campo) => String(campo || '').startsWith('supportModels.');
  const assente = (campo) => (String(campo || '').startsWith('profiloLeggero.') ? '«come il normale»'
    : servizio(campo) ? '«modello di partenza del server»' : '«modello di partenza»');
  const mostra = (v, campo) => (v === null || v === undefined || v === '' ? assente(campo) : typeof v === 'string' ? `«${v}»` : `«${[v.model, v.reasoning && `ragionamento ${v.reasoning}`, v.sort && `ordine dei fornitori ${v.sort}`, v.quality && `qualità ${v.quality}`].filter(Boolean).join(', ')}»`);
  // Una voce del registro riscritta cambia il modello di ogni funzione che la usa (#3435): la sua storia è anche la loro.
  const VOCE = 'modelRegistry.';
  const voceDi = (campo) => (String(campo || '').startsWith(VOCE) ? campo.slice(VOCE.length) : '');
  function quando(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    return ` il ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'numeric' })} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
  }
  const fraseDi = (campo) => (r) => {
    const chi = r.chi === 'owner' ? 'Tu l’hai' : 'Il manutentore l’ha';
    const cosa = r.tipo === 'annullo' ? (servizio(campo) ? 'riportato a prima' : 'riportata a prima') : (servizio(campo) ? 'cambiato' : 'cambiata');
    const conVoce = voceDi(r.campo) ? ` con la voce «${voceDi(r.campo)}»` : '';
    const perche = r.motivo ? ` Perché: ${r.motivo}` : '';
    return `${chi} ${cosa}${conVoce}${quando(r.atMs)}: da ${mostra(r.prima, r.campo)} a ${mostra(r.dopo, r.campo)}.${perche}`;
  };

  // Dal più nuovo: i cambi del campo e quelli delle voci del registro (`nomi`) che usa adesso.
  const cambiDi = (campo, nomi) => righe.filter((r) => r.campo === campo || (voceDi(r.campo) && nomi.includes(voceDi(r.campo))));

  // Le ultime tre, dalla più nuova; il resto lo tiene il registro del manutentore.
  function storia(campo, nomi) {
    if (errore) return `Non riesco a leggere chi l’ha ${servizio(campo) ? 'cambiato' : 'cambiata'} (${errore}). Riapri il menu per riprovare.`;
    const mie = cambiDi(campo, nomi);
    if (!mie.length) return `Nessun cambio registrato per ${servizio(campo) ? 'questo modello' : 'questa funzione'}.`;
    return mie.slice(0, 3).map(fraseDi(campo)).join('\n') + (mie.length > 3 ? `\nE altri ${mie.length - 3} cambi prima.` : '');
  }

  // `applica(valore)`: la pagina mette il valore tornato nella sua riga, senza ridisegnare le altre.
  function voci(campo, applica, nomi) {
    const ultima = errore ? null : cambiDi(campo, nomi)[0];
    if (!ultima) return [];
    const a = mostra(ultima.prima, ultima.campo);
    const titolo = voceDi(ultima.campo) ? `Riporta la voce «${voceDi(ultima.campo)}» a ${a}, per tutto ciò che la usa`
      : servizio(campo) ? `Riporta il modello a ${a}` : `Riporta la funzione a ${a}, per tutti`;
    return [{ testo: 'Torna a prima', titolo, azione: () => annulla(campo, ultima.campo, applica) }];
  }

  // `campo` è la riga del tasto destro, `cambiato` quello che si riporta: lo stesso, o la voce che usa.
  async function annulla(campo, cambiato, applica) {
    // I modelli di supporto hanno la loro riga di stato, sotto il loro Salva.
    const status = document.getElementById(servizio(campo) ? 'mgSmStatus' : 'saveStatus');
    const su = servizio(campo) ? 'riportato' : 'riportata';
    if (status) { status.classList.remove('sn-error'); status.textContent = 'Riporto a prima…'; }
    let r;
    try {
      r = await chrome.runtime.sendMessage({ type: MSG.MODELLI_CAMBI_ANNULLA || 'modelli_cambi_annulla', campo: cambiato });
    } catch (e) {
      r = { ok: false, error: (e && e.message) || String(e) };
    }
    if (!r || !r.ok) {
      if (status) { status.classList.add('sn-error'); status.textContent = `Non l’ho ${su} a prima: ${(r && r.error) || 'il server non ha risposto'}. Riprova dal tasto destro.`; }
      return;
    }
    const tornato = r.campo || cambiato;
    const voce = voceDi(tornato);
    if (voce) window.SN_PREDEFINITI_LETTI?.voce(voce, r.dopo);
    else if (typeof applica === 'function') applica(r.dopo);
    window.SN_PREDEFINITI_LETTI?.segna(tornato);
    const a = mostra(r.dopo, tornato);
    if (status) status.textContent = voce ? `Riportata la voce «${voce}» a ${a}, per tutto ciò che la usa.` : servizio(campo) ? `Riportato a ${a}.` : `Riportata a ${a} per tutti.`;
    await carica();
  }

  // `nomi`: le voci del registro che la riga usa adesso.
  async function apri(e, campo, applica, altre = [], nomi = []) {
    const menu = window.SN_MANAGE_MENU;
    if (!menu) return;
    const { clientX: x, clientY: y } = e;
    // Il registro di adesso, non quello dell'apertura: un salvataggio di questa pagina o un cambio del manutentore a
    // pagina aperta ci sono già (#3180).
    await carica();
    if (servizio(campo) && !errore && !servizi.includes(campo.slice('supportModels.'.length)) && !altre.length) return;
    menu.apri(x, y, [...altre, ...voci(campo, applica)], { spiegazione: storia(campo) });
  }

  window.SN_PREDEFINITI_CAMBI = { carica, apri, voci, storia };
})();
