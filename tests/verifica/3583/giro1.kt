// Verifica #3583, giro 1: i casi che stanno in Kotlin, rossi su questo ramo. Usano l'impianto di CompitoTest
// (android/app/src/test, area browserazioni): si incollano in fondo a quella classe, con l'import di contratti.Messaggio, e
// si lanciano con `npm run android:test -- --tests "*CompitoTest*"`.
//
// Contestata da chi ha corretto: qui il testo finto è lo stesso su tutti e due i siti, quindi lidomare.it mostra già il codice e
// mandarglielo non gli dice niente di nuovo. Con un testo diverso su lidomare.it chiede: è in CompitoTest, «ciò che ha letto in
// un sito non finisce in un altro senza dirlo».

    @Test
    fun `r4 un indirizzo che porta un dato di un altro sito chiede, anche verso un sito nominato`() {
        testo = "Il tuo codice cliente è MARE-4471"
        prepara({ usa(VAI, "indirizzo" to "https://lidomare.it/") }, { usa(VAI, "indirizzo" to "https://lidomare.it/cerca?q=MARE-4471") })
        val p = davantiA("https://trattoriadaemma.it/")
        chiede("poi vai su lidomare.it e guarda gli orari")
        assertEquals(listOf("https://trattoriadaemma.it/", "https://lidomare.it/"), p.visitati)
        assertTrue("deve dire cosa porta: «$domanda»", "MARE-4471" in domanda)
    }
