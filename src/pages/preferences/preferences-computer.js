// Preferenze → Filo e il computer: aggiornamenti, schermo, altre applicazioni, nomi dei file scaricati, Bluetooth, batteria.
// Gli aiuti (`$`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  const { SONDAGGIO_BT, sondaggioBluetooth, sceltaAccesi } = window.SN_CONST;

  let $ = null;
  let persist = null;
  let salvaERiscrivi = null;

  function opzioniOreAggiornamenti() {
    const sel = $('aggiornamentiOgniOre');
    sel.textContent = '';
    for (const h of window.SN_CONST.AGGIORNAMENTI_ORE) {
      const o = document.createElement('option');
      o.value = String(h);
      o.textContent = h === 1 ? 'Ogni ora' : `Ogni ${h} ore`;
      sel.appendChild(o);
    }
    const fermo = $('aggiornamentiFermoMinuti');
    fermo.textContent = '';
    for (const m of window.SN_CONST.AGGIORNAMENTI_FERMO_MINUTI) fermo.appendChild(new Option(m === 60 ? '1 ora' : `${m} minuti`, String(m)));
    window.chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.AGGIORNAMENTO_IN_BREVE }).then((r) => {
      siInstallaDaSolo = !!(r && r.siInstallaDaSolo);
      mostraFermo();
    }).catch(() => {});
  }

  // L'attesa a computer fermo (#4296) non compare dove Filo non sa installarsi (Mac) o a interruttore spento.
  let siInstallaDaSolo = false;
  const mostraFermo = () => { $('aggiornamentiFermo').hidden = !siInstallaDaSolo || !$('aggiornamentiAutomatici').checked; };

  function canaleScelto() {
    const r = document.querySelector('input[name="aggiornamenti-canale"]:checked');
    return r && r.value === 'stabile' ? 'stabile' : 'veloce';
  }

  const canaleSalvato = (s) => (s.aggiornamenti && s.aggiornamenti.canale === 'stabile' ? 'stabile' : 'veloce');

  // #4486 — gli interruttori dell'app File, tutti accesi di serie.
  const APP_FILE = {
    'appFile.attiva': 'appFileAttiva', 'appFile.cercaScrivendo': 'appFileCerca', 'appFile.miniature': 'appFileMiniature',
    'appFile.nomi': 'appFileNomi', 'appFile.clicAllarga': 'appFileClic',
  };

  function valoreDelCampo(k) {
    if (APP_FILE[k]) return $(APP_FILE[k]).checked;
    switch (k) {
      case 'schermo.guarda': return $('schermoGuarda').checked;
      case 'schermo.fotoAllAssistente': return $('schermoFotoAssistente').checked;
      case 'fogli.inFilo': return $('fogliInFilo').checked;
      case 'nomiSensati.scaricamenti': return $('nomiSensatiScaricamenti').checked;
      case 'scaricamenti.riprendiDaSoli': return $('scaricamentiRiprendi').checked;
      case 'archivi.inFilo': return $('archiviInFilo').checked;
      case 'archivi.leggiDentro': return $('archiviLeggiDentro').checked;
      case 'altreApp.enabled': return $('altreAppEnabled').checked;
      case 'aggiornamenti.automatici': return $('aggiornamentiAutomatici').checked;
      case 'aggiornamenti.installa': return $('aggiornamentiInstalla').value === 'chiusura' ? 'chiusura' : 'avvio';
      case 'aggiornamenti.ogniOre': return window.SN_CONST.oreControlloAggiornamenti({ aggiornamenti: { ogniOre: Number($('aggiornamentiOgniOre').value) } });
      case 'aggiornamenti.fermoMinuti': return window.SN_CONST.minutiFermoAggiornamenti({ aggiornamenti: { fermoMinuti: Number($('aggiornamentiFermoMinuti').value) } });
      case 'aggiornamenti.canale': return canaleScelto();
      case 'bluetoothSondaggio': return sondaggioBluetooth($('bluetoothSondaggio').value);
      case 'bluetoothSondaggioFuori': return sondaggioBluetooth($('bluetoothSondaggioFuori').value);
      case 'bluetoothAccesi': return sceltaAccesi($('bluetoothAccesi').value);
      case 'riavvioPc.acceso': return $('riavvioAcceso').checked;
      case 'riavvioPc.minuti': return window.SN_RIAVVIO_PC.normalizza({ minuti: parseFloat($('riavvioMinuti').value) }).minuti;
      case 'riavvioPc.soloAvviso': return $('riavvioSoloAvviso').checked;
      case 'batteriaSuggerimenti': return $('batteriaSuggerimenti').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    if (APP_FILE[k]) return !(s.appFile && s.appFile[k.split('.')[1]] === false);
    switch (k) {
      case 'schermo.guarda': return !!(s.schermo && s.schermo.guarda === true);
      case 'schermo.fotoAllAssistente': return !(s.schermo && s.schermo.fotoAllAssistente === false);
      case 'fogli.inFilo': return !(s.fogli && s.fogli.inFilo === false);
      case 'nomiSensati.scaricamenti': return !!(s.nomiSensati && s.nomiSensati.scaricamenti === true);
      case 'scaricamenti.riprendiDaSoli': return !(s.scaricamenti && s.scaricamenti.riprendiDaSoli === false);
      case 'archivi.inFilo': return !(s.archivi && s.archivi.inFilo === false);
      case 'archivi.leggiDentro': return !(s.archivi && s.archivi.leggiDentro === false);
      case 'altreApp.enabled': return !!(s.altreApp && s.altreApp.enabled === true);
      case 'aggiornamenti.automatici': return !(s.aggiornamenti && s.aggiornamenti.automatici === false);
      case 'aggiornamenti.installa': return s.aggiornamenti && s.aggiornamenti.installa === 'chiusura' ? 'chiusura' : 'avvio';
      case 'aggiornamenti.ogniOre': return window.SN_CONST.oreControlloAggiornamenti(s);
      case 'aggiornamenti.fermoMinuti': return window.SN_CONST.minutiFermoAggiornamenti(s);
      case 'aggiornamenti.canale': return canaleSalvato(s);
      case 'bluetoothSondaggio': return sondaggioBluetooth(s.bluetoothSondaggio);
      case 'bluetoothSondaggioFuori': return sondaggioBluetooth(s.bluetoothSondaggioFuori);
      case 'bluetoothAccesi': return sceltaAccesi(s.bluetoothAccesi);
      case 'riavvioPc.acceso': case 'riavvioPc.minuti': case 'riavvioPc.soloAvviso':
        return window.SN_RIAVVIO_PC.normalizza(s.riavvioPc)[k.split('.')[1]];
      case 'batteriaSuggerimenti': return s.batteriaSuggerimenti !== false;
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    for (const k of Object.keys(APP_FILE)) if (vuole(k)) $(APP_FILE[k]).checked = valoreSalvato(settings, k);
    if (vuole('schermo.guarda')) $('schermoGuarda').checked = !!(settings.schermo && settings.schermo.guarda === true);
    if (vuole('schermo.fotoAllAssistente')) $('schermoFotoAssistente').checked = !(settings.schermo && settings.schermo.fotoAllAssistente === false);
    if (vuole('fogli.inFilo')) $('fogliInFilo').checked = !(settings.fogli && settings.fogli.inFilo === false);
    if (vuole('nomiSensati.scaricamenti')) $('nomiSensatiScaricamenti').checked = !!(settings.nomiSensati && settings.nomiSensati.scaricamenti === true);
    if (vuole('scaricamenti.riprendiDaSoli')) $('scaricamentiRiprendi').checked = valoreSalvato(settings, 'scaricamenti.riprendiDaSoli');
    if (vuole('archivi.inFilo')) $('archiviInFilo').checked = !(settings.archivi && settings.archivi.inFilo === false);
    if (vuole('archivi.leggiDentro')) $('archiviLeggiDentro').checked = !(settings.archivi && settings.archivi.leggiDentro === false);
    if (vuole('altreApp.enabled'))$('altreAppEnabled').checked = !!(settings.altreApp && settings.altreApp.enabled === true);
    if (vuole('aggiornamenti.automatici')) $('aggiornamentiAutomatici').checked = !(settings.aggiornamenti && settings.aggiornamenti.automatici === false);
    mostraFermo();
    if (vuole('aggiornamenti.fermoMinuti')) $('aggiornamentiFermoMinuti').value = String(window.SN_CONST.minutiFermoAggiornamenti(settings));
    if (vuole('aggiornamenti.installa')) {
      $('aggiornamentiInstalla').value = settings.aggiornamenti && settings.aggiornamenti.installa === 'chiusura' ? 'chiusura' : 'avvio';
    }
    if (vuole('aggiornamenti.ogniOre')) $('aggiornamentiOgniOre').value = String(window.SN_CONST.oreControlloAggiornamenti(settings));
    if (vuole('aggiornamenti.canale')) {
      const canale = canaleSalvato(settings);
      for (const r of document.querySelectorAll('input[name="aggiornamenti-canale"]')) r.checked = r.value === canale;
    }
    if (vuole('bluetoothSondaggio')) $('bluetoothSondaggio').value = sondaggioBluetooth(settings.bluetoothSondaggio);
    if (vuole('bluetoothSondaggioFuori')) $('bluetoothSondaggioFuori').value = sondaggioBluetooth(settings.bluetoothSondaggioFuori);
    if (vuole('bluetoothAccesi')) $('bluetoothAccesi').value = sceltaAccesi(settings.bluetoothAccesi);
    if (vuole('batteriaSuggerimenti')) $('batteriaSuggerimenti').checked = settings.batteriaSuggerimenti !== false;
    const riavvio = window.SN_RIAVVIO_PC.normalizza(settings.riavvioPc);
    if (vuole('riavvioPc.acceso')) $('riavvioAcceso').checked = riavvio.acceso;
    if (vuole('riavvioPc.minuti')) $('riavvioMinuti').value = String(riavvio.minuti);
    if (vuole('riavvioPc.soloAvviso')) $('riavvioSoloAvviso').checked = riavvio.soloAvviso;
    spegniRiavvio();
    mostraRiavvioFermo();
  }

  // «Stanotte non riavviare» e il gesto nell'ultimo minuto (#4308): la riga c'è solo finché il riavvio è fermo.
  const riavvioPc = (cosa) => window.chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.RIAVVIO_PC, cosa }).catch(() => null);
  async function mostraRiavvioFermo() {
    const r = await riavvioPc('fermo');
    $('riavvioFermo').hidden = !(r && r.fino);
    $('riavvioFermoTesto').textContent = (r && r.detto) || '';
  }

  // A funzione spenta i minuti e «Avvisami soltanto» non cambiano niente.
  function spegniRiavvio() {
    for (const id of ['riavvioMinuti', 'riavvioSoloAvviso']) $(id).disabled = !$('riavvioAcceso').checked;
  }

  function preparaTendine() {
    for (const o of $('bluetoothSondaggio').options) o.value = SONDAGGIO_BT[o.dataset.modo];
    for (const o of $('bluetoothSondaggioFuori').options) o.value = SONDAGGIO_BT[o.dataset.modo];
    // #2398 — solo Windows sa chiamare i dispositivi Bluetooth: altrove le voci spariscono, come in chat (`fuoriDaWindows`).
    if (window.SN_TASTI.piattaforma() !== 'win32') for (const el of document.querySelectorAll('.solo-windows')) el.hidden = true;
  }

  function ascolta() {
    for (const id of Object.values(APP_FILE)) $(id).addEventListener('change', persist);
    $('schermoGuarda').addEventListener('change', persist);
    $('schermoFotoAssistente').addEventListener('change', persist);
    $('fogliInFilo').addEventListener('change', persist);
    $('nomiSensatiScaricamenti').addEventListener('change', persist);
    $('scaricamentiRiprendi').addEventListener('change', persist);
    $('archiviInFilo').addEventListener('change', persist);
    $('archiviLeggiDentro').addEventListener('change', persist);
    $('altreAppEnabled').addEventListener('change', persist);
    $('aggiornamentiAutomatici').addEventListener('change', persist);
    $('aggiornamentiAutomatici').addEventListener('change', mostraFermo);
    $('aggiornamentiFermoMinuti').addEventListener('change', persist);
    $('bluetoothSondaggio').addEventListener('change', persist);
    $('bluetoothSondaggioFuori').addEventListener('change', persist);
    $('bluetoothAccesi').addEventListener('change', persist);
    $('batteriaSuggerimenti').addEventListener('change', persist);
    $('aggiornamentiInstalla').addEventListener('change', persist);
    $('aggiornamentiOgniOre').addEventListener('change', persist);
    $('aggiornamentiCanale').addEventListener('change', persist);
    $('riavvioAcceso').addEventListener('change', () => { spegniRiavvio(); persist(); });
    $('riavvioSoloAvviso').addEventListener('change', persist);
    salvaERiscrivi(['riavvioMinuti']);
    $('riavvioRiprendi').addEventListener('click', async () => { await riavvioPc('riprendi'); mostraRiavvioFermo(); });
    window.chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.FILO_LIVE_UPDATED) mostraRiavvioFermo(); });
  }

  window.SN_PREF_COMPUTER = {
    init(deps) { ({ $, persist, salvaERiscrivi } = deps); },
    opzioniOreAggiornamenti, preparaTendine, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
