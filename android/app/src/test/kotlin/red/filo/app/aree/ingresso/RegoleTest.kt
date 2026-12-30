package red.filo.app.aree.ingresso

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import red.filo.app.comune.SenzaAree
import red.filo.app.comune.contratti.ModelloDelPosto

private const val GRANDE = "anthropic/claude-opus-9"

/** Ciò che si legge da fuori: un invito dentro un messaggio, e le scelte dell'owner. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class RegoleTest {
    @Test
    fun `un invito si riconosce, e una frase qualunque resta una domanda`() {
        for (testo in listOf("https://filo.red/i/ABCD-2345", "filo.red/i/abcd2345?x=1", "filo://invito/ABCD2345", "ABCD-2345", " abcd-2345 ", "Abcd-2345", "il tuo invito è ABCD-2345, a presto")) {
            assertEquals(testo, listOf("ABCD2345"), invitoEvidente(testo))
        }
        for (testo in listOf("", "   ", "ciao come", "chiama Anna 3331-2222", "codice ABCD-2345 del pacco", "invito a cena", "buon anno", "ABCDEFGH", "https://altro.esempio.it/i/ABCD-2345", "ABCD-0O1I", "🎉".repeat(5_000))) {
            assertEquals(testo.take(40), emptyList<String>(), invitoEvidente(testo))
        }
        // La tastiera scrive minuscolo: chi aspetta un posto non ha altro da fare con un codice, chi ce l'ha potrebbe chiederne.
        assertEquals(emptyList<String>(), invitoEvidente("abcd2345"))
        for (testo in listOf("abcd2345", "Abcd 2345")) assertEquals(testo, listOf("ABCD2345"), invitoEvidente(testo, inAttesa = true))
        for (testo in listOf("ciao come", "che ore sono", "stazione")) assertEquals(testo, emptyList<String>(), invitoEvidente(testo, inAttesa = true))
    }

    /** Le scelte della schermata «Modelli predefiniti» del PC, com'è scritta ognuna in config/models. */
    @Test
    fun `quando resta poco risponde il modello che l'owner ha scelto, anche se è quello di sempre`() {
        fun quando(profilo: String) = regiaDa(JSONObject("""{"models":{"filo_chat":"grande"},"modelRegistry":{"grande":{"provider":"openrouter","model":"$GRANDE","reasoning":"high"}}$profilo}"""))
            .also { assertEquals("salvata e riletta è la stessa", it, regiaDaTesto(it.inTesto())) }
            .run { quandoRestaPoco(predefinito).let { it.id to it.sforzo } }
        assertEquals("niente di scritto", REGIA_DI_PARTENZA.leggera.id to "medium", quando(""))
        assertEquals("Come il normale", GRANDE to "high", quando(""","profiloLeggero":{"altro":"spenta"}"""))
        assertEquals("Stesso modello, meno ragionamento", GRANDE to "low", quando(""","profiloLeggero":{"filo_chat":{"reasoning":"off"}}"""))
        assertEquals("un altro modello", "anthropic/claude-sonnet-9" to "medium", quando(""","profiloLeggero":{"filo_chat":"anthropic/claude-sonnet-9"}"""))
        assertEquals("una domanda ha sempre risposta", REGIA_DI_PARTENZA.leggera.id to "medium", quando(""","profiloLeggero":{"filo_chat":"spenta"}"""))
    }

    @Test
    fun `i modelli sono quelli scelti dall'owner per tutti, e solo quelli di Anthropic`() {
        val regia = regiaDa(
            JSONObject(
                """{"models":{"filo_chat":"grande, altrui, economico"},"excludedProviders":["Tizio"],"profiloLeggero":{"filo_chat":{"model":"anthropic/claude-haiku-9","reasoning":"off"}},
                "modelRegistry":{"grande":{"provider":"openrouter","model":"anthropic/claude-opus-9","reasoning":"high"},"altrui":{"provider":"openrouter","model":"altro/modello"},"economico":"anthropic/claude-haiku-9"}}""",
            ),
        )
        assertEquals(ModelloDelPosto("anthropic/claude-opus-9", "high"), regia.predefinito)
        assertEquals(ModelloDelPosto("anthropic/claude-haiku-9", "low"), regia.quandoRestaPoco(regia.predefinito))
        assertEquals(listOf("anthropic/claude-opus-9", "anthropic/claude-haiku-9"), regia.modelli.map { it.id })
        assertEquals(listOf("Tizio"), regia.esclusi)
        assertEquals("salvata e riletta è la stessa", regia, regiaDaTesto(regia.inTesto()))
        assertEquals("senza niente di scritto vale quella di partenza", REGIA_DI_PARTENZA, regiaDa(JSONObject()))
    }
}
