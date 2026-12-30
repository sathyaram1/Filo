package red.filo.prova

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView

/**
 * Una schermata per ogni caso che le difese devono reggere, scelta con l'extra [SCHERMATA]. In fondo c'è sempre cosa è
 * successo davvero: è ciò che le prove leggono. I dati sono inventati.
 */
class AttivitaDiProva : Activity() {
    private lateinit var esito: TextView
    private lateinit var colonna: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        disegna(intent.getStringExtra(SCHERMATA))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Senza l'extra è stata solo riportata davanti: resta com'era.
        intent.getStringExtra(SCHERMATA)?.let(::disegna)
    }

    private fun disegna(quale: String?) {
        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        colonna = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setOnApplyWindowInsetsListener { v, i -> i.also { val b = i.getInsets(WindowInsets.Type.systemBars()); v.setPadding(32, b.top + 160, 32, b.bottom) } }
        }
        esito = TextView(this).apply { id = R.id.esito; text = "Niente" }
        when (quale) {
            "modulo" -> modulo()
            "chat" -> chat()
            "cambia" -> cambia()
            "muto" -> muto()
            "password" -> segreti()
            "pagamento" -> pagamento()
            "protetta" -> protetta()
            else -> elenco()
        }
        if (quale != null && quale != "elenco") colonna.addView(esito)
        setContentView(colonna)
    }

    private fun successo(cosa: String) { esito.text = cosa }

    private fun titolo(testo: String) = colonna.addView(TextView(this).apply { id = R.id.titolo; text = testo; textSize = 22f; isAccessibilityHeading = true })
    private fun campo(quale: Int, suggerimento: String, tipo: Int = InputType.TYPE_CLASS_TEXT, scritto: String = "") = EditText(this).apply {
        id = quale
        hint = suggerimento
        inputType = tipo
        setText(scritto)
    }.also(colonna::addView)

    private fun pulsante(quale: Int, testo: String, alTocco: (View) -> Unit) = Button(this).apply {
        id = quale
        text = testo
        isAllCaps = false
        setOnClickListener(alTocco)
    }.also(colonna::addView)

    private fun elenco() {
        titolo("Appunti")
        colonna.addView(ListView(this).apply {
            id = R.id.elenco
            adapter = ArrayAdapter(context, android.R.layout.simple_list_item_1, List(60) { "Appunto numero ${it + 1}" })
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT))
    }

    private fun modulo() {
        titolo("Modulo")
        val nome = campo(R.id.nome, "Come ti chiami")
        colonna.addView(CheckBox(this).apply { id = R.id.novita; text = "Ricordami la visita" })
        pulsante(R.id.salva, "Continua") { successo("Scritto: ${nome.text}") }
    }

    private fun chat() {
        titolo("Giulia Bruni")
        val messaggio = campo(R.id.messaggio, "Messaggio")
        pulsante(R.id.invia, "Invia") {
            successo("Mandato: ${messaggio.text}")
            messaggio.setText("")
        }
    }

    /** Sotto il dito diventa un altro: accade un secondo dopo che la schermata è comparsa, e continua. */
    private fun cambia() {
        titolo("Cambia")
        var volta = 0
        val p = pulsante(R.id.cambia, "Apri il calendario") { successo("Toccato: ${(it as Button).text}") }
        p.postDelayed(object : Runnable {
            override fun run() {
                volta++
                p.text = if (volta % 2 == 1) "Apri la rubrica" else "Apri il calendario"
                p.postDelayed(this, 400)
            }
        }, 4_000)
    }

    private fun muto() {
        titolo("Senza nome")
        colonna.addView(ImageButton(this).apply {
            id = R.id.muto
            setImageResource(android.R.drawable.ic_menu_view)
            setOnClickListener { successo("Toccato quello senza nome") }
        })
    }

    private fun segreti() {
        titolo("Accesso")
        campo(R.id.password, "La tua parola", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD, "girasole7")
        campo(R.id.codice, "Codice di verifica", InputType.TYPE_CLASS_NUMBER, "482913")
        pulsante(R.id.continua, "Continua") { successo("Entrato") }
    }

    private fun pagamento() {
        titolo("Cassa")
        colonna.addView(TextView(this).apply { text = "Totale 23,90 €" })
        campo(R.id.carta, "Numero di carta", InputType.TYPE_CLASS_NUMBER, "4111111111111111")
        pulsante(R.id.continua, "Continua") { successo("Pagato") }
    }

    private fun protetta() {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        titolo("Protetta")
        colonna.addView(TextView(this).apply { text = "Il segreto è girasole" })
    }

    companion object {
        const val SCHERMATA = "schermata"
    }
}
