package ma.financemaster.pont

import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.ZoneId

/** Les réglages : l'adresse du serveur et l'autorisation, recopiées de l'appli Santé (comme pour HC Webhook). */
class Reglages(context: Context) {
    private val p = context.getSharedPreferences("pont", Context.MODE_PRIVATE)
    var adresse: String get() = p.getString("adresse", "") ?: ""; set(v) = p.edit().putString("adresse", v.trim()).apply()
    var autorisation: String get() = p.getString("autorisation", "") ?: ""; set(v) = p.edit().putString("autorisation", v.trim()).apply()
    var jeton: String get() = p.getString("jeton", "") ?: ""; set(v) = p.edit().putString("jeton", v.trim()).apply()
    var derniere: String get() = p.getString("derniere", "") ?: ""; set(v) = p.edit().putString("derniere", v).apply()
    var dernierEtat: String get() = p.getString("etat", "") ?: ""; set(v) = p.edit().putString("etat", v).apply()
    var pasAujourdhui: Long get() = p.getLong("pas_auj", -1); set(v) = p.edit().putLong("pas_auj", v).apply()
    //  v1.1 — la synchro réglée depuis l'appli Santé (PC) : intervalle, dernière demande traitée, historique
    var derniereMs: Long get() = p.getLong("derniere_ms", 0); set(v) = p.edit().putLong("derniere_ms", v).apply()
    var intervalleMin: Int get() = p.getInt("intervalle", 60); set(v) = p.edit().putInt("intervalle", v).apply()
    var demandeTraitee: String get() = p.getString("demande_traitee", "") ?: ""; set(v) = p.edit().putString("demande_traitee", v).apply()
    var histoTraite: String get() = p.getString("histo_traite", "") ?: ""; set(v) = p.edit().putString("histo_traite", v).apply()
    /** l'historique en cours : la date la plus ancienne déjà envoyée ("" = pas commencé), et les tranches vides d'affilée */
    var histoCurseur: String get() = p.getString("histo_curseur", "") ?: ""; set(v) = p.edit().putString("histo_curseur", v).apply()
    var histoVides: Int get() = p.getInt("histo_vides", 0); set(v) = p.edit().putInt("histo_vides", v).apply()
    var histoDebut: String get() = p.getString("histo_debut", "") ?: ""; set(v) = p.edit().putString("histo_debut", v).apply()
    /** v1.5 — le numéro de la dernière récupération lancée : une tâche plus ancienne (annulée) n'écrit plus par-dessus l'état de la nouvelle */
    var histoJeton: String get() = p.getString("histo_jeton", "") ?: ""; set(v) = p.edit().putString("histo_jeton", v).apply()
    var diagnostic: String get() = p.getString("diag", "") ?: ""; set(v) = p.edit().putString("diag", v).apply()
    var seanceSansParcours: String get() = p.getString("sans_parcours", "") ?: ""; set(v) = p.edit().putString("sans_parcours", v).apply()
    var histoEtat: String get() = p.getString("histo_etat", "") ?: ""; set(v) = p.edit().putString("histo_etat", v).apply()
    /** v2.2 — les séances déjà lues EN ENTIER et envoyées : identifiant → date de modification (une séance modifiée est relue) */
    var seancesLues: Map<String, Long>
        get() = (p.getString("seances_lues", "") ?: "").split(';').mapNotNull { e -> e.split('=').takeIf { it.size == 2 }?.let { (k, v) -> v.toLongOrNull()?.let { k to it } } }.toMap()
        set(v) = p.edit().putString("seances_lues", v.entries.toList().takeLast(800).joinToString(";") { "${it.key}=${it.value}" }).apply()
    /** v2.3 — le dernier essai (réussi ou non) et la dernière relecture complète des 30 jours */
    var derniereTentativeMs: Long get() = p.getLong("derniere_tentative_ms", 0); set(v) = p.edit().putLong("derniere_tentative_ms", v).apply()
    var dernierCompletMs: Long get() = p.getLong("dernier_complet_ms", 0); set(v) = p.edit().putLong("dernier_complet_ms", v).apply()
    val pret: Boolean get() = adresse.startsWith("https://") || adresse.startsWith("http://")
}

/** L'envoi au serveur : le format « fm_pont_1 » (sante/sante_pont.php). */
object Envoi {
    const val FORMAT = "fm_pont_1"

    fun corps(jours: List<Lecteur.Jour>, test: Boolean = false, seances: List<Lecteur.Seance> = emptyList(), manques: List<String> = emptyList(), reportes: List<String> = emptyList()): String {
        val liste = JSONArray()
        jours.forEach { j ->
            val o = JSONObject().put("date", j.date.toString())
            fun mettre(cle: String, v: Number?) { if (v != null) o.put(cle, v) }
            mettre("pas", j.pas); mettre("distance_m", j.distanceM?.let { Math.round(it) }); mettre("kcal_actives", j.kcalActives?.let { Math.round(it) })
            mettre("kcal_totales", j.kcalTotales?.let { Math.round(it) }); mettre("fc_moy", j.fcMoy); mettre("fc_min", j.fcMin); mettre("fc_max", j.fcMax)
            mettre("fc_repos", j.fcRepos); mettre("fc_repos_est", j.fcReposEst);
            fun d1(v: Double?) = v?.let { Math.round(it * 10) / 10.0 }
            mettre("vo2max", d1(j.vo2max)); mettre("graisse_pct", d1(j.graissePct)); mettre("masse_maigre_kg", d1(j.masseMaigreKg)); mettre("masse_osseuse_kg", d1(j.masseOsseuseKg))
            mettre("eau_corporelle_kg", d1(j.eauCorporelleKg)); mettre("kcal_repos", j.kcalRepos?.let { Math.round(it) }); mettre("tension_sys", j.tensionSys?.let { Math.round(it) }); mettre("tension_dia", j.tensionDia?.let { Math.round(it) })
            mettre("glycemie", j.glycemie?.let { Math.round(it) }); mettre("hydratation_ml", j.hydratationMl?.let { Math.round(it) }); mettre("freq_resp", d1(j.freqResp)); mettre("temperature", d1(j.temperature)); mettre("etages", j.etages?.let { Math.round(it) })
            mettre("exercice_min", j.exerciceMin); mettre("sommeil_min", j.sommeilMin)
            mettre("poids_kg", j.poidsKg?.let { Math.round(it * 10) / 10.0 }); mettre("vfc_ms", j.vfcMs?.let { Math.round(it) }); mettre("spo2", j.spo2?.let { Math.round(it * 10) / 10.0 })
            mettre("sommeil_profond_min", j.profondMin); mettre("sommeil_leger_min", j.legerMin); mettre("sommeil_rem_min", j.remMin); mettre("sommeil_eveil_min", j.eveilMin)
            mettre("coucher_min", j.coucherMin); mettre("reveil_min", j.reveilMin)
            fun g(v: Double?) = v?.let { Math.round(it * 10) / 10.0 }
            mettre("kcal_mangees", j.kcalMangees?.let { Math.round(it) }); mettre("prot_g", g(j.protG)); mettre("glu_g", g(j.gluG)); mettre("lip_g", g(j.lipG)); mettre("fib_g", g(j.fibG)); mettre("sucre_g", g(j.sucreG))
            //  la liste des aliments (elle remplace celle du jour) : envoyée si non vide, ou si le jour porte autre chose
            val repas = j.repas
            if (repas != null && (repas.isNotEmpty() || o.length() > 1)) o.put("repas_hc", JSONArray().apply { repas.forEach { r ->
                put(JSONObject().put("h", r.h).put("moment", r.moment).put("nom", r.nom).apply {
                    r.kcal?.let { put("kcal", Math.round(it)) }; r.prot?.let { put("prot", g(it)) }; r.glu?.let { put("glu", g(it)) }; r.lip?.let { put("lip", g(it)) }; r.fib?.let { put("fib", g(it)) } })
            } })
            if (o.length() > 1) liste.put(o)
        }
        return JSONObject().put("format", FORMAT).put("version", BuildConfigVersion.NOM).put("appareil", Build.MODEL ?: "").apply { Lecteur.tailleCm?.let { put("taille_cm", Math.round(it * 10) / 10.0) } }
            .put("fuseau", ZoneId.systemDefault().id).put("test", test).put("jours", liste)
            //  v2.3 — ce qui n'a pas pu être lu (affiché dans l'appli Santé) ; « quota » : la limite de lectures de Health Connect atteinte
            .put("manques", JSONArray(manques.take(30).map { it.take(120) })).put("reportes", JSONArray(reportes.take(30).map { it.take(60) })).put("quota", reportes.isNotEmpty()).put("seances", JSONArray().apply { seances.forEach { x ->
                val z = x.debut.atZone(ZoneId.systemDefault())
                put(JSONObject().put("id", "hc_" + x.id.take(56)).put("date", z.toLocalDate().toString()).put("heure", "%02d:%02d".format(z.hour, z.minute))
                    .put("nom", x.nom).put("type", x.type).put("duree_s", java.time.Duration.between(x.debut, x.fin).seconds).apply {
                        x.distanceM?.let { put("distance_m", Math.round(it)) }; x.pas?.let { put("pas", it) }; x.kcal?.let { put("kcal", Math.round(it)) }
                        x.fcMoy?.let { put("fc_moy", it) }; x.fcMin?.let { put("fc_min", it) }; x.fcMax?.let { put("fc_max", it) }
                        x.vitesseMaxKmh?.let { put("vitesse_max_kmh", Math.round(it * 10) / 10.0) }; x.deniveleM?.let { put("denivele_m", Math.round(it)) }
                        put("fc_pas_s", x.pasSec)
                        if (x.fcCourbe.isNotEmpty()) put("fc_courbe", JSONArray(x.fcCourbe))
                        if (x.vitesseCourbe.isNotEmpty()) put("vitesse_courbe", JSONArray(x.vitesseCourbe))
                        if (x.pasCourbe.isNotEmpty()) put("pas_courbe", JSONArray(x.pasCourbe))
                        if (x.source.isNotEmpty()) put("appli", x.source)
                        if (x.kcalType.isNotEmpty()) put("kcal_type", x.kcalType)
                        if (x.detailGrossier) put("detail_grossier", true)
                        if (x.pasSeance) put("pas_seance", true)
                        if (x.appareil.isNotEmpty()) put("appareil", x.appareil)
                        x.dureeActiveS?.let { put("duree_active_s", it) }
                        x.mouvementS?.let { put("mouvement_hc_s", it) }
                        if (x.tours.isNotEmpty()) put("tours", JSONArray().apply { x.tours.forEach { (m, d, t0) -> put(JSONArray().put(Math.round(m)).put(d).put(t0)) } })
                        if (x.parcoursConsentement) put("parcours_consentement", true)
                        //  v2.2 — ce que Health Connect contient pour la séance, les lectures refusées, le modèle de l'appareil
                        if (x.inventaire.isNotEmpty()) put("inventaire_hc", JSONArray().apply { x.inventaire.take(16).forEach { (k, v) -> put(JSONArray().put(k).put(v.take(200))) } })
                        if (x.lecturePartielle) put("lecture_partielle", true)
                        if (x.appareilModele.isNotEmpty()) put("appareil_modele", x.appareilModele)
                        if (x.parcours.isNotEmpty()) put("parcours", JSONArray().apply { x.parcours.forEach { p ->
                            put(JSONArray().put(Math.round(p[0] * 1e5) / 1e5).put(Math.round(p[1] * 1e5) / 1e5).put(if (p[2].isNaN()) JSONObject.NULL else Math.round(p[2] * 10) / 10.0).put(Math.round(p[3]))) } })
                    })
            } }).toString()
    }

    /** Accepte « Basic xxxx » (recopié de l'appli Santé) OU simplement « identifiant:motdepasse » (l'appli fabrique le Basic). */
    fun enTeteAutorisation(saisie: String): String {
        val t = saisie.trim()
        if (t.isEmpty() || t.startsWith("Basic ", ignoreCase = true) || t.startsWith("Bearer ", ignoreCase = true)) return t
        if (!t.contains(":")) return t
        return "Basic " + android.util.Base64.encodeToString(t.toByteArray(Charsets.UTF_8), android.util.Base64.NO_WRAP)
    }

    /** v1.1 — les demandes de l'appli Santé (sante_pont_commande.php, à côté de sync_samsung.php). null si injoignable. */
    fun commande(r: Reglages): JSONObject? = try {
        val c = URL(r.adresse.substringBefore('?').substringBeforeLast('/') + "/sante_pont_commande.php").openConnection() as HttpURLConnection
        c.connectTimeout = 15000; c.readTimeout = 20000
        val auth = enTeteAutorisation(r.autorisation)
        if (auth.isNotEmpty()) c.setRequestProperty("Authorization", auth)
        if (r.jeton.isNotEmpty()) c.setRequestProperty("X-Sante-Token", r.jeton)
        val o = if (c.responseCode == 200) JSONObject(c.inputStream.bufferedReader().use { it.readText() }) else null
        c.disconnect(); o
    } catch (e: Exception) { null }

    /** → (code HTTP, réponse) ; code 0 si le serveur n'a pas pu être joint. */
    fun poster(r: Reglages, corps: String): Pair<Int, String> {
        return try {
            val c = URL(r.adresse).openConnection() as HttpURLConnection
            c.requestMethod = "POST"; c.connectTimeout = 20000; c.readTimeout = 30000; c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            val auth = enTeteAutorisation(r.autorisation)
            if (auth.isNotEmpty()) c.setRequestProperty("Authorization", auth)
            if (r.jeton.isNotEmpty()) c.setRequestProperty("X-Sante-Token", r.jeton)
            c.outputStream.use { it.write(corps.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val texte = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            c.disconnect()
            code to texte
        } catch (e: Exception) { 0 to (e.message ?: e.javaClass.simpleName) }
    }
}

/** La version affichée et envoyée (gardée à la main, comme versionName dans build.gradle.kts). */
object BuildConfigVersion { const val NOM = "2.3.3" }
