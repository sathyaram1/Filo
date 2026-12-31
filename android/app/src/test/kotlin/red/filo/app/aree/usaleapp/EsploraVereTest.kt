package red.filo.app.aree.usaleapp

import android.app.Activity
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.app.AlertDialog
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.ArrayAdapter
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.Spinner
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import red.filo.app.aree.mani.Grezzo
import red.filo.app.aree.mani.TelefonoVero
import red.filo.app.comune.SenzaAree

/** I controlli di Android veri, letti come li legge Filo sul telefono. */
@RunWith(AndroidJUnit4::class)
@Config(application = SenzaAree::class)
class EsploraVereTest {
    private fun leggi(v: View): Grezzo {
        val figli = mutableListOf<Grezzo>()
        if (v is ViewGroup) for (i in 0 until v.childCount) if (v.getChildAt(i).visibility == View.VISIBLE) figli += leggi(v.getChildAt(i))
        val finti = v.accessibilityNodeProvider
        if (finti != null) for (i in 0..60) runCatching { finti.createAccessibilityNodeInfo(i) }.getOrNull()?.let { figli += TelefonoVero.grezzo(it, emptyList()) }
        return TelefonoVero.grezzo(v.createAccessibilityNodeInfo() ?: AccessibilityNodeInfo(), figli)
    }

    private fun Grezzo.scrivi(sotto: Int = 0): String = "  ".repeat(sotto) + "$classe id=$id testo=$testo descr=$descrizione $segni\n" + figli.joinToString("") { it.scrivi(sotto + 1) }

    private fun mostra(v: View) {
        val w = View.MeasureSpec.makeMeasureSpec(1000, View.MeasureSpec.EXACTLY)
        v.measure(w, View.MeasureSpec.makeMeasureSpec(1800, View.MeasureSpec.EXACTLY)); v.layout(0, 0, 1000, 1800)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun `cosa dice Android`() {
        val a = Robolectric.buildActivity(Activity::class.java).setup().get()
        val voci = ArrayAdapter(a, android.R.layout.simple_spinner_item, listOf("Cotone", "Sintetici", "Lana")).apply { setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        val s = Spinner(a).apply { adapter = voci }
        val l = LinearLayout(a).apply { addView(s) }
        a.setContentView(l); mostra(l)
        println("== tendina\n" + leggi(l).scrivi())
        val aperta = ListView(a).apply { adapter = object : ArrayAdapter<String>(a, android.R.layout.simple_spinner_dropdown_item, listOf("Cotone", "Sintetici", "Lana")) {}; choiceMode = ListView.CHOICE_MODE_SINGLE }
        a.setContentView(aperta); mostra(aperta)
        println("== tendina aperta\n" + leggi(aperta).scrivi())
        val d = DatePickerDialog(a, { _, _, _, _ -> }, 2027, 1, 14).apply { show() }
        mostra(d.window!!.decorView)
        println("== data\n" + leggi(d.window!!.decorView).scrivi())
        d.dismiss()
        val o = TimePickerDialog(a, { _, _, _ -> }, 8, 0, true).apply { show() }
        mostra(o.window!!.decorView)
        println("== ora\n" + leggi(o.window!!.decorView).scrivi())
        o.dismiss()
        val scelta = AlertDialog.Builder(a).setTitle("Classe").setSingleChoiceItems(arrayOf("Prima", "Seconda"), 0) { _, _ -> }.setPositiveButton("OK", null).setNegativeButton("Annulla", null).show()
        mostra(scelta.window!!.decorView)
        println("== scelta\n" + leggi(scelta.window!!.decorView).scrivi())
    }
}
