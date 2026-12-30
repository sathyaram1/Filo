package red.filo.app.aree.perte

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import red.filo.app.comune.archivio.RigaNotifica
import red.filo.app.comune.archivio.RigaNotifica.Esito
import red.filo.app.comune.archivio.RigaNotifica.Fine
import red.filo.app.comune.archivio.RigaRisposta
import red.filo.app.comune.archivio.RigaRisposta.Stato

/** Quanti aspettano, e quanto è da parte: un numero sbagliato qui fa perdere una persona. Persone e app sono inventate. */
class ContiTest {
    private val ora = 1_800_000_000_000L
    private var id = 0L
    private fun m(chi: String, testo: String = "Ci sei?", gruppo: String? = null, aspetta: Boolean? = true, chiave: String = gruppo ?: chi) = (++id).let {
        RigaNotifica(it, chiave, "finta.chat", "Messaggi", gruppo ?: chi, chi, null, testo, false, ora - 3_600_000 + it * 1000, app = "Chat Finta", esito = Esito.SUONA, aspetta = aspetta, giorno = "2027-01-15")
    }

    private fun conta(vararg righe: RigaNotifica, risposte: List<RigaRisposta> = emptyList(), segni: Segni = Segni(inizio = 0)) = conversazioni(righe.toList(), risposte, segni, ora) { false }
    private fun quante(vararg righe: RigaNotifica) = conta(*righe).count { it.conta }

    @Test
    fun `tre messaggi della stessa persona fanno uno, la stessa persona in privato e in un gruppo fa due`() {
        val sorella = arrayOf(m("Ada Finta"), m("Ada Finta", "Chi porta mamma?"), m("Ada Finta", "Rispondi!", aspetta = null))
        assertEquals(1, quante(*sorella))
        assertEquals("anche l'ultimo fa parte del discorso", 3, conta(*sorella).single().righe.size)
        assertEquals(2, quante(m("Giulia Finta"), m("Giulia Finta", gruppo = "Reparto B")))
        assertEquals("in un gruppo aspetta solo chi ha chiesto", 1, conta(m("Uno", gruppo = "Classe", aspetta = false), m("Due", gruppo = "Classe"), m("Tre", gruppo = "Classe", aspetta = false)).single().righe.size)
    }

    @Test
    fun `due persone con lo stesso nome restano due`() {
        assertEquals(2, quante(m("Marco", chiave = "a"), m("Marco", chiave = "b")))
    }

    @Test
    fun `un gruppo col nome di una persona è un'altra chat, anche quando ci scrive lei`() {
        val c = conta(m("Sara", "Ciao", chiave = "privata"), m("Sara", "Io no", gruppo = "Sara", chiave = "gruppo"), m("Ugo", "Chi porta la torta?", gruppo = "Sara", chiave = "gruppo"))
        assertEquals(listOf(false to listOf("Ciao"), true to listOf("Io no", "Chi porta la torta?")), c.map { it.gruppo to it.righe.map { r -> r.testo } })
        assertEquals("le risposte di una non finiscono all'altra", 2, c.map { it.base }.toSet().size)
    }

    @Test
    fun `senza risposte pronte la frase dice tutto ciò che si aspetta, e se di uno non si sa si leggono le parole`() {
        val chiede = m("Sara", "Chi porta mamma alla visita?").copy(frase = "Sara chiede chi porta mamma")
        val grazie = m("Sara", "Grazie!!", aspetta = false).copy(frase = "Sara ringrazia")
        assertEquals("Sara chiede chi porta mamma", conta(chiede, grazie).single().frase)
        assertEquals("Sara chiede chi porta mamma. Vuole il pane", conta(chiede, m("Sara", "E il pane?").copy(frase = "Vuole il pane")).single().frase)
        assertNull(conta(chiede, m("Sara", "E il pane?")).single().frase)
    }

    @Test
    fun `letto altrove e tolto escono dal numero e restano nell'elenco, cancellato dal mittente sparisce`() {
        for (fine in listOf(Fine.TOLTA, Fine.TOLTA_DALL_APP, Fine.APERTA, Fine.NON_SI_SA)) {
            val c = conta(m("Ada Finta").copy(fine = fine, apertaIl = ora.takeIf { fine == Fine.APERTA }), m("Bruno Finto"))
            assertEquals("$fine", 1, c.count { it.conta })
            assertEquals("$fine: si ritrova", 2, c.size)
        }
        assertEquals(listOf("Bruno Finto"), conta(m("Ada Finta").copy(nascosta = true, testo = null), m("Bruno Finto")).map { it.nome })
    }

    @Test
    fun `guardando il conto riparte da zero, e chi scrive dopo conta di nuovo`() {
        val prima = m("Ada Finta")
        val segni = Segni(guardato = prima.id, inizio = 0)
        assertEquals(0, conta(prima, segni = segni).count { it.conta })
        assertEquals(1, conta(prima, m("Ada Finta", "Allora?"), segni = segni).count { it.conta })
    }

    @Test
    fun `chi ha avuto risposta non aspetta più, chi scrive ancora sì, e un invio incerto resta in vista`() {
        val prima = m("Ada Finta")
        val base = conta(prima).single()
        fun r(stato: Stato) = RigaRisposta(1, base.base, "finta.chat", "Chat Finta", "Ada Finta", prima.id, base.impronta, testo = "Sì", stato = stato, scritta = ora, cambiata = ora)
        assertTrue(conta(prima, risposte = listOf(r(Stato.MANDATA))).isEmpty())
        assertEquals(listOf(false), conta(prima, risposte = listOf(r(Stato.AFFIDATA))).map { it.conta })
        val dopo = conta(prima, m("Ada Finta", "E domenica?"), risposte = listOf(r(Stato.MANDATA))).single()
        assertEquals(listOf("E domenica?"), dopo.righe.map { it.testo })
        assertNotEquals(base.impronta, dopo.impronta)
        // Dalla tendina, dall'orologio o dall'auto.
        val altrove = prima.copy(rispostaIl = ora)
        assertTrue(conta(altrove).isEmpty())
        assertEquals(listOf("E domenica?"), conta(altrove, m("Ada Finta", "E domenica?")).single().righe.map { it.testo })
    }

    @Test
    fun `prima chi fa una domanda, e in fondo chi ha scritto per ultimo`() {
        val righe = arrayOf(m("Senza domanda"), m("Vecchia"), m("Nuova"))
        val c = conta(*righe)
        val risposte = c.filter { it.nome != "Senza domanda" }.mapIndexed { i, x -> RigaRisposta(i + 1L, x.base, "finta.chat", null, x.nome, x.ultima.id, x.impronta, testo = "Ok", scritta = ora, cambiata = ora) }
        assertEquals(listOf("Vecchia", "Nuova", "Senza domanda"), conta(*righe, risposte = risposte).map { it.nome })
    }

    @Test
    fun `cosa dice la riga nei casi della tabella`() {
        assertEquals("3 per te · 87 da parte", testoDellaRiga(3, 87, nuovo = true, assente = false))
        assertEquals("3 per te", testoDellaRiga(3, 87, nuovo = false, assente = true))
        assertEquals("3 per te", testoDellaRiga(3, 0, nuovo = false, assente = true))
        assertEquals("87 da parte", testoDellaRiga(0, 87, nuovo = true, assente = true))
        assertNull("prima di un'ora", testoDellaRiga(0, 87, nuovo = true, assente = false))
        assertNull(testoDellaRiga(0, 87, nuovo = false, assente = true))
        assertNull(testoDellaRiga(0, 0, nuovo = false, assente = true))
    }
}
