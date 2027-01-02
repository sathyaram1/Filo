// Le voci del cambio automatico della rete Wi-Fi (#4309), a parole: acceso o spento, i due tempi, lo storico, le reti a
// cui Filo non passa da solo. Le usa preferences.js; i limiti sono quelli di reteMigliore.js.

(function (global) {
  'use strict';

  const { parsePrefBool, predefinito, durataDetta } = global.SN_PREFERENZE_COMUNI;
  if (!global.SN_RETE_MIGLIORE && typeof require === 'function') require('./reteMigliore.js');
  const { LIMITI } = global.SN_RETE_MIGLIORE;

  // Su Mac il sistema non dà a Filo le reti in vista: il cambio da solo non c'è, resta lo storico.
  function suMac() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI.piattaforma() === 'darwin';
  }

  const tempo = (k, nome, aiuto, keys) => ({
    nascosta: suMac,
    scrive: [`reteMigliore.${k}`], aiuto: `secondi ${LIMITI[k][0]}-${LIMITI[k][1]} (${aiuto})`, keys, costo: 1,
    build(v) {
      const n = predefinito(v) ? global.SN_CONST.DEFAULT_SETTINGS.reteMigliore[k] : durataDetta(v, 's');
      if (n == null || n.rifiuto) return n;
      const s = Math.round(n);
      const [min, max] = LIMITI[k];
      if (s < min || s > max) return { rifiuto: `${s} s è fuori dai limiti: da ${min} a ${max} secondi` };
      return { partial: { reteMigliore: { [k]: s } }, label: `${nome} → ${s} s` };
    },
  });

  const VOCI = [
    {
      nascosta: suMac,
      scrive: ['reteMigliore.attivo'],
      aiuto: 'true | false (quando la rete Wi-Fi in uso va male, Filo passa da solo a una conosciuta che va meglio; mai a hotspot, reti a consumo, aperte o nuove)',
      keys: ['passa_alla_rete_migliore', 'passa da solo alla rete migliore', 'cambia rete da solo', 'cambio automatico della rete', 'cambio rete automatico', 'rete migliore', 'retemigliore.attivo'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { reteMigliore: { attivo: b } }, label: `Passa da solo alla rete Wi-Fi migliore → ${b ? 'acceso' : 'spento'}` };
      },
    },
    tempo('attesaS', 'Filo cambia rete se va male da', 'da quanto la rete va male prima che Filo ne scelga un\'altra',
      ['attesa_cambio_rete', 'dopo quanto cambia rete', 'attesa prima di cambiare rete', 'retemigliore.attesas']),
    tempo('attesaChiamataS', 'In chiamata Filo cambia rete se non risponde niente da', 'in chiamata, da quanto non risponde più niente prima che Filo cambi rete; una rete solo lenta in chiamata non si tocca',
      ['attesa_cambio_rete_in_chiamata', 'dopo quanto cambia rete in chiamata', 'retemigliore.attesachiamatas']),
    {
      scrive: ['reteMigliore.storico'],
      aiuto: 'true | false (Filo ricorda sul computer come va ogni rete Wi-Fi: velocità, risposte, cadute per ora del giorno; spento non registra più niente, e quello già salvato si cancella con computer(wifi) e cancella_storico)',
      keys: ['storico_reti', 'storico delle reti', 'tieni lo storico delle reti', 'storico wi-fi', 'storico del wi-fi', 'retemigliore.storico'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { reteMigliore: { storico: b } }, label: `Storico delle reti Wi-Fi → ${b ? 'acceso' : 'spento'}` };
      },
    },
  ];

  global.SN_PREFERENZE_RETE = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
