package ma.financemaster.pont

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass

/**
 * La lecture de Health Connect : pour chaque jour, les TOTAUX déjà dédoublonnés par Android (aggregate() — Health Connect
 * applique lui-même la priorité des applis, montre et téléphone ne sont pas additionnés). Le sommeil (par jour de réveil),
 * les pesées, la VFC et la SpO2 sont lus mesure par mesure. Lecture seule.
 */
object Lecteur {
    val TYPES: List<KClass<out Record>> = listOf(
        StepsRecord::class, DistanceRecord::class, ActiveCaloriesBurnedRecord::class, TotalCaloriesBurnedRecord::class,
        HeartRateRecord::class, RestingHeartRateRecord::class, ExerciseSessionRecord::class, SleepSessionRecord::class,
        WeightRecord::class, HeartRateVariabilityRmssdRecord::class, OxygenSaturationRecord::class,
    )
    const val PERMISSION_ARRIERE_PLAN = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"
    val PERMISSIONS: Set<String> = TYPES.map { HealthPermission.getReadPermission(it) }.toSet() + PERMISSION_ARRIERE_PLAN

    /** Un jour lu. null = rien reçu ce jour-là pour ce champ (le serveur ne touche pas à la valeur stockée). */
    data class Jour(
        val date: LocalDate,
        var pas: Long? = null, var distanceM: Double? = null, var kcalActives: Double? = null, var kcalTotales: Double? = null,
        var fcMoy: Long? = null, var fcMin: Long? = null, var fcMax: Long? = null, var fcRepos: Long? = null,
        var exerciceMin: Long? = null, var sommeilMin: Long? = null, var poidsKg: Double? = null, var vfcMs: Double? = null, var spo2: Double? = null,
    )

    /** Ce qui n'a pas pu être lu (autorisation refusée…) : dit à l'écran, jamais caché. */
    val manques = mutableListOf<String>()

    suspend fun lire(client: HealthConnectClient, nbJours: Int = 30): List<Jour> {
        manques.clear()
        val zone = ZoneId.systemDefault()
        val aujourdhui = LocalDate.now(zone)
        val debut = aujourdhui.minusDays((nbJours - 1).toLong())
        val jours = (0 until nbJours).associate { val d = debut.plusDays(it.toLong()); d to Jour(d) }
        val filtreLocal = TimeRangeFilter.between(debut.atStartOfDay(), aujourdhui.plusDays(1).atStartOfDay())

        suspend fun parJour(nom: String, bloc: suspend () -> Unit) { try { bloc() } catch (e: Exception) { manques += "$nom (${e.javaClass.simpleName})" } }

        //  les totaux, jour par jour, dédoublonnés par Health Connect
        parJour("pas") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.pas = g.result[StepsRecord.COUNT_TOTAL] }
        }
        parJour("distance") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(DistanceRecord.DISTANCE_TOTAL), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.distanceM = g.result[DistanceRecord.DISTANCE_TOTAL]?.inMeters }
        }
        parJour("calories actives") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.kcalActives = g.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories }
        }
        parJour("calories totales") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.kcalTotales = g.result[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories }
        }
        parJour("fréquence cardiaque") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.apply {
                    fcMoy = g.result[HeartRateRecord.BPM_AVG]; fcMin = g.result[HeartRateRecord.BPM_MIN]; fcMax = g.result[HeartRateRecord.BPM_MAX] } }
        }
        parJour("FC au repos") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(RestingHeartRateRecord.BPM_AVG), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.fcRepos = g.result[RestingHeartRateRecord.BPM_AVG] }
        }
        parJour("séances") {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL), filtreLocal, Period.ofDays(1)))
                .forEach { g -> jours[g.startTime.toLocalDate()]?.exerciceMin = g.result[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.toMinutes() }
        }

        //  mesure par mesure (sur la même période, un jour de marge pour la nuit d'avant)
        val de = debut.minusDays(1).atStartOfDay(zone).toInstant()
        val a = Instant.now()
        parJour("sommeil") {
            val parNuit = mutableMapOf<LocalDate, Long>()
            lireTout(client, SleepSessionRecord::class, de, a).forEach { s ->
                var duree = Duration.between(s.startTime, s.endTime)
                s.stages.filter { it.stage == SleepSessionRecord.STAGE_TYPE_AWAKE || it.stage == SleepSessionRecord.STAGE_TYPE_OUT_OF_BED }
                    .forEach { duree = duree.minus(Duration.between(it.startTime, it.endTime)) }
                val reveil = s.endTime.atZone(zone).toLocalDate()
                val min = duree.toMinutes()
                //  une sieste (moins de 90 min, finie entre 10 h et 20 h) ne compte pas comme la nuit
                val h = s.endTime.atZone(zone).hour
                if (min > 0 && !(min < 90 && h in 10..19)) parNuit[reveil] = (parNuit[reveil] ?: 0) + min
            }
            parNuit.forEach { (d, m) -> jours[d]?.sommeilMin = m.coerceAtMost(1440) }
        }
        parJour("poids") {
            lireTout(client, WeightRecord::class, de, a).sortedBy { it.time }
                .forEach { w -> jours[w.time.atZone(zone).toLocalDate()]?.poidsKg = w.weight.inKilograms }   // la dernière pesée du jour
        }
        parJour("VFC") {
            lireTout(client, HeartRateVariabilityRmssdRecord::class, de, a).groupBy { it.time.atZone(zone).toLocalDate() }
                .forEach { (d, l) -> jours[d]?.vfcMs = l.map { it.heartRateVariabilityMillis }.average() }
        }
        parJour("SpO2") {
            lireTout(client, OxygenSaturationRecord::class, de, a).groupBy { it.time.atZone(zone).toLocalDate() }
                .forEach { (d, l) -> jours[d]?.spo2 = l.map { it.percentage.value }.average() }
        }
        return jours.values.sortedBy { it.date }
    }

    private suspend fun <T : Record> lireTout(client: HealthConnectClient, type: KClass<T>, de: Instant, a: Instant): List<T> {
        val out = mutableListOf<T>()
        var jeton: String? = null
        do {
            val rep = client.readRecords(ReadRecordsRequest(recordType = type, timeRangeFilter = TimeRangeFilter.between(de, a), pageToken = jeton))
            out += rep.records
            jeton = rep.pageToken
        } while (!jeton.isNullOrEmpty() && out.size < 20000)
        return out
    }
}
