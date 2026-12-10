# Prima dove punta, poi chi guarda

[← Tutti i pattern](../PATTERNS.md)

**Regola.** In un canale che riceve un indirizzo arrivato da fuori, il
controllo della PROVENIENZA viene prima di quello dell'identità di chi chiede.
Un indirizzo che non è di Filo riceve la stessa risposta per tutti — «non è
roba mia» — e la riceve senza che Filo dica altro su di lui: non che è
arrivato, non che è al sicuro, non che è cifrato.

E la seconda metà, che vale anche quando l'indirizzo È di Filo: **Filo dice
solo ciò che ha guardato**. Riconoscere la forma di un indirizzo non è aver
visto il file. Se il canale non ha scaricato e decifrato quei byte, la risposta
dice l'unica cosa vera in ogni caso — chi lo apre — e non che è arrivato né come
viaggia.

Con l'identità davanti nascono due risposte diverse per la stessa domanda: chi
ha i permessi si vede controllare l'indirizzo, chi non li ha riceve una frase
scritta per il caso normale — e quella frase, davanti a un indirizzo
inventato, diventa una bugia che Filo firma.

## Il caso che l'ha fatta nascere

Verifica del feedback #582, giro 4. Gli allegati di una segnalazione si aprono
passando dal main, che li scarica e li decifra. Il canale guardava prima chi
stava guardando: a chi non riceve le segnalazioni rispondeva subito «allegato
consegnato: lo apre solo chi riceve le segnalazioni, perché viaggia cifrato con
la sua chiave», e solo dopo, nel ramo di chi le riceve, confrontava l'indirizzo
col deposito di Filo.

L'indirizzo di un allegato però non lo sceglie Filo: sta dentro la
segnalazione, e una segnalazione la manda chiunque, anche senza account e senza
avere Filo installato. Quindi bastava dichiarare un allegato che punta al
proprio sito perché Filo scrivesse, nel riquadro che ogni tester apre per
leggere le segnalazioni di tutti, che quel file era stato consegnato e viaggiava
cifrato. Non era mai entrato nel deposito. Due porte, stessa causa: il
segnaposto dello screenshot («allegato consegnato») e la pillola del documento
(«(consegnato)», col motivo nell'hover).

È la coda della famiglia dei giri 1-3 dello stesso feedback — un indirizzo che
arriva da fuori e che Filo tratta come proprio. Tolto il clic (giro 2) e
sistemata la scritta del collegamento (giro 3), restava la PAROLA: Filo che
avvalora un pezzo di interfaccia costruito da chi ha mandato la segnalazione.

**Giro 5: metà misura.** Spostare il controllo davanti non bastava, perché
guarda la FORMA dell'indirizzo e non se quell'oggetto sia mai arrivato. Un
indirizzo scritto come quelli del deposito di Filo — che non richiede di
caricare niente, né di avere un account — si riprendeva la frase intera:
«consegnato», e «viaggia cifrato con la chiave di chi riceve le segnalazioni».
Da quel lato l'esistenza non è controllabile e non deve esserlo: senza il
download token il deposito risponde 403 sia per un oggetto che c'è sia per uno
che non c'è (misurato col motore vero delle regole). Quindi la frase è scesa a
ciò che regge in ogni caso, «questo allegato lo apre solo chi riceve le
segnalazioni», e il segnaposto dice «riservato» invece di «consegnato».

**Giro 6: il canale rispondeva giusto, una pagina buttava via la risposta.**
Il controllo sta nel canale perché il canale è uno solo — ma le pagine che
mostrano una segnalazione sono due, e la cura era stata scritta in una sola. Il
riquadro dei feedback leggeva `soloDestinatario` e diceva «riservato»; la
Gestione lo ignorava e teneva la sua frase di prima, «immagine non
disponibile», che fa sembrare un guasto quello che è soltanto roba di qualcun
altro — e la pillola di un documento arrivava identica a una che si apre,
rispondendo solo dopo il clic. Stessa segnalazione, stesso allegato, stesso
utente, due risposte diverse a seconda di dove la guardavi. Gestione non è una
pagina nascosta: sta nell'elenco delle app accanto a Editor e Feedback, senza
filtri.

**Avere una fonte unica non basta: va USATA da tutte le superfici.** Una
risposta calcolata bene e scartata da chi la riceve è indistinguibile dal non
averla calcolata. Quando si aggiunge un campo a una risposta condivisa, il
lavoro finisce quando ogni chiamante lo legge — non quando il primo lo legge.

## I tentativi sbagliati

- **Cambiare la frase.** Ammorbidirla («l'allegato potrebbe essere stato
  consegnato») la rende solo più vaga per tutti, compreso il mittente vero a cui
  serviva esatta. Il difetto non è la frase: è che veniva detta senza guardare.
- **Controllare l'indirizzo nella pagina.** Le pagine che mostravano un allegato
  erano due (il riquadro dei feedback e la Gestione) e diventavano due strade
  per la stessa cosa: è esattamente la forma del difetto del giro 2, dove una
  delle due non guardava niente. Il controllo sta nel canale, che è uno.
- **Confrontare l'host con una regex.** Vedi
  [Una credenziale si manda all'indirizzo esatto, non all'host](una-credenziale-si-manda-all-indirizzo-esatto-non-all-host.md):
  l'indirizzo si parsa e si confronta per intero, deposito compreso.

## Dove vive

- Il canale degli allegati in `src/main/services/handlers/auth.js`
  (`FEEDBACK_DECRYPT_IMAGE`): `SN_FEEDBACK.isAttachmentUrl` prima di
  `auth.isAdmin()`.
- La pagina che lo dice: `src/pages/manage/manage.js`, che legge
  `soloDestinatario` dalla risposta del canale.
- Guardie, in `tests/feedback-allegato-del-mittente.spec.mjs`: «Gestione non
  avvalora un allegato che punta fuori dal deposito di Filo» (screenshot e
  documento: niente «riservato», nessun clic porta all'indirizzo) e «Gestione
  dice dell'allegato chi lo apre, prima del clic» (un indirizzo del deposito:
  dice chi lo apre e nient'altro). Il riconoscimento dell'indirizzo sta in
  `tests/unit/storageRulesAllegati.test.mjs`. Il riquadro dei feedback è tolto
  (#1051): una pagina nuova che mostra allegati prende le stesse due prove.
