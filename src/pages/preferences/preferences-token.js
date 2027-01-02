// Preferenze → i token estetici (colori, misure, movimento delle icone): una riga per token, applicata dal vivo, col suo ↺.
// Gli aiuti (`$`, `caselle`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  const Bootstrap = window.SN_PAGE_BOOTSTRAP;
  const Tokens = window.SN_THEME_TOKENS;

  let $ = null;
  let MSG = null;
  let caselle = null;
  let contaRipristino = null;
  let flashSaved = null;

  // Gli override dei token estetici vivono in una mappa piatta (REPLACE in storage): un token
  // è «personalizzato» SOLO con un override diretto, non se eredita da una categoria.

  let currentOverrides = {};

  // I default di alcuni token cambiano fra chiaro e scuro: serve il tema risolto su <html>.
  function resolvedTheme() {
    return document.documentElement.dataset.snTheme === 'dark' ? 'dark' : 'light';
  }

  function isColorToken(name) {
    const t = Tokens && Tokens.get(name);
    return !!t && t.type === 'color';
  }

  // I token con una sezione loro, coi nomi a parole: il movimento delle icone e l'aspetto delle schede.
  const SEZIONI = [
    { inizio: 'icone.', box: 'iconeMovimento', hint: 'iconeSavedHint' },
    { inizio: 'schede.', box: 'schedeAspetto', hint: 'schedeAspettoHint' },
  ];
  const sezioneDi = (name) => SEZIONI.find((s) => name.startsWith(s.inizio)) || null;

  // L'hover di una riga a parole; del colore di una famiglia dice le sue pagine.
  function aiutoDi(t) {
    if (!t.famiglia) return t.aiuto || t.label;
    const pagine = window.SN_ASPETTO_SCHEDE.pagineDi(t.famiglia);
    return `Vale per ${pagine.slice(0, -1).join(', ')} e ${pagine[pagine.length - 1]}. Con un colore tuo, Filo lo schiarisce o scurisce sull'icona quanto serve per vederla.`;
  }

  function tokenErrorMsg(name) {
    return Tokens ? Tokens.errorMessage(name) : 'Valore non valido.';
  }

  function renderTokenRow(name) {
    const input = $(`tok-${name}`);
    if (!input || !Tokens) return;
    const row = input.closest('.sn-token-row');
    const eff = Tokens.effectiveValue(name, currentOverrides, resolvedTheme()) || '';
    input.value = eff;
    input.dataset.orig = eff;
    const modified = Tokens.validate(name, currentOverrides[name]);
    row.classList.toggle('sn-token-modified', !!modified);
    row.classList.remove('sn-token-invalid');
    if (isColorToken(name)) {
      const sw = row.querySelector('.sn-token-swatch');
      if (sw) sw.style.background = eff;
    }
    const err = row.querySelector('.sn-token-error');
    if (err) { err.hidden = true; err.textContent = ''; }
  }

  function buildTokenSection() {
    const box = $('tokenCode');
    if (!box || !Tokens) return;
    box.textContent = '';
    for (const s of SEZIONI) if ($(s.box)) $(s.box).textContent = '';
    for (const name of Tokens.names()) {
      const t = Tokens.get(name);
      const sezione = sezioneDi(name);
      const voci = sezione && $(sezione.box);
      const inVoci = !!voci;
      const row = document.createElement('div');
      row.className = 'sn-token-row';
      row.dataset.token = name;
      window.SN_MENU_IMPOSTAZIONI.segna(row, `themeTokens.${name}`, () => resetToken(name));

      const swatch = document.createElement('span');
      swatch.className = 'sn-token-swatch';
      if (t.type !== 'color') swatch.style.visibility = 'hidden';
      if (!inVoci || voci.classList.contains('con-tinte')) row.appendChild(swatch);

      const label = document.createElement('label');
      label.className = 'sn-token-name';
      label.setAttribute('for', `tok-${name}`);
      label.title = inVoci ? aiutoDi(t) : t.label || name;
      label.textContent = !inVoci ? `${name}:` : t.type === 'factor' ? `${t.voce} (da 0 a ${Tokens.FACTOR_MAX})` : t.voce;
      row.appendChild(label);

      const input = document.createElement(t.type === 'scelta' ? 'select' : 'input');
      if (t.type === 'scelta') {
        for (const s of t.scelte) input.add(new Option(s.nome, s.valore));
      } else {
        input.type = 'text';
        input.spellcheck = false;
        input.autocomplete = 'off';
      }
      input.className = 'sn-token-input';
      input.id = `tok-${name}`;
      input.setAttribute('aria-label', t.label || name);
      input.addEventListener('input', (e) => onTokenInput(name, e));
      input.addEventListener('blur', () => {
        const v = input.value.trim();
        if (v !== '' && !Tokens.validate(name, v)) {
          // Valore non valido: errore puntuale, gli altri token intatti, il testo resta
          // correggibile.
          const errEl = row.querySelector('.sn-token-error');
          errEl.hidden = false;
          errEl.textContent = tokenErrorMsg(name);
          row.classList.add('sn-token-invalid');
          return;
        }
        if (!tokenDaSalvare.has(name)) tokenInCorso.delete(name);
        renderTokenRow(name); // canonicalizza al valore effettivo
      });
      row.appendChild(input);

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'sn-token-reset';
      reset.textContent = '↺';
      reset.title = 'Ripristina il predefinito';
      reset.setAttribute('aria-label', `Ripristina ${inVoci ? t.label : name}`);
      reset.addEventListener('click', () => resetToken(name));
      row.appendChild(reset);

      const err = document.createElement('span');
      err.className = 'sn-token-error';
      err.hidden = true;
      err.setAttribute('role', 'alert');
      row.appendChild(err);

      (inVoci ? voci : box).appendChild(row);
      renderTokenRow(name);
    }
  }

  function applyTokensLive() {
    Bootstrap.applyThemeTokens(currentOverrides);
  }

  // Si mandano solo i token toccati qui e il main li posa sulla mappa salvata: un colore chiesto a Filo con la pagina
  // aperta resta al primo ritocco (#592), e il salvataggio parte subito, prima che la scheda si chiuda (#1343.1).
  const tokenDaSalvare = new Set();
  const tokenInCorso = new Set();
  let tokenAzzeraTutti = false;
  // Un token spedito resta di questa pagina finché il main non risponde: l'eco di un cambio partito prima (il tema
  // toccato subito dopo, la chat) lo riporterebbe indietro nel campo.
  const tokenInViaggio = new Map();
  let giriToken = 0;

  async function persistTokens() {
    const biglietto = caselle.spedita('token');
    const tutti = tokenAzzeraTutti;
    const nomi = tutti && Tokens ? Tokens.names() : [...tokenDaSalvare];
    const sezione = !tutti && nomi.length ? sezioneDi(nomi[0]) : null;
    const suaSola = !!sezione && nomi.every((n) => sezioneDi(n) === sezione);
    tokenDaSalvare.clear();
    tokenAzzeraTutti = false;
    if (!nomi.length) return;
    const giro = ++giriToken;
    const modifica = {};
    for (const name of nomi) {
      tokenInViaggio.set(name, giro);
      modifica[name] = Object.prototype.hasOwnProperty.call(currentOverrides, name) ? currentOverrides[name] : null;
      const input = $(`tok-${name}`);
      const v = input ? input.value.trim() : '';
      if (v === '' || !Tokens || Tokens.validate(name, v)) tokenInCorso.delete(name);
    }
    // «Ripristina tutti» sostituisce la mappa: se ne vanno anche i token che questa pagina non conosce.
    const msg = tutti
      ? { type: MSG.UPDATE_SETTINGS, settings: { themeTokens: {} } }
      : { type: MSG.UPDATE_SETTINGS, settings: { themeTokens: modifica }, tokenModifica: true };
    let r = null;
    try { r = await chrome.runtime.sendMessage(msg); } catch (_) {}
    for (const name of nomi) if (tokenInViaggio.get(name) === giro) tokenInViaggio.delete(name);
    if (r && r.ok && r.settings) riallineaToken(r.settings.themeTokens);
    if (caselle.aggiornata('token', biglietto)) flashSaved(soloIcone ? 'iconeSavedHint' : 'tokenSavedHint');
  }

  // Un aggiornamento arrivato da altrove: si ridisegnano i token che l'utente
  // non sta scrivendo qui, gli altri restano come li ha lasciati.
  function riallineaToken(mappa) {
    if (!Tokens) return;
    const salvati = mappa || {};
    const nomi = new Set([...Object.keys(currentOverrides), ...Object.keys(salvati)]);
    const mio = (name) => tokenInCorso.has(name) || tokenDaSalvare.has(name) || tokenInViaggio.has(name);
    for (const name of nomi) {
      if (mio(name)) continue;
      if (Object.prototype.hasOwnProperty.call(salvati, name)) currentOverrides[name] = salvati[name];
      else delete currentOverrides[name];
    }
    for (const name of Tokens.names()) {
      if (!mio(name)) renderTokenRow(name);
    }
  }

  // Ridisegna tutte le righe TRANNE quella in `exceptName`, che l'utente sta editando: serve
  // quando cambia un token-categoria e chi eredita da lui deve mostrare subito il nuovo valore.
  function renderOtherTokenRows(exceptName) {
    if (!Tokens) return;
    for (const name of Tokens.names()) if (name !== exceptName && !tokenInCorso.has(name)) renderTokenRow(name);
  }

  function onTokenInput(name, e) {
    const input = $(`tok-${name}`);
    const row = input.closest('.sn-token-row');
    const err = row.querySelector('.sn-token-error');
    const v = input.value.trim();
    tokenInCorso.add(name);

    // L'errore compare al blur, non mentre si digita: altrimenti lampeggerebbe «non valido» a
    // ogni carattere di un colore scritto a mano. Finché non è valido non si applica nulla.
    err.hidden = true;
    err.textContent = '';
    row.classList.remove('sn-token-invalid');
    if (v !== '' && !Tokens.validate(name, v)) return;

    const canonico = v === '' ? '' : Tokens.normalize(name, v);
    if (canonico === '' || canonico === Tokens.defaultValue(name, resolvedTheme())) {
      // Vuoto o uguale al predefinito del tema corrente: nessun override.
      delete currentOverrides[name];
    } else {
      currentOverrides[name] = canonico;
    }
    row.classList.toggle('sn-token-modified', !!Tokens.validate(name, currentOverrides[name]));
    if (isColorToken(name)) {
      const sw = row.querySelector('.sn-token-swatch');
      if (sw) sw.style.background = Tokens.effectiveValue(name, currentOverrides, resolvedTheme()) || '';
    }
    tokenDaSalvare.add(name);
    renderOtherTokenRows(name);
    applyTokensLive();
    caselle.cambiato('token', e);
  }

  function resetToken(name) {
    contaRipristino({ cosa: 'token', token: name });
    delete currentOverrides[name];
    tokenInCorso.delete(name);
    tokenDaSalvare.add(name);
    renderTokenRow(name);
    renderOtherTokenRows(name); // se era una categoria, aggiorna chi ereditava
    applyTokensLive();
    persistTokens();
  }

  function resetAllTokens() {
    contaRipristino({ cosa: 'tutti_token' });
    currentOverrides = {};
    tokenInCorso.clear();
    tokenAzzeraTutti = true;
    if (Tokens) for (const name of Tokens.names()) renderTokenRow(name);
    applyTokensLive();
    persistTokens();
  }

  function scarta() {
    tokenDaSalvare.clear();
    tokenInCorso.clear();
    tokenAzzeraTutti = false;
  }

  function costruisci(settings) {
    currentOverrides = { ...(settings.themeTokens || {}) };
    buildTokenSection();
  }

  function ascolta() {
    $('resetAllTokens').addEventListener('click', resetAllTokens);

    // Con tema «Come il sistema» il tema risolto cambia quando l'OS passa chiaro↔scuro:
    // ridisegna le righe, o i default mostrati mentirebbero.
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
        if ((window.SN_PAGE_THEME || 'system') !== 'system' || !Tokens) return;
        for (const name of Tokens.names()) renderTokenRow(name);
      });
    }
  }

  window.SN_PREF_TOKEN = {
    init(deps) { ({ $, MSG, caselle, contaRipristino, flashSaved } = deps); },
    costruisci, renderTokenRow, persistTokens, riallineaToken, scarta, ascolta,
  };
})();
