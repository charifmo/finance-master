<?php
declare(strict_types=1);
/**
 * v37.233 — METTRE n8n À JOUR SANS RISQUE : `sudo bash install.sh n8n-maj` / `n8n-retour`.
 *
 *   « latest » est passé à la version 3 : un simple `docker compose pull` changerait de version majeure, et n8n
 *   convertit sa base au démarrage. Répété avec les vraies images (2.13.3 → 2.50.20) ; rejoué ici avec un faux
 *   `docker` qui garde un état : le fichier compose, le dossier de données et la version doivent toujours aller ensemble.
 *   Le piège trouvé à la répétition : un workflow dont l'identifiant n'existe plus reste « actif » mais n'est plus publié.
 */
$ko = 0; $n = 0;
function v(string $titre, bool $ok, string $detail = ''): void {
    global $ko, $n; $n++; if (!$ok) $ko++;
    printf("  %s %-78s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : $detail);
}
echo "\n  MISE À JOUR DE n8n — install.sh n8n-maj, n8n-retour\n  " . str_repeat('─', 86) . "\n";
$moi = function_exists('posix_geteuid') ? posix_geteuid() : 0;
if (!is_executable('/bin/bash') || $moi !== 0) { echo "  ⏭️  ignoré (bash absent, ou pas root)\n  ✅ TOUT PASSE — 0 contrôles\n"; exit(0); }
$sh = realpath(__DIR__ . '/../install.sh');
$bac = sys_get_temp_dir() . '/n8nmaj_' . getmypid();
@mkdir("$bac/bin", 0777, true);
//  Le faux docker : la version qui « tourne » est celle du fichier compose au dernier « up » ; démarrer une version convertit la base.
file_put_contents("$bac/bin/docker", <<<SH
#!/bin/bash
B="$bac"; echo "\$*" >> "\$B/journal"
img() { grep -E 'image:.*n8nio/n8n(:|"|\$)' "\$B/projet/docker-compose.yml" | sed -E 's/#.*//; s/.*n8nio\\/n8n:?//; s/["[:space:]]//g'; }
case "\$1" in
  ps) echo n8n ;;
  pull) [[ ! -f "\$B/sans_reseau" ]] ;;
  tag) [[ "\$3" == 'n8nio/n8n' ]] && echo "\${2#sha-}" > "\$B/sans_tag"; exit 0 ;;
  stop|start|logs) exit 0 ;;
  inspect) case "\$*" in
      *config_files*) cat "\$B/label_compose" ;; *compose.service*) echo n8n ;; *compose.project*) echo charif ;;
      *Mounts*) echo "\$B/donnees" ;; *Config.Image*) echo "n8nio/n8n" ;; *.Image*) echo "sha-\$(cat "\$B/version")" ;; esac ;;
  compose) [[ "\$2" == version ]] && exit 0
      t="\$(img)"; [[ -z "\$t" ]] && t="\$(cat "\$B/sans_tag")"; echo "\$t" > "\$B/version"; echo "converti \$t" >> "\$B/donnees/database.sqlite" ;;
  exec) case "\$*" in
      *'n8n --version'*) cat "\$B/version" ;;
      *'node -e'*) [[ ! -f "\$B/muet" || "\$(cat "\$B/version")" == 2.13.3 ]] ;;
      *'node -'*) cat >/dev/null; [[ -f "\$B/refus" ]] && cat "\$B/refus"; exit 0 ;;
      *' cat '*) if [[ -f "\$B/perdu" && "\$(cat "\$B/version")" != 2.13.3 ]]; then cat "\$B/perdu"; else cat "\$B/export.json"; fi ;;
    esac ;;
esac
SH);
file_put_contents("$bac/bin/sleep", "#!/bin/bash\nexit 0\n");
file_put_contents("$bac/bin/cp", "#!/bin/bash\n[[ -f \"$bac/disque\" ]] && exit 1\nexec /bin/cp \"\$@\"\n");
foreach (['docker', 'sleep', 'cp'] as $f) chmod("$bac/bin/$f", 0755);

$COMPOSE = "services:\n  autre:\n    image: n8nio/n8n-outil\n  n8n:\n    image: n8nio/n8n   # l'agent\n    container_name: n8n\n    environment:\n      - N8N_HOST=x\n";
$poser = function (string $version = '2.13.3', ?string $compose = null) use ($bac, $COMPOSE): void {
    exec('rm -rf ' . implode(' ', array_map(fn($x) => escapeshellarg("$bac/$x"), ['projet', 'donnees', 'sauv', 'journal', 'muet', 'refus', 'perdu', 'disque', 'sans_reseau'])) . " $bac/donnees.apres-maj-*");
    foreach (['projet', 'donnees'] as $d) mkdir("$bac/$d");
    file_put_contents("$bac/projet/docker-compose.yml", $compose ?? $COMPOSE);
    file_put_contents("$bac/label_compose", "$bac/projet/docker-compose.yml\n");
    file_put_contents("$bac/donnees/database.sqlite", "base d'origine\n"); file_put_contents("$bac/donnees/config", "cle-de-chiffrement\n");
    file_put_contents("$bac/version", "$version\n"); file_put_contents("$bac/sans_tag", "$version\n");
    file_put_contents("$bac/export.json", json_encode([['id' => 'a1', 'name' => 'Super-Agent CFO', 'active' => true, 'nodes' => []], ['id' => 'b2', 'name' => 'Médecin-Chef IA', 'active' => true, 'nodes' => []], ['id' => 'c3', 'name' => 'Brouillon', 'active' => false, 'nodes' => []]]));
};
$lancer = function (string $cmd, string $env = '') use ($bac, $sh): array {
    @unlink("$bac/journal"); $o = [];
    exec("env $env N8N_ESSAIS=2 N8N_SAUVEGARDES=" . escapeshellarg("$bac/sauv") . ' PATH=' . escapeshellarg("$bac/bin") . ':/usr/bin:/bin bash ' . escapeshellarg($sh) . " $cmd 2>&1", $o, $rc);
    return ['rc' => $rc, 'sortie' => implode("\n", $o), 'journal' => (string)@file_get_contents("$bac/journal")];
};
$etat = fn() => ['version' => trim((string)file_get_contents("$bac/version")), 'compose' => (string)file_get_contents("$bac/projet/docker-compose.yml"), 'base' => (string)file_get_contents("$bac/donnees/database.sqlite")];
$ordre = function (string $j, array $mots): bool { $p = -1; foreach ($mots as $m) { $q = strpos($j, $m, $p + 1); if ($q === false) return false; $p = $q; } return true; };
$touche = fn(string $j) => (bool)preg_match('/^(pull|stop|tag|compose -p)/m', $j);

// ── A. tout va bien
$poser(); $r = $lancer('n8n-maj'); $e = $etat(); $s = glob("$bac/sauv/*")[0] ?? '';
v('A. 2.13.3 → 2.50.20 : réussit, et cite les workflows actifs', $r['rc'] === 0 && $e['version'] === '2.50.20' && str_contains($r['sortie'], 'Médecin-Chef IA') && !str_contains($r['sortie'], 'Brouillon'), $r['sortie']);
v('  → télécharge AVANT d\'arrêter, sauvegarde avant de changer de version', $ordre($r['journal'], ['pull -q n8nio/n8n:2.50.20', 'stop n8n', 'compose -p charif']), $r['journal']);
v('  → le fichier compose : la version est écrite, rien d\'autre ne change', $e['compose'] === str_replace("image: n8nio/n8n   #", "image: n8nio/n8n:2.50.20   #", $COMPOSE), $e['compose']);
v('  → la sauvegarde : base et clé d\'avant, fichier compose d\'avant, dossier fermé (700)', $s !== '' && file_get_contents("$s/donnees/database.sqlite") === "base d'origine\n" && is_file("$s/donnees/config")
  && file_get_contents("$s/docker-compose.yml") === $COMPOSE && (fileperms("$bac/sauv") & 0777) === 0700, $s);
v('  → jamais « latest »', !str_contains($r['journal'], 'latest'), $r['journal']);
$r2 = $lancer('n8n-maj');
v('  → relancée : « déjà en 2.50.20 », rien n\'est touché', $r2['rc'] === 0 && str_contains($r2['sortie'], 'deja en 2.50.20') && !$touche($r2['journal']), $r2['sortie']);
$r3 = $lancer('n8n-retour'); $e3 = $etat(); $cote = glob("$bac/donnees.apres-maj-*") ?: [];
v('B. n8n-retour : version, fichier compose et base d\'avant, ensemble', $r3['rc'] === 0 && $e3['version'] === '2.13.3' && $e3['compose'] === $COMPOSE && !str_contains($e3['base'], 'converti 2.50.20'), $r3['sortie'] . $e3['base']);
v('  → les données d\'après la mise à jour sont mises de côté, pas effacées', count($cote) === 1 && str_contains((string)file_get_contents($cote[0] . '/database.sqlite'), 'converti 2.50.20'), json_encode($cote));

// ── C. ça se passe mal : l'ancien n8n revient tout seul
foreach ([['refus', 'Médecin-Chef IA : Node "Get a file" uses invalid credential', 'un workflow « actif » que n8n refuse de publier (identifiant cassé)', 'Get a file'],
          ['muet', '', 'n8n ne répond pas dans la nouvelle version', 'ne repond pas'],
          ['perdu', json_encode([['id' => 'a1', 'name' => 'Super-Agent CFO', 'active' => true, 'nodes' => []]]), 'un workflow actif a disparu', 'ne sont plus les memes']] as [$f, $c, $quoi, $dit]) {
    $poser(); file_put_contents("$bac/$f", $c); $r = $lancer('n8n-maj'); $e = $etat();
    v("C. $quoi : retour automatique", $r['rc'] !== 0 && str_contains($r['sortie'], $dit) && str_contains($r['sortie'], 'revenu en 2.13.3') && $e['version'] === '2.13.3' && $e['compose'] === $COMPOSE && !str_contains($e['base'], '2.50.20'), $r['sortie']);
}
$poser(); touch("$bac/disque"); $r = $lancer('n8n-maj'); $e = $etat();
v('  → la sauvegarde échoue : n8n redémarre tel quel, la version ne change pas', $r['rc'] !== 0 && $ordre($r['journal'], ['stop n8n', 'start n8n']) && !str_contains($r['journal'], 'compose -p') && $e['compose'] === $COMPOSE, $r['sortie'] . $r['journal']);

// ── D. les cas où il ne faut rien faire
$refuse = function (string $titre, string $dit, string $env = '') use ($lancer, $etat, $bac): void {
    $avant = $etat() ; $r = $lancer('n8n-maj', $env);
    v("D. $titre : refuse, n8n n'est ni arrêté ni changé", $r['rc'] !== 0 && str_contains($r['sortie'], $dit) && !preg_match('/^(stop|compose -p)/m', $r['journal']) && $etat() === $avant && !is_dir("$bac/sauv"), $r['sortie']);
};
$poser(); $refuse('version majeure suivante (3.x)', 'version majeure', 'N8N_CIBLE=3.7.6');
$poser('2.60.0'); $refuse('n8n déjà plus récent', 'plus recent');
$poser(); touch("$bac/sans_reseau"); $refuse('téléchargement impossible', 'Telechargement impossible');
$poser('2.13.3', $COMPOSE . "  n8n2:\n    image: n8nio/n8n:2.13.3\n"); $refuse('deux lignes « image: n8nio/n8n »', 'pas unique');
$poser('2.13.3', $COMPOSE . "    pull_policy: always\n"); $refuse('« pull_policy » dans le fichier', 'pull_policy');
$poser(); rename("$bac/donnees/database.sqlite", "$bac/donnees/autre"); file_put_contents("$bac/label_compose", "\n");
$r = $lancer('n8n-maj'); v('D. n8n sans docker compose : refuse', $r['rc'] !== 0 && str_contains($r['sortie'], 'rien n\'a ete change') && !$touche($r['journal']), $r['sortie']);
file_put_contents("$bac/label_compose", "$bac/projet/docker-compose.yml\n");
$r = $lancer('n8n-maj'); v('D. base ailleurs que dans le dossier (PostgreSQL…) : refuse', $r['rc'] !== 0 && str_contains($r['sortie'], 'autre base') && !$touche($r['journal']), $r['sortie']);
$poser(); $r = $lancer('n8n-retour'); v('D. n8n-retour sans sauvegarde : le dit, ne touche à rien', $r['rc'] !== 0 && str_contains($r['sortie'], 'Aucune sauvegarde') && !$touche($r['journal']), $r['sortie']);

// ── E. plus aucun conseil dangereux
$txt = file_get_contents($sh) . file_get_contents(__DIR__ . '/../SAFE_BROWSING.md');
v('E. plus de « docker pull n8nio/n8n:latest » conseillé', !preg_match('/docker (compose )?pull n8nio\/n8n:latest/', $txt) && !preg_match('/^N8N_IMAGE=.*latest/m', $txt));
exec('rm -rf ' . escapeshellarg($bac));
echo '  ' . str_repeat('─', 86) . "\n" . ($ko === 0 ? "  ✅ TOUT PASSE — $n contrôles\n" : "  ❌ $ko contrôle(s) en échec sur $n\n");
exit($ko === 0 ? 0 : 1);
