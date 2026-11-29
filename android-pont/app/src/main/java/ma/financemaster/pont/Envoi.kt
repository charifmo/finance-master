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
    val pret: Boolean get() = adresse.startsWith("https://") || adresse.startsWith("http://")
}

/** L'envoi au serveur : le format « fm_pont_1 » (sante/sante_pont.php). */
object Envoi {
    const val FORMAT = "fm_pont_1"

    fun corps(jours: List<Lecteur.Jour>, test: Boolean = false): String {
        val liste = JSONArray()
        jours.forEach { j ->
            val o = JSONObject().put("date", j.date.toString())
            fun mettre(cle: String, v: Number?) { if (v != null) o.put(cle, v) }
            mettre("pas", j.pas); mettre("distance_m", j.distanceM?.let { Math.round(it) }); mettre("kcal_actives", j.kcalActives?.let { Math.round(it) })
            mettre("kcal_totales", j.kcalTotales?.let { Math.round(it) }); mettre("fc_moy", j.fcMoy); mettre("fc_min", j.fcMin); mettre("fc_max", j.fcMax)
            mettre("fc_repos", j.fcRepos); mettre("exercice_min", j.exerciceMin); mettre("sommeil_min", j.sommeilMin)
            mettre("poids_kg", j.poidsKg?.let { Math.round(it * 10) / 10.0 }); mettre("vfc_ms", j.vfcMs?.let { Math.round(it) }); mettre("spo2", j.spo2?.let { Math.round(it * 10) / 10.0 })
            if (o.length() > 1) liste.put(o)
        }
        return JSONObject().put("format", FORMAT).put("version", BuildConfigVersion.NOM).put("appareil", Build.MODEL ?: "")
            .put("fuseau", ZoneId.systemDefault().id).put("test", test).put("jours", liste).toString()
    }

    /** Accepte « Basic xxxx » (recopié de l'appli Santé) OU simplement « identifiant:motdepasse » (l'appli fabrique le Basic). */
    fun enTeteAutorisation(saisie: String): String {
        val t = saisie.trim()
        if (t.isEmpty() || t.startsWith("Basic ", ignoreCase = true) || t.startsWith("Bearer ", ignoreCase = true)) return t
        if (!t.contains(":")) return t
        return "Basic " + android.util.Base64.encodeToString(t.toByteArray(Charsets.UTF_8), android.util.Base64.NO_WRAP)
    }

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
object BuildConfigVersion { const val NOM = "1.0.2" }
