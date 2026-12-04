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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * L'unique écran du pont : réglages (adresse, autorisation), autorisations Health Connect, synchro, état.
 * Pas de design : un tuyau propre entre Health Connect et l'appli Santé.
 */
class MainActivity : ComponentActivity() {
    private lateinit var r: Reglages
    private lateinit var etat: TextView
    private lateinit var droits: TextView
    private lateinit var auto: TextView
    private lateinit var histo: TextView
    private lateinit var histoTache: TextView
    private lateinit var diag: TextView

    private val demande = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { lifecycleScope.launch { rafraichir() } }
    //  v1.9 — la fenêtre d'accord de Health Connect pour le PARCOURS d'une séance (souvent avec « Toujours autoriser » : vaut pour toutes)
    private val accordParcours = registerForActivityResult(androidx.health.connect.client.contracts.ExerciseRouteRequestContract()) { route ->
        etat.text = if (route != null) "✓ Parcours autorisé. Si vous avez choisi « Toujours autoriser », appuyez sur « Recommencer l'historique depuis le début » pour récupérer tous les parcours."
                    else "Parcours non autorisé (ou séance sans parcours GPS)."
        lifecycleScope.launch { rafraichir() }
    }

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
        col.addView(bouton("Autoriser la lecture (Health Connect)") { demande.launch(Lecteur.PERMISSIONS_DEMANDEES) })
        col.addView(aide("Parcours GPS : Health Connect les accorde souvent séance par séance. Le bouton ci-dessous ouvre sa fenêtre pour votre dernière séance : choisissez « Toujours autoriser » s'il est proposé."))
        col.addView(bouton("Autoriser les parcours GPS") {
            val id = r.seanceSansParcours
            if (id.isEmpty()) etat.text = "Aucune séance en attente d'accord : appuyez d'abord sur « Synchroniser maintenant » (une séance avec GPS doit exister)."
            else try { accordParcours.launch(id) } catch (e: Exception) { etat.text = "Fenêtre d'accord indisponible sur ce téléphone : utilisez « Ouvrir les réglages Health Connect du Pont »." }
        })
        col.addView(bouton("Ouvrir les réglages Health Connect du Pont") { reglagesHealthConnect() })

        col.addView(titre("3. Synchro"))
        auto = aide("")
        col.addView(auto)
        col.addView(bouton("Synchroniser maintenant") {
            etat.text = "Synchro en cours…"
            lifecycleScope.launch { if (Synchro.verrou.isLocked) etat.text = "Une lecture est en cours (historique ?) : la synchro suit dès qu'elle finit…"; Synchro.lancer(this@MainActivity, complet = true); rafraichir() }
        })
        col.addView(bouton("Ne pas restreindre la batterie (synchro fiable)") { batterie() })

        col.addView(titre("4. Tout l'historique"))
        col.addView(aide("Pas, sommeil détaillé, alimentation, poids… depuis la plus ancienne donnée de Health Connect (tranches de 30 jours, peut prendre plusieurs minutes, continue appli fermée). Aussi déclenchable depuis l'appli Santé sur le PC."))
        histo = aide("")
        col.addView(histo)
        histoTache = aide("")
        col.addView(histoTache)
        col.addView(bouton("Récupérer / reprendre l'historique") {
            if (android.os.Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 7)
            Synchro.relancerHistorique(this); lifecycleScope.launch { rafraichir() }
        })
        col.addView(titre("5. Diagnostic : ce que Samsung écrit pour une séance"))
        col.addView(aide("Après « Synchroniser maintenant » : pour votre dernière séance, ce que Health Connect contient vraiment (pas et calories écrits pour la séance, ou seulement des totaux par journée)."))
        diag = aide("")
        col.addView(diag)
        col.addView(bouton("Recommencer l'historique depuis le début") { Synchro.relancerHistorique(this, depuisLeDebut = true); lifecycleScope.launch { rafraichir() } })

        setContentView(ScrollView(this).apply { setBackgroundColor(Color.rgb(248, 250, 252)); addView(col) })
        Synchro.planifier(this)
        //  l'écran se met à jour tout seul (synchro de fond, historique en cours)
        lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.RESUMED) { while (true) { rafraichir(); delay(3000) } } }
    }

    private suspend fun rafraichir() {
        val pas = if (r.pasAujourdhui >= 0) "\nPas aujourd'hui (Health Connect) : ${r.pasAujourdhui} — comparez avec Samsung Health" else ""
        etat.text = (r.dernierEtat.ifEmpty { "Pas encore de synchro" }) + pas
        val iv = r.intervalleMin
        auto.text = "Automatique toutes les " + (if (iv % 60 == 0) "${iv / 60} h" else "$iv min") + " (réglable dans l'appli Santé, onglet Samsung). " +
            "Le téléphone vérifie toutes les 15 min si le PC demande une synchro. À chaque synchro : les 3 derniers jours et les NOUVELLES séances ; les 30 derniers jours une fois par jour (Health Connect limite le nombre de lectures)."
        histo.text = r.histoEtat.ifEmpty { "Pas encore récupéré." }
        diag.text = r.diagnostic.ifEmpty { "Pas encore de séance lue." }
        histoTache.text = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { Synchro.etatTacheHistorique(this@MainActivity) }
        val dispo = HealthConnectClient.getSdkStatus(this)
        if (dispo != HealthConnectClient.SDK_AVAILABLE) { droits.text = "Health Connect n'est pas disponible (installez ou mettez à jour Health Connect)."; return }
        val accordes = HealthConnectClient.getOrCreate(this).permissionController.getGrantedPermissions()
        val manquants = Lecteur.PERMISSIONS - accordes
        val histoOk = Lecteur.PERMISSION_HISTORIQUE in accordes
        droits.text = (if (manquants.isEmpty()) "✓ Toutes les lectures autorisées (y compris en arrière-plan)"
                      else "À autoriser : " + manquants.joinToString(", ") { it.substringAfterLast('.').removePrefix("READ_").lowercase() }) +
            (if (histoOk) "\n✓ Accès à tout l'historique" else "\n⚠ « Accès à l'historique » non accordé : seulement 30 jours avant l'installation") +
            (if (Lecteur.PERMISSION_PARCOURS in accordes) "\n✓ Parcours GPS des séances" else "\n⚠ « Itinéraires d'exercice » non accordé : pas de parcours GPS. Bouton « Autoriser les parcours GPS », ou Health Connect → Autorisations des applis → Pont Santé → Itinéraires d'exercice → « Toujours autoriser »")
    }

    /** v1.9 — la page des autorisations du Pont dans Health Connect (« Itinéraires d'exercice » → « Toujours autoriser ») */
    private fun reglagesHealthConnect() {
        val essais = listOf(
            Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, packageName),
            Intent("androidx.health.ACTION_MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, packageName),
            HealthConnectClient.getHealthConnectManageDataIntent(this),
        )
        for (i in essais) { try { startActivity(i); return } catch (e: Exception) { } }
        etat.text = "Ouvrez Health Connect → Autorisations des applis → Pont Santé → Itinéraires d'exercice → Toujours autoriser."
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
