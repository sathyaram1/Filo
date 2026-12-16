// Gestione → «Modelli predefiniti», chi ha servito le ultime richieste dei crediti (#542), accanto ai fornitori esclusi.
// La crea managePredefiniti.js con `SN_PREDEF_SERVITO.crea(...)`; non salva da sé.
// Prove: tests/admin-defaults-editor.spec.mjs.

(function () {
  'use strict';

  // Accanto alla lista, perché un host che comincia a servire male si veda in giorni e non alla prossima corsa del banco
  // di prova. Il giudizio segue la lista com'è sullo schermo, anche prima del salvataggio.
  function crea({ segnalaModifica, makeExcludedRow, collectExcluded, renderExcludedDrift }) {
    const { MSG } = window.SN_MSG;
    const I18n = window.SN_I18N;
    const $ = (id) => document.getElementById(id);

    let servito = null;
    let servitoErrore = '';
    let servitoVolo = 0;

    // Una rilettura tiene l'elenco di prima sullo schermo finché arriva il nuovo: niente righe che spariscono e tornano.
    async function caricaServito() {
      const volo = ++servitoVolo;
      servitoErrore = '';
      if (!servito) renderServito();
      let res;
      try {
        res = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_SERVED_BY });
      } catch (e) {
        console.warn('[manage/predefiniti] chi ha servito:', e?.message || e);
        res = null;
      }
      if (volo !== servitoVolo) return;
      if (res && res.ok && res.servito && typeof res.servito === 'object') servito = res.servito;
      else {
        servito = null;
        const err = res && res.error;
        // Il main manda la causa in parole; un codice arrivato lo stesso (una versione vecchia, un guasto nuovo) va solo nel log.
        const codice = typeof err === 'string' && /\d{3}|[A-Z]{3,}_[A-Z]/.test(err);
        if (codice) console.warn('[manage/predefiniti] chi ha servito:', err);
        servitoErrore = err === 'not_admin' ? I18n.t('admin_defaults_servito_non_owner')
          : codice ? I18n.t('admin_defaults_servito_guasto')
            : err || I18n.t('admin_defaults_servito_nessuna_risposta');
      }
      renderServito();
    }

    function aggiungiEscluso(host) {
      const row = makeExcludedRow(host, { kind: 'unreliable' });
      $('excludedList').appendChild(row);
      renderExcludedDrift();
      segnalaModifica();
      const nota = row.querySelector('.sn-excluded-note');
      if (nota) { nota.scrollIntoView({ block: 'center' }); nota.focus(); }
    }

    function menuServito(e, r) {
      const menu = window.SN_MANAGE_MENU;
      if (!menu) return;
      e.preventDefault();
      const voci = [];
      if (r && r.host && r.violazione !== 'excluded') {
        voci.push({ testo: I18n.t('admin_defaults_servito_escludi', r.host), titolo: I18n.t('admin_defaults_servito_escludi_titolo'), azione: () => aggiungiEscluso(r.host) });
      }
      voci.push({ testo: I18n.t('admin_defaults_servito_rileggi'), azione: () => { caricaServito(); } });
      menu.apri(e.clientX, e.clientY, voci);
    }

    function dataServito(at) {
      const d = new Date(at);
      return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }

    const numeroIt = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });

    function quotaServito(q) {
      const p = q * 100;
      return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
    }

    function renderServito() {
      const stato = $('servitoStato');
      const elenco = $('servitoList');
      if (!stato || !elenco) return;
      elenco.replaceChildren();
      if (servitoErrore) {
        stato.textContent = I18n.t('admin_defaults_servito_errore', servitoErrore);
        const riprova = document.createElement('button');
        riprova.type = 'button';
        riprova.className = 'sn-btn sn-btn-secondary';
        riprova.textContent = I18n.t('admin_defaults_servito_riprova');
        riprova.addEventListener('click', () => { caricaServito(); });
        elenco.appendChild(riprova);
        return;
      }
      if (!servito) { stato.textContent = I18n.t('admin_defaults_servito_attesa'); return; }
      const letti = Number(servito.letti) || 0;
      if (!letti) { stato.textContent = I18n.t('admin_defaults_servito_vuoto'); return; }
      const tutte = letti < (Number(servito.limite) || Infinity);
      stato.textContent = I18n.t(tutte ? 'admin_defaults_servito_tutte' : 'admin_defaults_servito_ultime',
        numeroIt(letti), dataServito(servito.dal) || '—');
      const ul = document.createElement('ul');
      ul.className = 'sn-wallet-scheda-elenco sn-wallet-router';
      for (const r of window.SN_WALLET.chiHaServito(servito.conti, collectExcluded())) {
        const li = document.createElement('li');
        li.classList.toggle('is-flagged', Boolean(r.violazione));
        li.title = r.modelli.map((m) => `${m.modello || '—'}: ${numeroIt(m.n)}`).join('\n');
        const a = document.createElement('span');
        a.textContent = [r.host || I18n.t('admin_defaults_servito_non_detto'), r.fuori].filter(Boolean).join(' · ');
        const b = document.createElement('span');
        b.textContent = `${quotaServito(r.quota)} (${numeroIt(r.n)})`;
        li.append(a, b);
        li.addEventListener('contextmenu', (e) => menuServito(e, r));
        ul.appendChild(li);
      }
      elenco.appendChild(ul);
    }

    return { caricaServito, renderServito, menuServito };
  }

  window.SN_PREDEF_SERVITO = { crea };
})();
