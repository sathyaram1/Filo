// Verifica #3583, giro 2: i casi che stanno in Kotlin, rossi su questo ramo. Usano l'impianto di CompitoTest
// (android/app/src/test, area browserazioni): si incollano in fondo a quella classe e si lanciano con
// `npm run android:test -- --tests "*CompitoTest*"`.

    @Test
    fun `r4 chi chiede un'informazione la legge anche se per arrivarci ha detto un sì`() {
        cose[1] = Cosa("Cena", "invio")
        prepara({ usa(TOCCA, "rif" to 1) }, { usa(FINITO, "risposta" to "Il primo tavolo libero è alle 21:30") })
        davantiA(EMMA)
        chiede("a che ora c'è posto a cena?")
        tocca("Sì")
        assertTrue(fine, "21:30" in fine)
    }

    @Test
    fun `r6 una risposta che si capisce solo dal filo arriva al lavoro com'è stata capita`() {
        cose[1] = Cosa("Nome")
        prepara({ usa(CHIEDI, "domanda" to "A che nome?") }, { letto -> usa(COMPILA, "campi" to JSONObject().put("1", if ("Verdi" in letto) "Verdi" else "?").toString()) })
        davantiA(EMMA)
        chiede("prenota")
        chiede("il solito", compito = "Verdi", fare = "continua")
        assertEquals("Verdi", scritti["Nome"])
    }
