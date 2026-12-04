package ma.financemaster.pont

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.BoneMassRecord
import androidx.health.connect.client.records.BodyWaterMassRecord
import androidx.health.connect.client.records.BasalMetabolicRateRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.BloodGlucoseRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.RespiratoryRateRecord
import androidx.health.connect.client.records.BodyTemperatureRecord
import androidx.health.connect.client.records.FloorsClimbedRecord
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.aggregate.AggregationResultGroupedByPeriod
import kotlinx.coroutines.CancellationException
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
        WeightRecord::class, HeartRateVariabilityRmssdRecord::class, OxygenSaturationRecord::class, NutritionRecord::class,
        SpeedRecord::class, ElevationGainedRecord::class,
        //  v2.0
        Vo2MaxRecord::class, BodyFatRecord::class, LeanBodyMassRecord::class, BoneMassRecord::class, BodyWaterMassRecord::class, BasalMetabolicRateRecord::class, HeightRecord::class, BloodPressureRecord::class, BloodGlucoseRecord::class, HydrationRecord::class, RespiratoryRateRecord::class, BodyTemperatureRecord::class, FloorsClimbedRecord::class,
    )
    const val PERMISSION_ARRIERE_PLAN = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"
    /** v1.1 — lire AU-DELÀ des 30 jours d'avant la première autorisation (tout l'historique). Facultative : demandée, pas exigée. */
    const val PERMISSION_HISTORIQUE = "android.permission.health.READ_HEALTH_DATA_HISTORY"
    val PERMISSIONS: Set<String> = TYPES.map { HealthPermission.getReadPermission(it) }.toSet() + PERMISSION_ARRIERE_PLAN
    /** v1.8 — le parcours GPS des séances : facultative (Health Connect peut demander « toujours autoriser » ou séance par séance) */
    const val PERMISSION_PARCOURS = "android.permission.health.READ_EXERCISE_ROUTES"
    val PERMISSIONS_DEMANDEES: Set<String> = PERMISSIONS + PERMISSION_HISTORIQUE + PERMISSION_PARCOURS

    /** Un jour lu. null = rien reçu ce jour-là pour ce champ (le serveur ne touche pas à la valeur stockée). */
    data class Jour(
        val date: LocalDate,
        var pas: Long? = null, var distanceM: Double? = null, var kcalActives: Double? = null, var kcalTotales: Double? = null,
        var fcMoy: Long? = null, var fcMin: Long? = null, var fcMax: Long? = null, var fcRepos: Long? = null,
        var exerciceMin: Long? = null, var sommeilMin: Long? = null, var poidsKg: Double? = null, var vfcMs: Double? = null, var spo2: Double? = null,
        //  v1.1 — les phases du sommeil, l'heure du coucher et du réveil (minutes depuis minuit)
        var profondMin: Long? = null, var legerMin: Long? = null, var remMin: Long? = null, var eveilMin: Long? = null, var coucherMin: Int? = null, var reveilMin: Int? = null,
        //  v1.1 — ce qui a été mangé (totaux du jour) et la liste des aliments ; repas == null : l'alimentation n'a pas pu être lue
        var kcalMangees: Double? = null, var protG: Double? = null, var gluG: Double? = null, var lipG: Double? = null, var fibG: Double? = null, var sucreG: Double? = null,
        var repas: MutableList<Repas>? = null,
        //  v1.4 — FC au repos estimée (Samsung n'écrit pas toujours RestingHeartRate) : moyenne des 10 % de mesures les plus basses du jour
        var fcReposEst: Long? = null,
        //  v2.0 — VO2 max, composition corporelle, métabolisme de base, tension, glycémie, eau bue, respiration, température, étages
        var vo2max: Double? = null, var graissePct: Double? = null, var masseMaigreKg: Double? = null, var masseOsseuseKg: Double? = null, var eauCorporelleKg: Double? = null,
        var kcalRepos: Double? = null, var tensionSys: Double? = null, var tensionDia: Double? = null, var glycemie: Double? = null, var hydratationMl: Double? = null,
        var freqResp: Double? = null, var temperature: Double? = null, var etages: Double? = null,
    ) {
        val vide: Boolean get() = pas == null && sommeilMin == null && poidsKg == null && fcMoy == null && kcalActives == null && repas.isNullOrEmpty()
    }
    /** v1.2 — une séance (marche, course, vélo…) : totaux sur sa durée, et la fréquence cardiaque minute par minute. */
    data class Seance(
        val id: String, val debut: Instant, val fin: Instant, val type: Int, val nom: String,
        var distanceM: Double? = null, var pas: Long? = null, var kcal: Double? = null, var fcMoy: Long? = null, var fcMin: Long? = null, var fcMax: Long? = null,
        var vitesseMaxKmh: Double? = null, var deniveleM: Double? = null, var fcCourbe: List<Int> = emptyList(), var pasSec: Int = 60,
        var vitesseCourbe: List<Double> = emptyList(), var source: String = "",
        //  v1.6 — « totales » ou « actives » : quelles calories de la séance ont été lues ; detailGrossier = Samsung n'a écrit que des totaux par journée
        var kcalType: String = "", var detailGrossier: Boolean = false, var pasSeance: Boolean = false,
        //  v1.8 — parcours (lat, lon, altitude ou NaN, secondes depuis le début), tours, temps actif, appareil
        var parcours: List<DoubleArray> = emptyList(), var parcoursConsentement: Boolean = false,
        var tours: List<Triple<Double, Long, Long>> = emptyList(), var dureeActiveS: Long? = null, var mouvementS: Long? = null, var appareil: String = "",
        //  v2.1 — les pas de la séance, un total par pas de temps (comme fcCourbe) : la cadence max ; pas lus en part de tranches courtes
        var pasCourbe: List<Int> = emptyList(),
        //  v2.2 — ce que Health Connect contient pour la séance (affiché dans l'appli Santé), les lectures refusées, le modèle de l'appareil
        var inventaire: MutableList<Pair<String, String>> = mutableListOf(), var lecturePartielle: Boolean = false, var appareilModele: String = "",
    )
    /** les séances lues par le dernier lire() (envoyées avec les jours) */
    val seances = mutableListOf<Seance>()
    /**
     * v2.2 — AUDIT « une séance au téléphone arrive vide » : Health Connect LIMITE le nombre de lectures d'une appli ; relire en
     * détail toutes les séances de 30 jours à chaque synchro (6 à 15 lectures par séance, toutes les 15-30 min) épuisait ce quota,
     * et chaque lecture refusée était avalée en silence — la séance la plus récente, lue en dernier, arrivait vide. Désormais :
     * une séance déjà lue EN ENTIER (et non modifiée depuis) n'est plus relue ni renvoyée (le serveur la garde) ; les plus
     * récentes d'abord ; 12 au plus par synchro ; chaque refus est noté et dit (« lecture partielle »).
     */
    var dejaLues: Map<String, Long> = emptyMap()
    val luesCompletes = mutableMapOf<String, Long>()
    private var erreurLecture: String? = null
    /**
     * v2.3 — AUDIT « IllegalStateException partout » : la bibliothèque Health Connect transforme le refus pour QUOTA DÉPASSÉ
     * (ERROR_RATE_LIMIT_EXCEEDED) en IllegalStateException ; le message le dit. Dès le premier refus de ce type, plus aucune
     * lecture n'est tentée pendant cette synchro (toutes échoueraient) : ce qui manque est relu à la synchro suivante.
     */
    var quotaAtteint = false; private set
    /** les lectures remises à plus tard à cause du quota (dites à l'écran et à l'appli Santé) */
    val reportes = mutableListOf<String>()
    fun estQuota(e: Throwable): Boolean {
        val m = (e.message ?: "").lowercase()
        return "quota" in m || "rate limit" in m || "rate-limit" in m || "ratelimit" in m || "rate_limit" in m || (e is IllegalStateException && "exceeded" in m)
    }
    /** une lecture refusée, en clair (le quota de Health Connect, une autorisation…) */
    fun raison(e: Exception): String {
        val m = (e.message ?: "").lowercase()
        return when {
            estQuota(e) -> { quotaAtteint = true; "limite de lectures de Health Connect atteinte (relu à la prochaine synchro)" }
            e is SecurityException -> "autorisation refusée dans Health Connect"
            else -> e.javaClass.simpleName + (e.message?.let { " : " + it.take(80) } ?: "")
        }
    }
    /** avant chaque appel à Health Connect : quota déjà atteint → on n'insiste pas */
    private fun garde() { if (quotaAtteint) throw IllegalStateException("rate limit : quota déjà atteint pendant cette synchro") }
    /** v1.6 — ce que Health Connect contient vraiment pour la dernière séance lue (affiché dans le Pont) */
    var diagnostic: String = ""
    /** v1.9 — la séance la plus récente dont Health Connect demande l'accord pour le parcours (pour ouvrir sa fenêtre d'accord) */
    var seanceSansParcours: String? = null
    var seanceSansParcoursDebut: Instant = Instant.EPOCH

    /**
     * v1.6 — LECTURE FINE : les enregistrements CONTENUS dans la séance (pas la part d'un total de la journée, que renvoie
     * aggregate() quand Samsung n'écrit que des totaux par jour). Par appli d'origine : somme et part de la séance couverte.
     */
    private class Fin(val valeur: Double, val couverture: Double, val origine: String, val n: Int, val nAutour: Int, val origines: Set<String>, val appareil: String = "",
                      /** v2.1 — chaque enregistrement retenu : son début, sa fin et sa valeur (v2.3.2 : réparti sur les minutes qu'il couvre) */
                      val points: List<Triple<Instant, Instant, Double>> = emptyList())
    /** v2.0 — la taille la plus récente (va au profil) */
    var tailleCm: Double? = null
    /** v2.3 — une seule lecture (±30 min autour de la séance) sert à la lecture fine ET à la lecture chevauchante */
    private suspend fun <T : Record> autour(client: HealthConnectClient, type: KClass<T>, debut: Instant, fin: Instant): List<T>? = try {
        lireTout(client, type, debut.minusSeconds(1800), fin.plusSeconds(1800))
    } catch (e: CancellationException) { throw e } catch (e: Exception) { erreurLecture = raison(e); null }
    private fun <T : Record> fin(recs0: List<T>?, debut: Instant, fin: Instant, bornes: (T) -> Pair<Instant, Instant>, valeur: (T) -> Double): Fin? = if (recs0 == null) null else try {
        val recs = recs0.filter { val (a, b) = bornes(it); b >= debut.minusSeconds(300) && a <= fin.plusSeconds(300) }
        val dans = recs.filter { val (a, b) = bornes(it); a >= debut.minusSeconds(60) && b <= fin.plusSeconds(60) && b > a }
        val total = Duration.between(debut, fin).seconds.toDouble().coerceAtLeast(1.0)
        val parOrigine = dans.groupBy { it.metadata.dataOrigin.packageName }
        val meilleur = parOrigine.maxByOrNull { (_, l) -> l.sumOf { val (a, b) = bornes(it); Duration.between(a, b).seconds } }
        if (meilleur == null) Fin(0.0, 0.0, "", 0, recs.size, recs.map { it.metadata.dataOrigin.packageName }.toSet())
        else Fin(meilleur.value.sumOf(valeur), meilleur.value.sumOf { val (a, b) = bornes(it); Duration.between(a, b).seconds } / total,
                 meilleur.key, meilleur.value.size, recs.size, recs.map { it.metadata.dataOrigin.packageName }.toSet(),
                 meilleur.value.firstOrNull()?.metadata?.device?.let { d -> listOfNotNull(d.manufacturer, d.model).joinToString(" ").ifEmpty { if (d.type == Device.TYPE_WATCH) "montre" else if (d.type == Device.TYPE_PHONE) "téléphone" else "" } } ?: "",
                 meilleur.value.map { val (a, b) = bornes(it); Triple(a, b, valeur(it)) })
    } catch (e: Exception) { erreurLecture = raison(e); null }
    /**
     * v2.1 — AUDIT « pas de KPI si je ne mets pas la montre » : le téléphone écrit ses pas par TRANCHES COURTES (quelques minutes) qui
     * débordent le début et la fin de la séance ; la lecture fine (enregistrements contenus dans la séance) n'en gardait presque rien.
     * Ici : les tranches de 30 min au plus qui CHEVAUCHENT la séance, chacune pour la part de son temps passée dans la séance. Jamais un
     * total de la journée (trop long), jamais deux tranches superposées de la même appli (couverture > 115 % : refusé).
     */
    private fun <T : Record> chevauchant(recs0: List<T>?, debut: Instant, fin: Instant, bornes: (T) -> Pair<Instant, Instant>, valeur: (T) -> Double): Fin? = if (recs0 == null) null else try {
        val recs = recs0
        val courts = recs.filter { val (a, b) = bornes(it); b > a && Duration.between(a, b).seconds <= 1800 && b > debut && a < fin }
        val total = Duration.between(debut, fin).seconds.toDouble().coerceAtLeast(1.0)
        fun dedans(r: T): Long { val (a, b) = bornes(r); return Duration.between(maxOf(a, debut), minOf(b, fin)).seconds.coerceAtLeast(0) }
        fun part(r: T): Double { val (a, b) = bornes(r); return dedans(r) / Duration.between(a, b).seconds.toDouble().coerceAtLeast(1.0) }
        val meilleur = courts.groupBy { it.metadata.dataOrigin.packageName }.maxByOrNull { (_, l) -> l.sumOf { dedans(it) } }
        if (meilleur == null) null else {
            val l = meilleur.value
            val couvert = l.sumOf { dedans(it) }.toDouble()
            if (couvert > total * 1.15) null
            else Fin(l.sumOf { valeur(it) * part(it) }, couvert / total, meilleur.key, l.size, recs.size, recs.map { it.metadata.dataOrigin.packageName }.toSet(), "",
                     l.map { val (a, b) = bornes(it); Triple(maxOf(a, debut), minOf(b, fin), valeur(it) * part(it)) })
        }
    } catch (e: Exception) { erreurLecture = raison(e); null }
    //  un identifiant sans point (« j4fe4b7… ») : l'appareil qui a mesuré (montre ou téléphone Samsung), pas une appli
    private fun appli(p: String) = when { p == "com.sec.android.app.shealth" -> "Samsung Health"; p == "com.google.android.apps.fitness" -> "Google Fit"; p.isEmpty() -> "—"
        !p.contains('.') -> "l'appareil Samsung (montre ou téléphone, ${p.take(6)}…)"; else -> p.substringAfterLast('.') }
    private fun decrire(nom: String, f: Fin?): String = when {
        f == null -> "$nom : non lisible (autorisation ?)"
        f.n == 0 -> "$nom : aucun enregistrement DANS la séance" + (if (f.nAutour > 0) " (${f.nAutour} autour, de ${f.origines.joinToString { appli(it) }} : des totaux plus longs)" else "")
        else -> "$nom : ${f.n} enregistrement(s) de ${if (f.appareil.isNotEmpty() && !f.origine.contains('.')) "l'appareil « ${f.appareil} »" else appli(f.origine)} couvrant ${Math.round(f.couverture * 100)} % de la séance"
    }

    private val NOMS_SEANCE = mapOf(
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING to "Marche", ExerciseSessionRecord.EXERCISE_TYPE_RUNNING to "Course",
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL to "Course sur tapis", ExerciseSessionRecord.EXERCISE_TYPE_BIKING to "Vélo",
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY to "Vélo d'appartement", ExerciseSessionRecord.EXERCISE_TYPE_HIKING to "Randonnée",
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL to "Natation (piscine)", ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER to "Natation",
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING to "Musculation", ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING to "Haltérophilie",
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA to "Yoga", ExerciseSessionRecord.EXERCISE_TYPE_PILATES to "Pilates",
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL to "Vélo elliptique", ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE to "Rameur",
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING to "HIIT", ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING to "Escaliers",
        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS to "Poids du corps", ExerciseSessionRecord.EXERCISE_TYPE_DANCING to "Danse",
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER to "Football", ExerciseSessionRecord.EXERCISE_TYPE_TENNIS to "Tennis",
    )

    data class Repas(val h: String, val moment: String, val nom: String, val kcal: Double?, val prot: Double?, val glu: Double?, val lip: Double?, val fib: Double?)

    /** Ce qui n'a pas pu être lu (autorisation refusée…) : dit à l'écran, jamais caché. */
    val manques = mutableListOf<String>()

    /** v2.3 — nbJours : les totaux du jour ; joursSeances : la fenêtre des séances (seules les nouvelles sont lues en détail) */
    suspend fun lire(client: HealthConnectClient, nbJours: Int = 30, joursSeances: Int = 30): List<Jour> {
        val aujourdhui = LocalDate.now(ZoneId.systemDefault())
        return lire(client, aujourdhui.minusDays((nbJours - 1).toLong()), aujourdhui, aujourdhui.minusDays((joursSeances - 1).toLong()))
    }
    /** v2.2 — le nombre de séances lues en détail par lire() (les autres : à la synchro suivante) ; l'historique en lit plus */
    var budgetSeances = 12

    /** v1.1 — une période quelconque (l'historique est lu par tranches de 30 jours, du plus récent au plus ancien). */
    suspend fun lire(client: HealthConnectClient, debut: LocalDate, fin: LocalDate, debutSeances: LocalDate = debut): List<Jour> {
        manques.clear(); luesCompletes.clear(); reportes.clear(); quotaAtteint = false; seances.clear()
        //  v2.3 — sans « Itinéraires d'exercice », la lecture du parcours (une par séance) est inutile : sautée
        val accordes = try { client.permissionController.getGrantedPermissions() } catch (e: CancellationException) { throw e } catch (e: Exception) { emptySet() }
        val parcoursPermis = PERMISSION_PARCOURS in accordes
        val zone = ZoneId.systemDefault()
        val aujourdhui = fin
        val nbJours = java.time.temporal.ChronoUnit.DAYS.between(debut, fin).toInt() + 1
        val jours = (0 until nbJours).associate { val d = debut.plusDays(it.toLong()); d to Jour(d) }
        val filtreLocal = TimeRangeFilter.between(debut.atStartOfDay(), aujourdhui.plusDays(1).atStartOfDay())

        //  v2.3 — la raison en clair (avant : le seul nom de l'exception) ; quota atteint → remis à la synchro suivante, sans essayer
        suspend fun parJour(nom: String, bloc: suspend () -> Unit) {
            if (quotaAtteint) { reportes += nom; return }
            try { bloc() } catch (e: CancellationException) { throw e } catch (e: Exception) { val r = raison(e); if (quotaAtteint) reportes += nom else manques += "$nom ($r)" }
        }

        //  v2.3 — les totaux du jour en UNE lecture (avant : 9 lectures, une par mesure) ; si une autorisation manque, mesure par mesure
        val toutes: Set<AggregateMetric<*>> = setOf(StepsRecord.COUNT_TOTAL, DistanceRecord.DISTANCE_TOTAL, ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL,
            TotalCaloriesBurnedRecord.ENERGY_TOTAL, HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX, RestingHeartRateRecord.BPM_AVG,
            ExerciseSessionRecord.EXERCISE_DURATION_TOTAL, HydrationRecord.VOLUME_TOTAL, FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL)
        fun poser(g: AggregationResultGroupedByPeriod) { jours[g.startTime.toLocalDate()]?.apply {
            val r = g.result
            r[StepsRecord.COUNT_TOTAL]?.let { pas = it }; r[DistanceRecord.DISTANCE_TOTAL]?.let { distanceM = it.inMeters }
            r[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { kcalActives = it.inKilocalories }; r[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.let { kcalTotales = it.inKilocalories }
            r[HeartRateRecord.BPM_AVG]?.let { fcMoy = it }; r[HeartRateRecord.BPM_MIN]?.let { fcMin = it }; r[HeartRateRecord.BPM_MAX]?.let { fcMax = it }
            r[RestingHeartRateRecord.BPM_AVG]?.let { fcRepos = it }; r[ExerciseSessionRecord.EXERCISE_DURATION_TOTAL]?.let { exerciceMin = it.toMinutes() }
            r[HydrationRecord.VOLUME_TOTAL]?.let { hydratationMl = it.inMilliliters }; r[FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL]?.let { etages = it }
        } }
        var groupeOk = false
        parJour("totaux du jour") {
            try { garde(); client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(toutes, filtreLocal, Period.ofDays(1))).forEach { poser(it) }; groupeOk = true }
            catch (e: CancellationException) { throw e } catch (e: Exception) { if (estQuota(e)) throw e }      // autre refus : mesure par mesure, ci-dessous
        }
        if (!groupeOk) for ((nom, m) in listOf("pas" to setOf(StepsRecord.COUNT_TOTAL), "distance" to setOf(DistanceRecord.DISTANCE_TOTAL),
                "calories actives" to setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL), "calories totales" to setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL),
                "fréquence cardiaque" to setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX), "FC au repos" to setOf(RestingHeartRateRecord.BPM_AVG),
                "durée des séances" to setOf(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL), "eau bue" to setOf(HydrationRecord.VOLUME_TOTAL), "étages" to setOf(FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL)))
            parJour(nom) { garde(); client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(m, filtreLocal, Period.ofDays(1))).forEach { poser(it) } }

        //  mesure par mesure (sur la même période, un jour de marge pour la nuit d'avant)
        val de = debut.minusDays(1).atStartOfDay(zone).toInstant()
        val a = minOf(Instant.now(), aujourdhui.plusDays(1).atStartOfDay(zone).toInstant())
        parJour("sommeil") {
            //  par nuit (jour du réveil) : durée sans les éveils, phases, premier coucher et dernier réveil
            class Nuit { var min = 0L; var profond = 0L; var leger = 0L; var rem = 0L; var eveil = 0L; var phases = false; var coucher: Instant? = null; var reveil: Instant? = null }
            val parNuit = mutableMapOf<LocalDate, Nuit>()
            lireTout(client, SleepSessionRecord::class, de, a).forEach { s ->
                fun dureeDe(t: Int) = s.stages.filter { it.stage == t }.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() }
                val eveil = dureeDe(SleepSessionRecord.STAGE_TYPE_AWAKE) + dureeDe(SleepSessionRecord.STAGE_TYPE_OUT_OF_BED) + dureeDe(7)   // 7 = éveillé au lit
                val min = Duration.between(s.startTime, s.endTime).toMinutes() - eveil
                //  une sieste (moins de 90 min, finie entre 10 h et 20 h) ne compte pas comme la nuit
                val h = s.endTime.atZone(zone).hour
                if (min <= 0 || (min < 90 && h in 10..19)) return@forEach
                val n = parNuit.getOrPut(s.endTime.atZone(zone).toLocalDate()) { Nuit() }
                n.min += min; n.eveil += eveil
                n.profond += dureeDe(SleepSessionRecord.STAGE_TYPE_DEEP); n.leger += dureeDe(SleepSessionRecord.STAGE_TYPE_LIGHT); n.rem += dureeDe(SleepSessionRecord.STAGE_TYPE_REM)
                if (s.stages.isNotEmpty()) n.phases = true
                val c0 = n.coucher; if (c0 == null || s.startTime < c0) n.coucher = s.startTime
                val r0 = n.reveil; if (r0 == null || s.endTime > r0) n.reveil = s.endTime
            }
            fun minutes(t: Instant?) = t?.atZone(zone)?.let { it.hour * 60 + it.minute }
            parNuit.forEach { (d, n) -> jours[d]?.apply {
                sommeilMin = n.min.coerceAtMost(1440); coucherMin = minutes(n.coucher); reveilMin = minutes(n.reveil)
                if (n.phases) { profondMin = n.profond; legerMin = n.leger; remMin = n.rem; eveilMin = n.eveil }
            } }
        }
        parJour("alimentation") {
            val moments = mapOf(1 to "petit-dejeuner", 2 to "dejeuner", 3 to "diner", 4 to "collation")
            val lus = lireTout(client, NutritionRecord::class, debut.atStartOfDay(zone).toInstant(), a)
            jours.values.forEach { it.repas = mutableListOf() }        // lue sans erreur : un jour sans aliment est un jour sans aliment
            lus.sortedBy { it.startTime }.forEach { n ->
                val t = n.startTime.atZone(zone)
                val j = jours[t.toLocalDate()] ?: return@forEach
                val r = Repas("%02d:%02d".format(t.hour, t.minute), moments[n.mealType] ?: "", n.name ?: "",
                    n.energy?.inKilocalories, n.protein?.inGrams, n.totalCarbohydrate?.inGrams, n.totalFat?.inGrams, n.dietaryFiber?.inGrams)
                j.repas?.add(r)
                fun plus(v: Double?, x: Double?) = if (x == null) v else (v ?: 0.0) + x
                j.kcalMangees = plus(j.kcalMangees, r.kcal); j.protG = plus(j.protG, r.prot); j.gluG = plus(j.gluG, r.glu)
                j.lipG = plus(j.lipG, r.lip); j.fibG = plus(j.fibG, r.fib); j.sucreG = plus(j.sucreG, n.sugar?.inGrams)
            }
        }
        parJour("séances") {
            var budget = budgetSeances
            lireTout(client, ExerciseSessionRecord::class, debutSeances.atStartOfDay(zone).toInstant(), a).sortedByDescending { it.startTime }.forEach { s ->
                if (Duration.between(s.startTime, s.endTime).seconds < 60) return@forEach
                val modif = s.metadata.lastModifiedTime.toEpochMilli()
                if (dejaLues[s.metadata.id] == modif) return@forEach          // déjà lue en entier : le serveur la garde
                if (quotaAtteint) return@forEach                                // v2.3 — quota atteint : la suite à la prochaine synchro
                if (budget-- <= 0) return@forEach                               // la suite à la prochaine synchro
                val erreurs = mutableListOf<String>()
                val nom = s.title?.takeIf { it.isNotBlank() } ?: NOMS_SEANCE[s.exerciseType] ?: "Séance"
                val x = Seance(s.metadata.id, s.startTime, s.endTime, s.exerciseType, nom.take(40))
                val f = TimeRangeFilter.between(s.startTime, s.endTime)
                //  v1.3 — chaque mesure demandée À PART : une autorisation manquante (vitesse, dénivelé…) ne vide plus toute la séance
                //  v2.2 — toutes les mesures en UNE lecture (le quota de Health Connect) ; si une autorisation manque, mesure par mesure
                //  v2.3.2 — AUDIT : la vitesse max (SPEED_MAX) n'est PAS calculable par le Health Connect de Samsung (« Unsupported aggregation
                //  type ») : elle faisait échouer la lecture groupée (6 lectures au lieu d'une) et rendait la séance « incomplète », relue à
                //  chaque synchro. Elle se déduit de la courbe de vitesse, plus bas.
                val groupe = try { garde(); client.aggregate(AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL, HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN,
                    HeartRateRecord.BPM_MAX, ElevationGainedRecord.ELEVATION_GAINED_TOTAL), f)) } catch (e: CancellationException) { throw e } catch (e: Exception) { if (estQuota(e)) raison(e); null }
                suspend fun <T : Any> un(nom: String, m: AggregateMetric<T>): T? = if (groupe != null) groupe[m]
                    else try { garde(); client.aggregate(AggregateRequest(setOf(m), f))[m] } catch (e: CancellationException) { throw e }
                    catch (e: IllegalArgumentException) { x.inventaire += nom to "non calculable par Health Connect sur ce téléphone"; null }   // pas une lecture à refaire
                    catch (e: Exception) { erreurs += "$nom : ${raison(e)}"; null }
                x.distanceM = un("Distance", DistanceRecord.DISTANCE_TOTAL)?.inMeters
                //  v1.6 — pas et calories : seulement ce qui est écrit POUR la séance (couvert à 50 % au moins), jamais une part du jour
                //  v2.3 — une lecture par mesure (±30 min), partagée par la lecture fine et la lecture chevauchante
                erreurLecture = null
                val recPas = autour(client, StepsRecord::class, s.startTime, s.endTime)
                val fPas = fin(recPas, s.startTime, s.endTime, { it.startTime to it.endTime }, { it.count.toDouble() })
                if (fPas == null) erreurs += "Pas : ${erreurLecture ?: "?"}"
                erreurLecture = null
                val recAct = autour(client, ActiveCaloriesBurnedRecord::class, s.startTime, s.endTime)
                val fAct = fin(recAct, s.startTime, s.endTime, { it.startTime to it.endTime }, { it.energy.inKilocalories })
                if (fAct == null) erreurs += "Calories actives : ${erreurLecture ?: "?"}"
                erreurLecture = null
                val fTot = fin(autour(client, TotalCaloriesBurnedRecord::class, s.startTime, s.endTime), s.startTime, s.endTime, { it.startTime to it.endTime }, { it.energy.inKilocalories })
                if (fTot == null) erreurs += "Calories totales : ${erreurLecture ?: "?"}" 
                var pointsPas: List<Triple<Instant, Instant, Double>> = emptyList()
                var cPas: Fin? = null
                if (fPas != null && fPas.couverture >= 0.5) { x.pas = Math.round(fPas.valeur); x.pasSeance = true; pointsPas = fPas.points }
                else {
                    //  v2.1 — téléphone seul : la part des tranches courtes passée dans la séance
                    erreurLecture = null
                    cPas = chevauchant(recPas, s.startTime, s.endTime, { it.startTime to it.endTime }, { it.count.toDouble() })
                    erreurLecture?.let { erreurs += "Pas (tranches) : $it" }
                    val c = cPas
                    if (c != null && c.couverture >= 0.7) { x.pas = Math.round(c.valeur); x.pasSeance = true; pointsPas = c.points }
                }
                //  v1.7 — priorité au chiffre de l'ENTITÉ séance de Samsung Health : un enregistrement de calories totales qui couvre
                //  toute la séance (c'est « Calories entraînement » dans Samsung Health) ; sinon les calories actives, sinon les totales
                when {
                    fTot != null && fTot.origine == "com.sec.android.app.shealth" && fTot.n <= 2 && fTot.couverture >= 0.9 -> { x.kcal = fTot.valeur; x.kcalType = "seance" }
                    fAct != null && fAct.couverture >= 0.5 -> { x.kcal = fAct.valeur; x.kcalType = "actives" }
                    fTot != null && fTot.couverture >= 0.5 -> { x.kcal = fTot.valeur; x.kcalType = "totales" }
                }
                if (x.kcal == null) {
                    //  v2.1 — même lecture « en part de tranches courtes » pour les calories actives
                    erreurLecture = null
                    val cAct = chevauchant(recAct, s.startTime, s.endTime, { it.startTime to it.endTime }, { it.energy.inKilocalories })
                    erreurLecture?.let { erreurs += "Calories (tranches) : $it" }
                    if (cAct != null && cAct.couverture >= 0.7) { x.kcal = cAct.valeur; x.kcalType = "actives" }
                }
                x.detailGrossier = x.pas == null || x.kcal == null
                if (seances.none { it.debut > s.startTime }) {
                    val z = s.startTime.atZone(zone)
                    diagnostic = "Dernière séance (${x.nom}, %02d/%02d à %02d:%02d) :\n".format(z.dayOfMonth, z.monthValue, z.hour, z.minute) +
                        listOf(decrire("Pas", fPas), decrire("Calories actives", fAct), decrire("Calories totales", fTot)).joinToString("\n") +
                        (cPas?.let { c -> "\nPas (tranches qui chevauchent la séance) : ${c.n} de ${appli(c.origine)}, ${Math.round(c.couverture * 100)} % de la séance → ${Math.round(c.valeur)} pas" } ?: "") +
                        "\nDistance ${x.distanceM?.let { "%.2f km".format(it / 1000) } ?: "—"} (mesure réelle)"
                }
                x.fcMoy = un("FC", HeartRateRecord.BPM_AVG); x.fcMin = un("FC", HeartRateRecord.BPM_MIN); x.fcMax = un("FC", HeartRateRecord.BPM_MAX)
                x.deniveleM = un("Dénivelé", ElevationGainedRecord.ELEVATION_GAINED_TOTAL)?.inMeters
                x.source = s.metadata.dataOrigin.packageName
                //  v1.8 — l'appareil qui a enregistré (montre ou téléphone)
                x.appareil = when (s.metadata.device?.type) { Device.TYPE_WATCH -> "montre"; Device.TYPE_PHONE -> "telephone"; null -> ""; else -> "autre" }
                x.appareilModele = s.metadata.device?.let { d -> listOfNotNull(d.manufacturer, d.model).joinToString(" ") }?.take(40) ?: ""
                //  v1.8 — temps actif (sans les pauses) et tours (longueur, durée, début en s)
                val pauses = s.segments.filter { it.segmentType == ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE }.sumOf { Duration.between(it.startTime, it.endTime).seconds }
                if (s.segments.isNotEmpty()) x.dureeActiveS = Duration.between(s.startTime, s.endTime).seconds - pauses
                x.tours = s.laps.mapNotNull { l -> l.length?.inMeters?.let { m -> Triple(m, Duration.between(l.startTime, l.endTime).seconds, Duration.between(s.startTime, l.startTime).seconds) } }
                //  v1.8 — le parcours GPS : lu séance par séance (readRecord), allégé à 400 points au plus
                if (!parcoursPermis) {
                    //  v2.3 — « Itinéraires d'exercice » non accordé : pas de lecture inutile (le Pont propose l'accord pour la plus récente)
                    if (seanceSansParcours == null || s.startTime > seanceSansParcoursDebut) { seanceSansParcours = s.metadata.id; seanceSansParcoursDebut = s.startTime }
                    x.inventaire += "Parcours GPS" to "non lu : « Itinéraires d'exercice » non accordé au Pont dans Health Connect"
                } else try {
                    garde()
                    val complet = client.readRecord(ExerciseSessionRecord::class, s.metadata.id).record
                    when (val rr = complet.exerciseRouteResult) {
                        is ExerciseRouteResult.Data -> {
                            val pts = rr.exerciseRoute.route
                            val pas = maxOf(1, (pts.size + 399) / 400)
                            x.parcours = pts.filterIndexed { i, _ -> i % pas == 0 || i == pts.size - 1 }.map { p ->
                                doubleArrayOf(p.latitude, p.longitude, p.altitude?.inMeters ?: Double.NaN, Duration.between(s.startTime, p.time).seconds.toDouble()) }
                        }
                        is ExerciseRouteResult.ConsentRequired -> { x.parcoursConsentement = true; if (seanceSansParcours == null || s.startTime > seanceSansParcoursDebut) { seanceSansParcours = s.metadata.id; seanceSansParcoursDebut = s.startTime } }
                        else -> x.inventaire += "Parcours GPS" to "aucun parcours écrit dans Health Connect par ${appli(s.metadata.dataOrigin.packageName)}"
                    }
                } catch (e: CancellationException) { throw e } catch (e: Exception) { erreurs += "Parcours : ${raison(e)}" }
                x.pasSec = maxOf(60L, (Duration.between(s.startTime, s.endTime).seconds + 299) / 300).toInt()
                //  la FC minute par minute (au plus 300 points : au-delà de 5 h, par tranches plus longues)
                try {
                    val points = lireTout(client, HeartRateRecord::class, s.startTime, s.endTime).flatMap { it.samples }
                        .filter { it.time >= s.startTime && it.time <= s.endTime }.sortedBy { it.time }
                    if (points.isNotEmpty()) {
                        val duree = Duration.between(s.startTime, s.endTime).seconds
                        val pas = maxOf(60L, (duree + 299) / 300)
                        x.pasSec = pas.toInt()
                        //  v2.3.2 — une case par pas de temps : une minute sans mesure prend la valeur d'avant (la courbe reste calée sur l'heure)
                        val parCase = points.groupBy { Duration.between(s.startTime, it.time).seconds / pas }.mapValues { (_, l) -> l.map { it.beatsPerMinute }.average().toInt() }
                        val nbCases = ((duree + pas - 1) / pas).toInt().coerceIn(1, 400)
                        var avant = parCase.toSortedMap().values.first()
                        x.fcCourbe = (0 until nbCases).map { k -> (parCase[k.toLong()] ?: avant).also { avant = it } }
                    }
                } catch (e: CancellationException) { throw e } catch (e: Exception) { erreurs += "FC minute par minute : ${raison(e)}" }
                //  v1.3 — la vitesse minute par minute (comme le graphique de Samsung Health)
                try {
                    val v = lireTout(client, SpeedRecord::class, s.startTime, s.endTime).flatMap { it.samples }
                        .filter { it.time >= s.startTime && it.time <= s.endTime }.sortedBy { it.time }
                    if (v.isNotEmpty()) {
                        val pas = x.pasSec.toLong()
                        //  v2.3.2 — une case par pas de temps ; une minute SANS mesure de vitesse = à l'arrêt (Samsung n'en écrit pas pendant une pause) :
                        //  0 km/h. Le serveur en tire le temps d'entraînement (pauses retirées), comme « Durée entraînement » de Samsung Health.
                        val parCase = v.groupBy { Duration.between(s.startTime, it.time).seconds / pas }.mapValues { (_, l) -> Math.round(l.map { it.speed.inKilometersPerHour }.average() * 10) / 10.0 }
                        val nbCases = ((Duration.between(s.startTime, s.endTime).seconds + pas - 1) / pas).toInt().coerceIn(1, 400)
                        x.vitesseCourbe = (0 until nbCases).map { k -> parCase[k.toLong()] ?: 0.0 }
                        x.vitesseMaxKmh = parCase.values.maxOrNull()          // la meilleure minute (jamais un pic isolé du GPS)
                        //  v2.3.3 — le temps EN MOUVEMENT à la seconde : entre deux mesures de vitesse rapprochées (≤ 30 s), compté si ≥ 1 km/h ;
                        //  un trou (pause : Samsung n'écrit plus de vitesse) ne compte pas. Plus juste que des minutes entières (48:00 au lieu de 45:44).
                        var mv = 0L
                        for (i in 0 until v.size - 1) { val dt = Duration.between(v[i].time, v[i + 1].time).seconds; if (dt in 1..30 && v[i].speed.inKilometersPerHour >= 1.0) mv += dt }
                        if (mv >= 60) x.mouvementS = mv
                    }
                } catch (e: CancellationException) { throw e } catch (e: Exception) { erreurs += "Vitesse minute par minute : ${raison(e)}" }
                //  v2.1 — les pas par pas de temps (même découpage que la FC) : la cadence minute par minute, donc la cadence max
                if (pointsPas.isNotEmpty()) {
                    val p = x.pasSec.toLong().coerceAtLeast(1)
                    val nb = ((Duration.between(s.startTime, s.endTime).seconds + p - 1) / p).toInt().coerceIn(1, 400)
                    val tab = DoubleArray(nb)
                    //  v2.3.2 — AUDIT « cadence max 200 en marchant » : un enregistrement de 2 min était compté dans UNE minute (celle de son milieu) ;
                    //  il est maintenant réparti au prorata du temps sur les minutes qu'il couvre (borné à la séance)
                    pointsPas.forEach { (a0, b0, v) ->
                        val a = maxOf(a0, s.startTime); val b = minOf(b0, s.endTime)
                        val d = Duration.between(a, b).seconds
                        if (d <= 0) { tab[(Duration.between(s.startTime, a).seconds / p).toInt().coerceIn(0, nb - 1)] += v; return@forEach }
                        var k = Duration.between(s.startTime, a).seconds / p
                        while (k * p < Duration.between(s.startTime, b).seconds && k < nb) {
                            val de = maxOf(k * p, Duration.between(s.startTime, a).seconds); val jusqua = minOf((k + 1) * p, Duration.between(s.startTime, b).seconds)
                            if (jusqua > de) tab[k.toInt().coerceIn(0, nb - 1)] += v * (jusqua - de) / d
                            k++
                        }
                    }
                    x.pasCourbe = tab.map { Math.round(it).toInt() }
                }
                //  v2.2 — l'inventaire de ce que Health Connect contient pour la séance (affiché sous la séance dans l'appli Santé)
                fun nb(n: Int, mot: String) = if (n == 0) "aucun" else "$n $mot"
                val inv = mutableListOf<Pair<String, String>>()
                inv += "Appareil" to (when (x.appareil) { "montre" -> "montre"; "telephone" -> "téléphone"; "" -> "non dit"; else -> "type non précisé" } + (if (x.appareilModele.isNotEmpty()) " (${x.appareilModele})" else "") + " · ${appli(x.source)}")
                inv += "Distance" to (x.distanceM?.let { "%.2f km".format(it / 1000) } ?: "aucun enregistrement")
                inv += "Pas" to (if (x.pas != null) "${x.pas} (" + (if (fPas != null && fPas.couverture >= 0.5) "enregistrés pour la séance" else "part des tranches qui la chevauchent") + ")"
                                 else decrire("Pas", fPas).substringAfter(": ") + (cPas?.let { c -> " ; tranches qui chevauchent : ${Math.round(c.couverture * 100)} % de la séance" } ?: ""))
                inv += "Calories" to (x.kcal?.let { "${Math.round(it)} kcal (" + (mapOf("seance" to "séance Samsung", "actives" to "actives", "totales" to "totales")[x.kcalType] ?: x.kcalType) + ")" }
                                      ?: (decrire("Calories actives", fAct).substringAfter(": ") + " ; totales : " + decrire("Calories totales", fTot).substringAfter(": ")))
                inv += "Fréquence cardiaque" to (if (x.fcCourbe.isNotEmpty()) nb(x.fcCourbe.size, "minutes mesurées") else if (x.fcMoy != null) "moyenne seulement" else "aucune mesure")
                inv += "Vitesse" to (if (x.vitesseCourbe.isNotEmpty()) nb(x.vitesseCourbe.size, "minutes mesurées") else "aucune mesure")
                if (x.parcours.isNotEmpty()) inv += "Parcours GPS" to "${x.parcours.size} points" else if (x.parcoursConsentement) inv += "Parcours GPS" to "accord requis (Itinéraires d'exercice)"
                inv += "Pauses et tours" to "${nb(s.segments.count { it.segmentType == ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE }, "pause(s)")}, ${nb(s.laps.size, "tour(s)")}"
                x.inventaire = (inv + x.inventaire + erreurs.distinct().map { "⚠️ Lecture refusée" to it }).toMutableList()
                x.lecturePartielle = erreurs.isNotEmpty()
                //  mémorisée comme lue en entier : sans refus, finie depuis 6 h (Samsung écrit parfois distance et calories après coup),
                //  et, si elle est vide (ni distance, ni pas, ni calories), seulement au bout de 48 h
                val depuis = Duration.between(s.endTime, Instant.now()).toHours()
                val vide = x.distanceM == null && x.pas == null && x.kcal == null
                if (erreurs.isEmpty() && depuis >= 6 && (!vide || depuis >= 48)) luesCompletes[s.metadata.id] = modif
                seances += x
            }
        }
        val sansRepos = jours.values.filter { it.fcRepos == null && it.fcMoy != null }.map { it.date }
        if (sansRepos.isNotEmpty()) parJour("FC au repos estimée") {
            lireTout(client, HeartRateRecord::class, sansRepos.min().atStartOfDay(zone).toInstant(), minOf(a, sansRepos.max().plusDays(1).atStartOfDay(zone).toInstant())).flatMap { it.samples }
                .groupBy { it.time.atZone(zone).toLocalDate() }
                .forEach { (d, l) -> if (l.size >= 10) { val tri = l.map { it.beatsPerMinute }.sorted(); val n = maxOf(3, tri.size / 10); jours[d]?.fcReposEst = Math.round(tri.take(n).average()) } }
        }
        //  v2.0 — les autres mesures : la dernière du jour (la moyenne pour la tension), les totaux du jour pour l'eau bue et les étages
        suspend fun <T : Record> parDerniere(nom: String, type: KClass<T>, temps: (T) -> Instant, poser: (Jour, T) -> Unit) = parJour(nom) {
            lireTout(client, type, de, a).sortedBy(temps).forEach { r -> jours[temps(r).atZone(zone).toLocalDate()]?.let { poser(it, r) } }
        }
        parDerniere("VO2 max", Vo2MaxRecord::class, { it.time }) { j, r -> j.vo2max = r.vo2MillilitersPerMinuteKilogram }
        parDerniere("masse grasse", BodyFatRecord::class, { it.time }) { j, r -> j.graissePct = r.percentage.value }
        parDerniere("masse maigre", LeanBodyMassRecord::class, { it.time }) { j, r -> j.masseMaigreKg = r.mass.inKilograms }
        parDerniere("masse osseuse", BoneMassRecord::class, { it.time }) { j, r -> j.masseOsseuseKg = r.mass.inKilograms }
        parDerniere("eau corporelle", BodyWaterMassRecord::class, { it.time }) { j, r -> j.eauCorporelleKg = r.mass.inKilograms }
        parDerniere("métabolisme de base", BasalMetabolicRateRecord::class, { it.time }) { j, r -> j.kcalRepos = r.basalMetabolicRate.inKilocaloriesPerDay }
        parDerniere("glycémie", BloodGlucoseRecord::class, { it.time }) { j, r -> j.glycemie = r.level.inMilligramsPerDeciliter }
        parDerniere("fréquence respiratoire", RespiratoryRateRecord::class, { it.time }) { j, r -> j.freqResp = r.rate }
        parDerniere("température", BodyTemperatureRecord::class, { it.time }) { j, r -> j.temperature = r.temperature.inCelsius }
        parJour("tension") {
            lireTout(client, BloodPressureRecord::class, de, a).groupBy { it.time.atZone(zone).toLocalDate() }.forEach { (d, l) ->
                jours[d]?.apply { tensionSys = l.map { it.systolic.inMillimetersOfMercury }.average(); tensionDia = l.map { it.diastolic.inMillimetersOfMercury }.average() } }
        }
        parJour("taille") { lireTout(client, HeightRecord::class, de, a).maxByOrNull { it.time }?.let { tailleCm = it.height.inMeters * 100 } }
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

    /** v1.4 — la date de la plus ancienne donnée de Health Connect (pas, sommeil, poids, séances, FC) : jusqu'où remonter. */
    suspend fun plusAncienneDate(client: HealthConnectClient): LocalDate? {
        val zone = ZoneId.systemDefault()
        val filtre = TimeRangeFilter.between(Instant.parse("2000-01-01T00:00:00Z"), Instant.now())
        val dates = mutableListOf<Instant>()
        suspend fun premier(bloc: suspend () -> Instant?) { try { bloc()?.let { dates += it } } catch (e: Exception) { } }
        premier { client.readRecords(ReadRecordsRequest(StepsRecord::class, filtre, ascendingOrder = true, pageSize = 1)).records.firstOrNull()?.startTime }
        premier { client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, filtre, ascendingOrder = true, pageSize = 1)).records.firstOrNull()?.startTime }
        premier { client.readRecords(ReadRecordsRequest(WeightRecord::class, filtre, ascendingOrder = true, pageSize = 1)).records.firstOrNull()?.time }
        premier { client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, filtre, ascendingOrder = true, pageSize = 1)).records.firstOrNull()?.startTime }
        premier { client.readRecords(ReadRecordsRequest(HeartRateRecord::class, filtre, ascendingOrder = true, pageSize = 1)).records.firstOrNull()?.startTime }
        return dates.minOrNull()?.atZone(zone)?.toLocalDate()
    }

    private suspend fun <T : Record> lireTout(client: HealthConnectClient, type: KClass<T>, de: Instant, a: Instant): List<T> {
        val out = mutableListOf<T>()
        var jeton: String? = null
        do {
            garde()
            //  v2.3.1 — pages de 5 000 (le maximum ; 1 000 par défaut) : jusqu'à 5 fois moins de lectures sur les longues périodes
            val rep = client.readRecords(ReadRecordsRequest(recordType = type, timeRangeFilter = TimeRangeFilter.between(de, a), pageSize = 5000, pageToken = jeton))
            out += rep.records
            //  un jeton de page identique au précédent : Health Connect renverrait la même page sans fin (vu sur Android 13) → on s'arrête
            val suivant = rep.pageToken
            jeton = if (suivant == jeton) null else suivant
        } while (!jeton.isNullOrEmpty() && out.size < 20000)
        return out
    }
}
