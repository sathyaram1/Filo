// Preferenze → colore identità delle schede: una riga per parametro di shared/tabColor.js, clampata e applicata live; ↺ per
// uno, il bottone in fondo per tutti. Il ↺ torna alla partenza di adesso, quella dell'owner compresa (#3072).
(function () {
  'use strict';

  const TabColor = window.SN_TAB_COLOR;
  const parametri = () => ((TabColor && TabColor.IDENTITY_PARAM_META) || []);
  const metaDi = (key) => parametri().find((m) => m.key === key) || null;
  const percorsoDi = (key) => `tabColor.${key}`;
  const partenzaDi = (m) => {
    const v = window.SN_PARTENZE ? window.SN_PARTENZE.valore(percorsoDi(m.key)) : undefined;
    return Number.isFinite(v) ? v : m.def;
  };

  // `$`, `cifre`, `caselle`, `contaRipristino`, `flashSaved`: gli aiutanti della pagina (preferences.js).
  window.SN_PREF_COLORE_SCHEDE = ({ $, cifre, caselle, contaRipristino, flashSaved }) => {
    let valori = {};
    // Come per i token: si mandano solo i parametri toccati qui, e quelli che
    // l'utente sta scrivendo non si riscrivono da sotto (#592).
    const daSalvare = new Set();
    const inCorso = new Set();

    function costruisci(salvati) {
      valori = TabColor ? TabColor.clampParams(salvati || {}) : { ...(salvati || {}) };
      const box = $('tabColorCode');
      if (!box) return;
      box.textContent = '';
      for (const m of parametri()) {
        const row = document.createElement('div');
        row.className = 'sn-token-row';
        row.dataset.param = m.key;
        window.SN_MENU_IMPOSTAZIONI.segna(row, percorsoDi(m.key), () => azzera(m.key));

        // Nessun campione colore qui: occupa lo spazio (allineamento con i token).
        const spacer = document.createElement('span');
        spacer.className = 'sn-token-swatch';
        spacer.style.visibility = 'hidden';
        row.appendChild(spacer);

        const label = document.createElement('label');
        label.className = 'sn-token-name';
        label.setAttribute('for', `tabcol-${m.key}`);
        label.title = m.comment || m.label;
        label.textContent = `${m.key}:`;
        row.appendChild(label);

        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'sn-token-input';
        input.id = `tabcol-${m.key}`;
        input.min = String(m.min);
        input.max = String(m.max);
        input.step = String(m.step);
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.setAttribute('aria-label', `${m.label} (${cifre(m.min)}–${cifre(m.max)})`);
        input.addEventListener('input', (e) => scritto(m.key, e));
        input.addEventListener('blur', () => {
          if (!daSalvare.has(m.key)) inCorso.delete(m.key);
          mostra(m.key);
        });
        row.appendChild(input);

        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'sn-token-reset';
        reset.textContent = '↺';
        reset.setAttribute('aria-label', `Ripristina ${m.key}`);
        reset.addEventListener('click', () => azzera(m.key));
        row.appendChild(reset);

        const help = document.createElement('span');
        help.className = 'sn-token-error';
        help.hidden = false;
        help.style.color = 'var(--sn-muted, #888)';
        help.style.gridColumn = '2 / -1';
        help.textContent = `intervallo ${cifre(m.min)}–${cifre(m.max)} · ${m.comment}`;
        row.appendChild(help);

        box.appendChild(row);
        mostra(m.key);
      }
    }

    function mostra(key) {
      const input = $(`tabcol-${key}`);
      const m = metaDi(key);
      if (!input || !m) return;
      const v = Number(valori[key]);
      const val = Number.isFinite(v) ? v : partenzaDi(m);
      input.value = String(val);
      const row = input.closest('.sn-token-row');
      if (!row) return;
      row.classList.toggle('sn-token-modified', val !== partenzaDi(m));
      row.querySelector('.sn-token-reset').title = `Torna alla partenza (${cifre(partenzaDi(m))})`;
    }

    function scritto(key, e) {
      const input = $(`tabcol-${key}`);
      const m = metaDi(key);
      if (!input || !m) return;
      inCorso.add(key);
      let n = parseFloat(String(input.value).replace(',', '.'));
      if (!Number.isFinite(n)) return; // campo intermedio (vuoto/"-"): non salvare ora
      n = Math.max(m.min, Math.min(m.max, n));
      if (m.step >= 1) n = Math.round(n);
      valori[key] = n;
      daSalvare.add(key);
      const row = input.closest('.sn-token-row');
      if (row) row.classList.toggle('sn-token-modified', n !== partenzaDi(m));
      caselle.cambiato('tabColor', e);
    }

    function allaPartenza(keys) {
      for (const key of keys) {
        const m = metaDi(key);
        if (!m) continue;
        valori[key] = partenzaDi(m);
        inCorso.delete(key);
        daSalvare.add(key);
        mostra(key);
      }
      salva(keys.map(percorsoDi));
    }
    function azzera(key) {
      contaRipristino({ cosa: 'colore_schede', parametro: key });
      allaPartenza([key]);
    }
    function azzeraTutti() {
      contaRipristino({ cosa: 'tutto_colore_schede' });
      allaPartenza(parametri().map((m) => m.key));
    }

    function salva(partenza = []) {
      caselle.spedita('tabColor');
      if (TabColor) valori = TabColor.clampParams(valori);
      const parte = {};
      for (const key of daSalvare) {
        if (Object.prototype.hasOwnProperty.call(valori, key)) parte[key] = valori[key];
        const n = parseFloat(String(($(`tabcol-${key}`) || {}).value || '').replace(',', '.'));
        if (Number.isFinite(n)) inCorso.delete(key);
      }
      daSalvare.clear();
      if (!Object.keys(parte).length) return;
      chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { tabColor: parte }, partenza });
      flashSaved('tabColorSavedHint');
    }

    function riallinea(salvati) {
      if (!TabColor) return;
      const fresh = TabColor.clampParams(salvati || {});
      for (const m of parametri()) {
        if (inCorso.has(m.key) || daSalvare.has(m.key)) continue;
        valori[m.key] = fresh[m.key];
        mostra(m.key);
      }
    }

    return {
      costruisci, riallinea, azzeraTutti, salva: () => salva(),
      ridisegna: () => riallinea(valori),
      scarta: () => { daSalvare.clear(); inCorso.clear(); },
    };
  };
})();
