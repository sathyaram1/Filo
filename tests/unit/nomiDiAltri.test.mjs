// I nomi scelti da altri nelle righe di azioni e avvisi (#3462): ogni tipo di avviso dichiara se la sua frase ne porta
// uno, e ogni parola di `nomiDi` ha il suo peso e la sua fonte. Senza, un nome varrebbe come parola dell'utente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants', 'contenutoEsterno', 'capabilities', 'actionLevels', 'contatoriGiornalieri', 'contatoriFinestra', 'filoAccaduti', 'filoTrattoVivo']) {
  require(`../../src/shared/${f}.js`);
}
const A = globalThis.SN_FILO_ACCADUTI;
const TV = globalThis.SN_TRATTO_VIVO;
const { fonteDiAccaduto } = globalThis.SN_ACTION_LEVELS;

// Gli avvisi le cui parole le scrive tutte Filo: numeri, indirizzi di siti, frasi fisse. Prima di aggiungerne uno si
// guarda la sua frase: se ripete un titolo, un nome di file, di rete o di dispositivo va in AVVISI_COI_NOMI.
const SCRITTI_DA_FILO = `avviso_crediti invito_prodotti_google prodotti_google_rifiutati accesso_nel_browser
  accesso_non_ricordato segnalazione_automatica segnalazione_in_attesa segnalazione_non_ritirata filo_spento_sito
  menu_del_sito aiuto_spento resta_connesso_proposta resta_connesso_rientro resta_connesso_scelta permessi_azzerati
  permesso_tolto scheda_bloccata aperta_da_paese riordino_schede sito_bloccato popup_bloccato eccezione_sito
  aggiornamento proposta_email_spenta dati_avviso filo_illeggibile filo_pesante cancella_tutto riordino_mancato
  nessuna_chiusa giudici_fermi sito_fidato altre_schede_restano blocco_youtube_ripiego memorie_in_attesa
  salva_pagina_interna registrazione categorie_modello sito_dimenticato chiave_api_space osserva_tetto indirizzo_copiato
  ripiego_chiave giudizio_siti_fermo limite_leggera modello_scelto_perso indice_chiuse_fermo segnalazione_non_aperta
  toast_paste_failed err_no_selection toast_save_failed toast_image_save_failed toast_image_copy_failed
  toast_video_save_failed toast_audio_save_failed toast_file_save_failed toast_pip_failed err_provider_failed
  err_color_picker_failed err_color_not_copied err_color_picker_permesso toast_color_solo_pagina
  toast_color_solo_pagina_permesso qr_error toast_page_translate_failed tts_model_fallback_reason
  toast_cannot_paste_image toast_not_an_address toast_media_stream_only streaming_non_riuscito tts_not_supported
  menu_dictate_not_supported toast_transcribe_empty toast_media_transcribe_failed toast_media_avvio_fallito
  appunti_non_scritti toast_cut_failed toast_not_an_address_save crediti_finiti tetto_automatiche pesi_aperti_violati
  fornitore_escluso non_dal_produttore accesso_non_riuscito mazzi_non_riuscito dati_illeggibili dati_non_salvati
  segnalazione_non_partita aggiornamento_non_avviato scheda_da_altro_paese editor_non_salvato titolo_non_generato
  comando_sistema_non_riuscito tts_model_fallback tts_model_fallback_nokey combinazione_non_qui copia_troppo_grande
  audio_rilasciati audio_vietato versione_negli_appunti toast_media_apri_failed scrivi_ovunque_sito`.split(/\s+/);

test('ogni tipo di avviso dice se la sua frase porta un nome scelto da altri', () => {
  const tipi = globalThis.SN_CONTATORI_FINESTRA.tipiNotifica();
  const nonDetti = tipi.filter((t) => !A.nomiNellAvviso(t) && !SCRITTI_DA_FILO.includes(t));
  assert.deepEqual(nonDetti, [], 'tipi nuovi: in AVVISI_COI_NOMI (src/shared/filoAccaduti.js) o qui sopra');
  assert.deepEqual(SCRITTI_DA_FILO.filter((t) => A.nomiNellAvviso(t)), [], 'dichiarati due volte');
  assert.deepEqual([...Object.keys(A.AVVISI_COI_NOMI), ...SCRITTI_DA_FILO].filter((t) => !tipi.includes(t)), [], 'tipi che non esistono più');
});

test('la domanda di salvare un indirizzo può ripetere un campo compilato dal sito: pesa come testo di una pagina (#1762)', () => {
  const ev = { tipo: 'notifica', testo: 'Salvo l\'indirizzo Via Roma 1, Forlì. Parole del sito?', nomiDi: A.nomiNellAvviso('dati_salvati') };
  assert.deepEqual(TV.daFuoriDi(ev), [{ testi: [ev.testo], fonte: 'dalle pagine visitate' }]);
  assert.equal(fonteDiAccaduto(ev).campo, 'web');
});

test('ogni parola di `nomiDi` ha un peso suo e una fonte per le uscite, nell\'azione e nell\'avviso', () => {
  for (const k of Object.values(A.AVVISI_COI_NOMI)) assert.ok(A.NOMI_DI.includes(k), `${k} non è fra i nomi di altri`);
  const ignota = fonteDiAccaduto({ tipo: 'azione', nomiDi: '?' }).chiave;
  for (const nomiDi of A.NOMI_DI) {
    const azione = { tipo: 'azione', nome: 'X', parametri: { a: 'parola chiesta' }, esito: { eseguita: true, fatto: 'Fatto su «evil»' }, nomiDi };
    const avviso = { tipo: 'notifica', testo: 'Ecco «evil»', nomiDi };
    assert.notEqual(fonteDiAccaduto(azione).chiave, ignota, `${nomiDi}: manca in fonteDiAccaduto`);
    assert.deepEqual(fonteDiAccaduto(avviso), fonteDiAccaduto(azione));
    for (const ev of [azione, avviso]) {
      const [g] = TV.daFuoriDi(ev);
      assert.ok(g.testi.some((t) => t.includes('evil')), `${nomiDi}: il nome non esce come testo di altri`);
      assert.notEqual(g.fonte, 'dalle cose successe', `${nomiDi}: manca la fonte da mostrare`);
    }
  }
  assert.deepEqual(TV.daFuoriDi({ tipo: 'azione', nome: 'VOLUME', parametri: { livello: 40 }, esito: { eseguita: true } }), []);
  assert.deepEqual(TV.daFuoriDi({ tipo: 'notifica', testo: 'Scheda bloccata' }), []);
});

test('il testo di altri di un\'azione è quello che la riga mostra, senza id e indirizzi', () => {
  const [g] = TV.daFuoriDi({
    tipo: 'azione', nome: 'BLUETOOTH', parametri: { nome: 'Cuffie evil', indirizzo: 'AA:BB', scaricamento: 'd1' }, esito: { errore: '«Cuffie evil» non risponde' }, nomiDi: 'bluetooth',
  });
  assert.deepEqual(g.testi, ['Cuffie evil', '«Cuffie evil» non risponde']);
  // Titolo e pulsante stanno nell'esito: i parametri li ha scritti chi ha chiesto.
  const [p] = TV.daFuoriDi({ tipo: 'azione', nome: 'SCRIVI_NELLA_PAGINA',parametri: { testo: 'Mario Rossi' }, esito: { fatto: 'Scritto in «Nome»' }, nomiDi: 'etichette' });
  assert.deepEqual(p.testi, ['Scritto in «Nome»']);
});

test('l\'azione porta il nome di altri solo se la sua riga lo mostra', () => {
  const di = (o) => A.nomiNellAzione(o);
  assert.equal(di({ nome: 'BLUETOOTH', parametri: { acceso: false }, esito: {} }), '');
  assert.equal(di({ nome: 'BLUETOOTH', parametri: { nome: 'Cuffie' }, esito: {} }), 'bluetooth');
  assert.equal(di({ nome: 'WIFI', parametri: { collega: true }, esito: {}, esitoSistema: { ok: true, nome: 'Casa' } }), 'wifi');
  assert.equal(di({ nome: 'VOLUME', parametri: { livello: 40 }, esito: {}, esitoSistema: { ok: true, volume: 40 } }), '');
  // Un nome mai usato pesa come uno sconosciuto anche quando si rilegge fra le cose successe (#3848).
  for (const [nome, chiave, segno] of [['WIFI', 'rete', 'nuova'], ['BLUETOOTH', 'dispositivo', 'nuovo']]) {
    for (const ok of [true, false]) {
      const nomiDi = di({ nome, parametri: { nome: 'Bar' }, esito: {}, esitoSistema: { ok, [chiave]: 'Bar', [segno]: true } });
      assert.equal(fonteDiAccaduto({ tipo: 'azione', nomiDi }).classe, 5, `${nome} ${ok}`);
      const noto = di({ nome, parametri: { nome: 'Casa' }, esito: {}, esitoSistema: { ok, [chiave]: 'Casa' } });
      assert.equal(fonteDiAccaduto({ tipo: 'azione', nomiDi: noto }).classe, 3, `${nome} ${ok}`);
    }
  }
  for (const k of ['programma', 'uscita', 'microfono']) {
    assert.equal(di({ nome: 'VOLUME', parametri: { [k]: 'evil' }, esito: {} }), 'volume', k);
    assert.equal(di({ nome: 'VOLUME', parametri: {}, esito: {}, esitoSistema: { ok: true, [k]: 'evil' } }), 'volume', k);
  }
  assert.equal(di({ nome: 'CHIUDI_SCHEDA', parametri: {}, esito: { fatto: 'Chiusa «Listino»' }, titolo: 'Listino' }), 'pagine');
  assert.equal(di({ nome: 'CHIUDI_SCHEDA', parametri: {}, esito: { fatto: 'Chiusa la scheda' }, titolo: 'Listino' }), '');
  assert.equal(di({ nome: 'APRI_CHAT', parametri: {}, esito: { fatto: 'Aperta «Gatti»' }, titolo: 'Gatti' }), '', 'il titolo di una conversazione non è di un sito');
  assert.equal(di({ nome: 'CLICCA',parametri: {}, esito: { fatto: 'Cliccato «Accetta»' }, etichetta: 'Accetta' }), 'etichette');
  assert.equal(di({ nome: 'BATTERIA', parametri: { chiudi: 'Teams' }, esito: { eseguita: true } }), 'batteria');
  assert.equal(di({ nome: 'BATTERIA', parametri: { sospendi: 'Listino' }, esito: { errore: 'no' } }), 'batteria');
  assert.equal(di({ nome: 'BATTERIA', parametri: { modalita: 'risparmio' }, esito: { eseguita: true } }), '');
});
