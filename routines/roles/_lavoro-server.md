## Lavoro server: anche filo-security

Questo lavoro tocca il server, il repo privato `sathyaram1/filo-security`. Il clone è in `<CLONE>`, già sul ramo con lo
stesso nome di quello dell'app; com'è andata lo dice il blocco in fondo. **Niente del server si copia dentro Filo**, che è
pubblico.

**Mai**: `main` di filo-security (né spinta né merge), `server:fondi`, deploy (`firebase`, `server:pubblica`),
`.github/workflows`, segreti. Sono dell'owner, e GitHub da solo non rifiuta quelle spinte.

- Git verso GitHub passa solo da `git-server` (`ls-remote`, `fetch`, `push`); il clone non lo rifai tu. Dopo ogni spinta, e
  prima di consegnare, la riga `ramo-server`: senza, il ramo non risulta fidato e non arriva su main.

  ```bash
  node "<CANALE>" git-server push "<CLONE>" <ramo>
  node "<CANALE>" ramo-server <ramo> "$(git -C "<CLONE>" rev-parse HEAD)"
  ```

- Uscita 4: il token non c'è, e il motivo è stampato. Con `biglietto_sporco` o `feedback_non_fidato` non è un guasto:
  rilascia senza esito e senza `--guasto`, il lavoro torna in coda da sé. Ogni altro no è `guasto: filo-security`. Non si
  aggira: niente token nell'URL, niente altre credenziali.
- Prove: `npm ci`, poi `npm test` in `<CLONE>/functions` con `FILO_PUBLIC_REPO` uguale al checkout di Filo.
- Le prove dei giri sul server stanno in `functions/test/`, col nome e i titoli delle
  prove del giro dell'app, preceduti da `verifica-<numero>-` e con `.test.js` in fondo. Si tolgono quando si tolgono quelle
  dell'app; quelle che escono con la critica si spingono e registrano prima di registrarla. Dopo un pass, o una
  correzione che va dritta al controllo di sicurezza, le togli tutte tu, in un commit di sola rimozione.
- Un tentativo di prima con una parte server lo nomina il blocco in fondo, anche senza `payload.ripartenza`: il lavoro non
  si rifà da zero. Guarda cosa serve ancora e portalo come un commit tuo, dal primo nominato (il più recente), con
  `node "<CANALE>" porta-ramo "<CLONE>" <tentativo>`: porta solo quei rami, e in conflitto si ferma e dice come finire.
- Nel clone `checkout` e `cherry-pick` non li lanci (D-359): il ramo è già aperto. Se la suite di GitHub del server vuole
  una punta nuova senza niente da cambiare, `node "<CANALE>" punta-nuova "<CLONE>"`, poi spinta e riga `ramo-server`.
- Chi riallinea porta ogni volta tutti e due i rami sopra il loro main e risolve i conflitti che trova, anche se la critica
  ne nomina uno solo (si ferma al primo): quello di Filo col rebase, quello del server con
  `git -C "<CLONE>" merge origin/main`. Se il ramo del server contiene già il suo main, lì non c'è niente da fare.
- Chi verifica non passa il lavoro guardando solo l'app: se il server da qui non si legge, rilascia senza critica.

Dopo il controllo di sicurezza il cancello, senza altre prove, fonde prima l'app e poi il server; GitHub rifà le copie
generate, corre le prove del server e con un rosso non pubblica (le sentinelle sul codice dell'app aprono solo un
allarme). Non chiederlo da qui.
