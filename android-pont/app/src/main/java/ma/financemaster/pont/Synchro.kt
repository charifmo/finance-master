package ma.financemaster.pont

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

/** Une synchro : lire Health Connect (30 jours), envoyer, noter le résultat. Utilisée par le bouton et par la tâche de fond. */
object Synchro {
    private fun maintenant() = LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM HH:mm"))

    suspend fun lancer(context: Context, test: Boolean = false): String {
        val r = Reglages(context)
        if (!r.pret) return "Adresse du serveur à renseigner".also { r.dernierEtat = it }
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return "Health Connect indisponible sur ce téléphone".also { r.dernierEtat = it }
        val client = HealthConnectClient.getOrCreate(context)
        val jours = if (test) emptyList() else Lecteur.lire(client, 30)
        jours.lastOrNull { it.date == LocalDate.now() }?.pas?.let { r.pasAujourdhui = it }
        //  v1.0.1 : le réseau ne peut JAMAIS se faire sur le fil principal (le bouton appelle depuis l'écran) → NetworkOnMainThreadException
        val seances = if (test) emptyList() else Lecteur.seances.toList()
        val (code, rep) = withContext(Dispatchers.IO) { Envoi.poster(r, Envoi.corps(jours, test, seances)) }
        val quand = maintenant()
        val manque = if (Lecteur.manques.isNotEmpty()) " · non lus : " + Lecteur.manques.joinToString(", ") else ""
        val etat = when {
            code in 200..299 && test -> "✓ Connexion OK ($quand)"
            code in 200..299 -> "✓ Envoyé le $quand — ${jours.count { !it.vide }} jours, ${seances.size} séance(s)$manque"
            code == 0 -> "✗ Serveur injoignable ($quand) : $rep"
            code == 401 -> "✗ Refusé (401) : identifiant ou mot de passe du site faux. Tapez-les ainsi : identifiant:motdepasse"
            code == 403 -> "✗ Refusé (403) : jeton ou mot de passe refusé par l'appli Santé"
            else -> "✗ Erreur $code ($quand) : ${rep.take(160)}"
        }
        r.dernierEtat = etat
        if (code in 200..299 && !test) { r.derniere = quand; r.derniereMs = System.currentTimeMillis() }
        return etat
    }

    /**
     * v1.1 — TOUT L'HISTORIQUE : par tranches de 30 jours, du plus récent au plus ancien, jusqu'à 4 tranches vides d'affilée
     * (120 jours sans rien) ou 10 ans. Reprend où il s'était arrêté (Android peut couper une tâche de fond au bout de 10 min).
     * → true si terminé.
     */
    suspend fun historique(context: Context, progres: suspend (String) -> Unit = {}): Boolean {
        val r = Reglages(context)
        if (!r.pret || HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return true
        val client = HealthConnectClient.getOrCreate(context)
        val limite = LocalDate.now().minusYears(10)
        var fin = if (r.histoCurseur.isEmpty()) LocalDate.now() else LocalDate.parse(r.histoCurseur).minusDays(1)
        var envoyes = 0
        while (fin > limite && r.histoVides < 4) {
            val debut = fin.minusDays(29)
            val jours = Lecteur.lire(client, debut, fin)
            val sea = Lecteur.seances.toList()
            val pleins = jours.count { !it.vide } + sea.size
            if (pleins > 0) {
                val (code, rep) = withContext(Dispatchers.IO) { Envoi.poster(r, Envoi.corps(jours, false, sea)) }
                if (code !in 200..299) { r.histoEtat = "✗ Historique interrompu (erreur $code) : ${rep.take(120)} — il reprendra"; progres(r.histoEtat); return false }
                envoyes += pleins; r.histoVides = 0
            } else r.histoVides = r.histoVides + 1
            r.histoCurseur = debut.toString()
            r.histoEtat = "⏳ Historique : jusqu'au ${debut.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))}…"
            progres(r.histoEtat)
            fin = debut.minusDays(1)
        }
        val plusAncien = LocalDate.parse(r.histoCurseur).plusDays(30L * r.histoVides)
        r.histoEtat = "✓ Historique récupéré (${maintenant()}) : depuis le ${plusAncien.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))}" +
            if (Lecteur.PERMISSION_HISTORIQUE !in client.permissionController.getGrantedPermissions())
                " — autorisez « Accès à l'historique » dans Health Connect pour remonter plus loin que 30 jours avant l'installation" else ""
        progres(r.histoEtat)
        return true
    }

    fun relancerHistorique(context: Context) {
        val r = Reglages(context); r.histoCurseur = ""; r.histoVides = 0; r.histoEtat = "⏳ Historique : démarrage…"
        WorkManager.getInstance(context).enqueueUniqueWork("pont_historique", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<TacheHistorique>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
    }

    /** La vérification toutes les 15 min (le minimum d'Android), même appli fermée : demandes du PC, et synchro à l'intervalle choisi. */
    fun planifier(context: Context) {
        val travail = PeriodicWorkRequestBuilder<Tache>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("pont_sante", ExistingPeriodicWorkPolicy.UPDATE, travail)
    }

    /** Ce que demande l'appli Santé, puis la synchro si c'est l'heure ou si le PC l'a demandée. */
    suspend fun verifier(context: Context): String? {
        val r = Reglages(context)
        if (!r.pret) return null
        val c = withContext(Dispatchers.IO) { Envoi.commande(r) }
        if (c != null) {
            r.intervalleMin = c.optInt("intervalle_min", r.intervalleMin)
            val h = c.optString("historique", "").takeIf { it != "null" } ?: ""
            if (h.isNotEmpty() && h != r.histoTraite) { r.histoTraite = h; relancerHistorique(context) }
        }
        val demande = c?.optString("demande", "")?.takeIf { it != "null" } ?: ""
        val du = System.currentTimeMillis() - r.derniereMs >= r.intervalleMin * 60_000L - 60_000L
        if (!du && (demande.isEmpty() || demande == r.demandeTraitee)) return null
        val etat = lancer(context)
        if (etat.startsWith("✓") && demande.isNotEmpty()) r.demandeTraitee = demande
        return etat
    }

    class Tache(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
        override suspend fun doWork(): Result {
            val etat = try { verifier(applicationContext) } catch (e: Exception) { "✗ ${e.javaClass.simpleName}" }
            return if (etat == null || etat.startsWith("✓")) Result.success() else Result.retry()
        }
    }

    class TacheHistorique(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
        override suspend fun doWork(): Result {
            val fini = try { historique(applicationContext) } catch (e: Exception) { Reglages(applicationContext).histoEtat = "✗ Historique : ${e.javaClass.simpleName} — il reprendra"; false }
            return if (fini) Result.success() else Result.retry()
        }
    }
}
