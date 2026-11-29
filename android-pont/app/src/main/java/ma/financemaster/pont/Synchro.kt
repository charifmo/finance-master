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
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.ForegroundInfo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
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
     * v1.4 — TOUT L'HISTORIQUE : par tranches de 30 jours, du plus récent au plus ancien, JUSQU'À LA PLUS ANCIENNE DONNÉE de
     * Health Connect (des trous de plusieurs mois ne l'arrêtent plus ; sans cette date : 12 tranches vides d'affilée), 20 ans
     * au plus. Reprend où il s'était arrêté. Une tranche lue avec des erreurs (Health Connect limite le débit) est relue une
     * fois après une pause. → true si terminé.
     */
    suspend fun historique(context: Context, progres: suspend (String) -> Unit = {}): Boolean {
        val r = Reglages(context)
        if (!r.pret || HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return true
        val client = HealthConnectClient.getOrCreate(context)
        if (r.histoDebut.isEmpty()) r.histoDebut = Lecteur.plusAncienneDate(client)?.toString() ?: "?"
        val plusAncien = r.histoDebut.takeIf { it != "?" }?.let { LocalDate.parse(it) }
        val limite = maxOf(LocalDate.now().minusYears(20), plusAncien ?: LocalDate.MIN)
        val fmtD = DateTimeFormatter.ofPattern("dd/MM/yyyy")
        val total = java.time.temporal.ChronoUnit.DAYS.between(limite, LocalDate.now()).coerceAtLeast(1)
        var fin = if (r.histoCurseur.isEmpty()) LocalDate.now() else LocalDate.parse(r.histoCurseur).minusDays(1)
        while (fin >= limite && (plusAncien != null || r.histoVides < 12)) {
            val debut = maxOf(fin.minusDays(29), limite)
            var jours = Lecteur.lire(client, debut, fin)
            if (Lecteur.manques.isNotEmpty()) { delay(15_000); jours = Lecteur.lire(client, debut, fin) }
            val sea = Lecteur.seances.toList()
            val pleins = jours.count { !it.vide } + sea.size
            if (pleins > 0) {
                val (code, rep) = withContext(Dispatchers.IO) { Envoi.poster(r, Envoi.corps(jours, false, sea)) }
                if (code !in 200..299) { r.histoEtat = "✗ Historique interrompu (erreur $code) : ${rep.take(120)} — il reprendra"; progres(r.histoEtat); return false }
                r.histoVides = 0
            } else r.histoVides = r.histoVides + 1
            r.histoCurseur = debut.toString()
            val fait = java.time.temporal.ChronoUnit.DAYS.between(debut, LocalDate.now())
            r.histoEtat = "⏳ Historique : ${minOf(99, 100 * fait / total)} % — jusqu'au ${debut.format(fmtD)}" + (plusAncien?.let { " (plus ancienne donnée : ${it.format(fmtD)})" } ?: "")
            progres(r.histoEtat)
            fin = debut.minusDays(1)
            delay(150)
        }
        r.histoEtat = "✓ Historique récupéré (${maintenant()}) : depuis le " + (plusAncien ?: LocalDate.parse(r.histoCurseur)).format(fmtD) +
            if (Lecteur.PERMISSION_HISTORIQUE !in client.permissionController.getGrantedPermissions())
                " — autorisez « Accès à l'historique » dans Health Connect pour remonter plus loin que 30 jours avant l'installation" else ""
        progres(r.histoEtat)
        return true
    }

    fun relancerHistorique(context: Context) {
        val r = Reglages(context); r.histoCurseur = ""; r.histoVides = 0; r.histoDebut = ""; r.histoEtat = "⏳ Historique : démarrage…"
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
        private fun notification(texte: String): ForegroundInfo {
            val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel("historique", "Historique Health Connect", NotificationManager.IMPORTANCE_LOW))
            val n = NotificationCompat.Builder(applicationContext, "historique").setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle("Pont Santé : récupération de l'historique").setContentText(texte).setOngoing(true).setOnlyAlertOnce(true).build()
            return if (Build.VERSION.SDK_INT >= 29) ForegroundInfo(42, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else ForegroundInfo(42, n)
        }
        override suspend fun doWork(): Result {
            //  au premier plan : plus de limite de 10 min (refusé si lancé appli fermée sur certains Android : on continue quand même)
            try { setForeground(notification("Démarrage…")) } catch (e: Exception) { }
            val fini = try {
                historique(applicationContext) { t -> try { setForeground(notification(t)) } catch (e: Exception) { } }
            } catch (e: CancellationException) {
                Reglages(applicationContext).histoEtat = "⏸ Historique mis en pause par Android — il reprend tout seul où il s'était arrêté"; throw e
            } catch (e: Exception) { Reglages(applicationContext).histoEtat = "✗ Historique : ${e.javaClass.simpleName} — il reprendra"; false }
            return if (fini) Result.success() else Result.retry()
        }
    }
}
