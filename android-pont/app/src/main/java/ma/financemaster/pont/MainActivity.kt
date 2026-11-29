package ma.financemaster.pont

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/**
 * L'unique écran du pont : réglages (adresse, autorisation), autorisations Health Connect, synchro, état.
 * Pas de design : un tuyau propre entre Health Connect et l'appli Santé.
 */
class MainActivity : ComponentActivity() {
    private lateinit var r: Reglages
    private lateinit var etat: TextView
    private lateinit var droits: TextView

    private val demande = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { lifecycleScope.launch { rafraichir() } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        r = Reglages(this)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(48, 64, 48, 64) }
        fun titre(t: String) = TextView(this).apply { text = t; textSize = 13f; setTypeface(typeface, Typeface.BOLD); setPadding(0, 32, 0, 8); setTextColor(Color.rgb(30, 41, 59)) }
        fun aide(t: String) = TextView(this).apply { text = t; textSize = 12f; setTextColor(Color.rgb(100, 116, 139)) }
        fun champ(valeur: String, indice: String, secret: Boolean = false) = EditText(this).apply {
            setText(valeur); hint = indice; textSize = 14f; isSingleLine = true
            inputType = if (secret) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        }
        fun bouton(t: String, action: () -> Unit) = Button(this).apply { text = t; isAllCaps = false; setOnClickListener { action() } }

        col.addView(TextView(this).apply { text = "🔗 Pont Santé"; textSize = 22f; setTypeface(typeface, Typeface.BOLD); setTextColor(Color.rgb(15, 23, 42)) })
        col.addView(aide("Envoie à l'appli Santé les totaux du jour calculés par Android (Health Connect) — remplace HC Webhook."))

        etat = TextView(this).apply { textSize = 14f; setPadding(0, 32, 0, 0); setTextColor(Color.rgb(15, 23, 42)) }
        col.addView(etat)

        col.addView(titre("1. Serveur"))
        col.addView(aide("Adresse : celle de l'appli Santé (onglet Samsung, « synchro automatique »). Deuxième champ : soit la valeur « Basic … » copiée de l'appli Santé, soit simplement  identifiant:motdepasse  (celui de la fenêtre de connexion du site)."))
        val adresse = champ(r.adresse, "https://…/sante/sync_samsung.php")
        val auth = champ(r.autorisation, "identifiant:motdepasse  (ou Basic …)", secret = true)
        val jeton = champ(r.jeton, "Jeton (facultatif)", secret = true)
        col.addView(adresse); col.addView(auth); col.addView(jeton)
        col.addView(bouton("Enregistrer et tester la connexion") {
            r.adresse = adresse.text.toString(); r.autorisation = auth.text.toString(); r.jeton = jeton.text.toString()
            Synchro.planifier(this)
            etat.text = "Test en cours…"
            lifecycleScope.launch { Synchro.lancer(this@MainActivity, test = true); rafraichir() }
        })

        col.addView(titre("2. Health Connect"))
        droits = aide("")
        col.addView(droits)
        col.addView(bouton("Autoriser la lecture (Health Connect)") { demande.launch(Lecteur.PERMISSIONS) })

        col.addView(titre("3. Synchro"))
        col.addView(aide("Automatique toutes les heures. Les 30 derniers jours sont renvoyés à chaque fois : un jour reçu remplace le jour."))
        col.addView(bouton("Synchroniser maintenant") {
            etat.text = "Synchro en cours…"
            lifecycleScope.launch { Synchro.lancer(this@MainActivity); rafraichir() }
        })
        col.addView(bouton("Ne pas restreindre la batterie (synchro fiable)") { batterie() })

        setContentView(ScrollView(this).apply { setBackgroundColor(Color.rgb(248, 250, 252)); addView(col) })
        Synchro.planifier(this)
    }

    override fun onResume() { super.onResume(); lifecycleScope.launch { rafraichir() } }

    private suspend fun rafraichir() {
        val pas = if (r.pasAujourdhui >= 0) "\nPas aujourd'hui (Health Connect) : ${r.pasAujourdhui} — comparez avec Samsung Health" else ""
        etat.text = (r.dernierEtat.ifEmpty { "Pas encore de synchro" }) + pas
        val dispo = HealthConnectClient.getSdkStatus(this)
        if (dispo != HealthConnectClient.SDK_AVAILABLE) { droits.text = "Health Connect n'est pas disponible (installez ou mettez à jour Health Connect)."; return }
        val accordes = HealthConnectClient.getOrCreate(this).permissionController.getGrantedPermissions()
        val manquants = Lecteur.PERMISSIONS - accordes
        droits.text = if (manquants.isEmpty()) "✓ Toutes les lectures autorisées (y compris en arrière-plan)"
                      else "À autoriser : " + manquants.joinToString(", ") { it.substringAfterLast('.').removePrefix("READ_").lowercase() }
    }

    @SuppressLint("BatteryLife")
    private fun batterie() {
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        if (pm.isIgnoringBatteryOptimizations(packageName)) { etat.text = "✓ Batterie déjà non restreinte"; return }
        startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
    }
}

/** L'écran que Health Connect ouvre pour expliquer l'usage des données. */
class Confidentialite : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(TextView(this).apply {
            setPadding(48, 96, 48, 48); textSize = 15f
            text = "Pont Santé lit (sans jamais rien modifier) vos pas, distance, calories, fréquence cardiaque, séances, sommeil, " +
                   "poids, VFC et SpO2 dans Health Connect, et envoie les totaux par jour à VOTRE appli Santé (votre serveur). " +
                   "Rien n'est envoyé ailleurs."
        })
    }
}
