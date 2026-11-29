package ma.financemaster.pont

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

/** Une synchro : lire Health Connect (30 jours), envoyer, noter le résultat. Utilisée par le bouton et par la tâche horaire. */
object Synchro {
    suspend fun lancer(context: Context, test: Boolean = false): String {
        val r = Reglages(context)
        if (!r.pret) return "Adresse du serveur à renseigner".also { r.dernierEtat = it }
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return "Health Connect indisponible sur ce téléphone".also { r.dernierEtat = it }
        val client = HealthConnectClient.getOrCreate(context)
        val jours = if (test) emptyList() else Lecteur.lire(client, 30)
        jours.lastOrNull { it.date == LocalDate.now() }?.pas?.let { r.pasAujourdhui = it }
        //  v1.0.1 : le réseau ne peut JAMAIS se faire sur le fil principal (le bouton appelle depuis l'écran) → NetworkOnMainThreadException
        val (code, rep) = withContext(Dispatchers.IO) { Envoi.poster(r, Envoi.corps(jours, test)) }
        val quand = LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM HH:mm"))
        val manque = if (Lecteur.manques.isNotEmpty()) " · non lus : " + Lecteur.manques.joinToString(", ") else ""
        val etat = when {
            code in 200..299 && test -> "✓ Connexion OK ($quand)"
            code in 200..299 -> "✓ Envoyé le $quand — ${jours.count { it.pas != null || it.sommeilMin != null }} jours$manque"
            code == 0 -> "✗ Serveur injoignable ($quand) : $rep"
            code == 401 -> "✗ Refusé (401) : identifiant ou mot de passe du site faux. Tapez-les ainsi : identifiant:motdepasse"
            code == 403 -> "✗ Refusé (403) : jeton ou mot de passe refusé par l'appli Santé"
            else -> "✗ Erreur $code ($quand) : ${rep.take(160)}"
        }
        r.dernierEtat = etat
        if (code in 200..299 && !test) r.derniere = quand
        return etat
    }

    /** La synchro toutes les heures, même appli fermée (WorkManager ; il faut le réseau). */
    fun planifier(context: Context) {
        val travail = PeriodicWorkRequestBuilder<Tache>(1, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("pont_sante", ExistingPeriodicWorkPolicy.KEEP, travail)
    }

    class Tache(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
        override suspend fun doWork(): Result {
            val etat = try { lancer(applicationContext) } catch (e: Exception) { "✗ ${e.javaClass.simpleName}" }
            return if (etat.startsWith("✓")) Result.success() else Result.retry()
        }
    }
}
