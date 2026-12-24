#!/usr/bin/env bash
# ==============================================================================
#  Finance Master v13.0 - Installation du Super-Agent CFO Unifie (Contabo)
# ------------------------------------------------------------------------------
#  Ce script met en place tout ce qui est necessaire cote VPS :
#    0. Extensions PHP (curl, xml, mbstring, pgsql) - v37.42
#    1. Permissions correctes sur /var/www/finance
#    2. Preparation de la base PostgreSQL (chat_history + finance_vectors)
#    3. Relance / creation du container Docker n8n avec les variables requises
#    4. Affichage des etapes manuelles minimales (2 : Import + URL Webhook)
#
#  Ce script est idempotent : vous pouvez le relancer autant de fois que
#  necessaire. Aucune valeur n'est demandee interactivement. Le mot de passe
#  PostgreSQL vient de l'environnement ou de db_config.php (v37.42).
#
#  Usage :  sudo bash install.sh        (tout)
#           sudo bash install.sh php    (extensions PHP seulement)
#           sudo bash install.sh securite  (controle anti-hameconnage, lecture seule)
#           sudo bash install.sh n8n-maj    (v37.233 : met n8n a jour ; sauvegarde avant, retour automatique si echec)
#           sudo bash install.sh n8n-retour (remet le n8n d'avant la derniere mise a jour)
#           sudo bash install.sh cfo       (v37.69 : workflow CFO -> coquille, une fois)
#           sudo bash install.sh cfo-retour (remet le workflow CFO d'avant)
#           sudo bash install.sh sante      (reecrit et publie l'agent Telegram Sante : Medecin-Chef IA)
#           sudo bash install.sh sante-retour (remet l'agent Sante d'avant)
#           sudo bash install.sh sauvegarde (v37.96 : sauvegarde quotidienne envoyee sur Telegram + surveillance horaire)
# ==============================================================================
set -euo pipefail

# -----------------------------------------------------------------------------
# CONFIGURATION (deja existante sur ton infra - valeurs fournies par le brief)
# -----------------------------------------------------------------------------
FINANCE_DIR="/var/www/finance"
WEB_USER="www-data"
WEB_GROUP="www-data"

PG_HOST="127.0.0.1"
PG_PORT="5432"
PG_DB="charif_finance_db"
PG_USER="admin"
# v37.42 : le mot de passe n'est plus ecrit dans ce fichier suivi par git. Il est lu
# dans l'environnement (sudo PG_PASS='...' bash install.sh) ou, a defaut, dans
# db_config.php (non versionne) au moment de preparer la base.
PG_PASS="${PG_PASS:-}"

N8N_CONTAINER="n8n"
N8N_PORT="5678"
N8N_DATA_VOLUME="n8n_data"
# v37.233 : une version precise, jamais « latest » : depuis la version 3, « latest » change de
# version majeure sans prevenir. Pour avancer : changer ce numero, puis  sudo bash install.sh n8n-maj
N8N_CIBLE="${N8N_CIBLE:-2.50.20}"
N8N_IMAGE="n8nio/n8n:${N8N_CIBLE}"
N8N_SAUVEGARDES="${N8N_SAUVEGARDES:-/var/backups/n8n}"

# Webhook path expose par le workflow
WEBHOOK_PATH="finance-cfo-web"

# -----------------------------------------------------------------------------
# Helpers
# -----------------------------------------------------------------------------
log()  { printf "\033[1;34m[*]\033[0m %s\n" "$*"; }
ok()   { printf "\033[1;32m[OK]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[!]\033[0m %s\n" "$*"; }
die()  { printf "\033[1;31m[X]\033[0m %s\n" "$*" >&2; exit 1; }

require_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    die "Ce script doit etre lance en root (sudo bash install.sh)."
  fi
}

# -----------------------------------------------------------------------------
# 0. Extensions PHP de l'application (v37.42)
#    curl     : la revue de presse interroge les journaux EN PARALLELE
#               (sans curl elle marche quand meme, une source apres l'autre)
#    xml      : DOM + SimpleXML - lecture des pages des journaux et des
#               resultats Google / Bing Actualites
#    mbstring : textes arabes et accents
#    pgsql    : vos reglages (medias de la veille, garde-memoire) en base
#  Seul :  sudo bash install.sh php   (ne touche ni a la base, ni a n8n)
# -----------------------------------------------------------------------------
install_php_extensions() {
  if ! command -v php >/dev/null 2>&1; then
    warn "php introuvable sur l'hote : extensions non verifiees."
    return 0
  fi
  local v modules
  v="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')"
  modules="$(php -m 2>/dev/null | tr '[:upper:]' '[:lower:]')"
  a_module() { grep -qx "$1" <<<"${modules}"; }
  local manquants=()
  a_module curl || manquants+=("php${v}-curl")
  { a_module dom && a_module simplexml; } || manquants+=("php${v}-xml")
  a_module mbstring || manquants+=("php${v}-mbstring")
  a_module pdo_pgsql || manquants+=("php${v}-pgsql")
  if (( ${#manquants[@]} == 0 )); then
    ok "Extensions PHP ${v} presentes (curl, xml, mbstring, pgsql)."
    return 0
  fi
  log "Installation des extensions PHP ${v} : ${manquants[*]}..."
  if ! command -v apt-get >/dev/null 2>&1; then
    warn "apt-get absent : installe ${manquants[*]} avec le gestionnaire de paquets du systeme."
    return 0
  fi
  DEBIAN_FRONTEND=noninteractive apt-get update -qq || warn "apt-get update a echoue : on tente l'installation quand meme."
  if ! DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${manquants[@]}"; then
    warn "Installation impossible. A la main : sudo apt-get install -y ${manquants[*]} && sudo systemctl restart php${v}-fpm"
    return 0
  fi
  if command -v systemctl >/dev/null 2>&1 && systemctl cat "php${v}-fpm" >/dev/null 2>&1; then
    systemctl restart "php${v}-fpm" && ok "php${v}-fpm redemarre."
  fi
  modules="$(php -m 2>/dev/null | tr '[:upper:]' '[:lower:]')"
  if a_module curl; then ok "curl actif : la revue de presse interroge les journaux en parallele."
  else warn "curl toujours absent : la revue de presse reste en mode lent."; fi
}

# -----------------------------------------------------------------------------
# 1. Permissions /var/www/finance
# -----------------------------------------------------------------------------
fix_permissions() {
  log "Correction des permissions sur ${FINANCE_DIR}..."
  if [[ ! -d "${FINANCE_DIR}" ]]; then
    die "${FINANCE_DIR} introuvable. Deploie d'abord les fichiers (git pull) avant de relancer."
  fi
  chown -R "${WEB_USER}:${WEB_GROUP}" "${FINANCE_DIR}"
  chmod -R 775 "${FINANCE_DIR}"
  # v37.69 : ces droits ne doivent pas passer pour des modifications locales aux yeux de git
  #   (sinon le git pull suivant refuse : « Your local changes would be overwritten »)
  if [[ -d "${FINANCE_DIR}/.git" ]]; then git -C "${FINANCE_DIR}" config core.fileMode false 2>/dev/null || true; fi

  # finance_data.json doit etre writable par PHP
  if [[ -f "${FINANCE_DIR}/finance_data.json" ]]; then
    chmod 664 "${FINANCE_DIR}/finance_data.json"
  fi
  # dossier backups pour save_data.php
  mkdir -p "${FINANCE_DIR}/backups"
  chown "${WEB_USER}:${WEB_GROUP}" "${FINANCE_DIR}/backups"
  chmod 775 "${FINANCE_DIR}/backups"

  # dossier pending pour pending_commit.php (v13.5 stateful tools cache)
  mkdir -p "${FINANCE_DIR}/pending"
  chown "${WEB_USER}:${WEB_GROUP}" "${FINANCE_DIR}/pending"
  chmod 775 "${FINANCE_DIR}/pending"

  ok "Permissions OK (${WEB_USER}:${WEB_GROUP}, 775 + pending/)."
}

# -----------------------------------------------------------------------------
# 2. Base PostgreSQL : tables chat_history + finance_vectors
# -----------------------------------------------------------------------------
prepare_postgres() {
  log "Preparation PostgreSQL (${PG_DB})..."
  if ! command -v psql >/dev/null 2>&1; then
    warn "psql introuvable sur l'hote. On tente via docker si un container pg est expose."
  fi

  if [[ -z "${PG_PASS}" && -f "${FINANCE_DIR}/db_config.php" ]] && command -v php >/dev/null 2>&1; then
    PG_PASS="$(php -r '$c = @include $argv[1]; echo is_array($c) ? (string)($c["password"] ?? "") : "";' "${FINANCE_DIR}/db_config.php" 2>/dev/null || true)"
  fi
  if [[ -z "${PG_PASS}" ]]; then
    warn "Mot de passe PostgreSQL introuvable (ni PG_PASS, ni db_config.php) : etape PostgreSQL sautee."
    return 0
  fi
  export PGPASSWORD="${PG_PASS}"
  PSQL="psql -h ${PG_HOST} -p ${PG_PORT} -U ${PG_USER} -d ${PG_DB} -v ON_ERROR_STOP=1"

  # Extension vector (pgvector) - requise pour finance_vectors
  ${PSQL} -c "CREATE EXTENSION IF NOT EXISTS vector;" \
    || warn "Extension 'vector' non creee. Installe pgvector sur ton PG si l'outil RAG ne demarre pas."

  # Table memoire conversationnelle du LangChain Agent
  ${PSQL} <<'SQL'
CREATE TABLE IF NOT EXISTS chat_history (
  id         BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  message    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_history_session ON chat_history (session_id, created_at);
SQL

  # Table vector store pour le RAG (dimension 1536 compatible OpenAI/Deepseek embed)
  ${PSQL} <<'SQL'
CREATE TABLE IF NOT EXISTS finance_vectors (
  id        BIGSERIAL PRIMARY KEY,
  content   TEXT NOT NULL,
  metadata  JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(1536)
);
CREATE INDEX IF NOT EXISTS idx_finance_vectors_meta ON finance_vectors USING GIN (metadata);
SQL

  unset PGPASSWORD
  ok "Tables chat_history + finance_vectors pretes."
}

# -----------------------------------------------------------------------------
# 3. Docker n8n : relance avec webhook public + variables correctes
# -----------------------------------------------------------------------------
setup_n8n() {
  log "Configuration du container Docker ${N8N_CONTAINER}..."
  if ! command -v docker >/dev/null 2>&1; then
    die "Docker n'est pas installe. Installe Docker puis relance le script."
  fi

  # On respecte l'existant : si le container tourne deja, on NE le detruit pas.
  # On s'assure juste qu'il est up, qu'il a le bon WEBHOOK_URL, et on le restart.
  if docker ps -a --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}"; then
    log "Container ${N8N_CONTAINER} existant : verification et redemarrage..."
    # Propage le WEBHOOK_URL si absent
    PUBLIC_URL="$(docker exec "${N8N_CONTAINER}" printenv WEBHOOK_URL 2>/dev/null || true)"
    if [[ -z "${PUBLIC_URL}" ]]; then
      warn "WEBHOOK_URL absent du container. Le workflow repondra quand meme en mode 'Respond to Webhook'."
      warn "Si tu veux les webhooks publics, recree le container avec -e WEBHOOK_URL=https://n8n.tondomaine.com/"
    fi
    docker restart "${N8N_CONTAINER}" >/dev/null
    ok "${N8N_CONTAINER} redemarre."
  else
    log "Container ${N8N_CONTAINER} absent : creation..."
    docker volume create "${N8N_DATA_VOLUME}" >/dev/null 2>&1 || true
    docker run -d \
      --name "${N8N_CONTAINER}" \
      --restart unless-stopped \
      -p "${N8N_PORT}:5678" \
      -v "${N8N_DATA_VOLUME}:/home/node/.n8n" \
      -e N8N_HOST="0.0.0.0" \
      -e N8N_PORT="5678" \
      -e N8N_PROTOCOL="https" \
      -e GENERIC_TIMEZONE="Africa/Casablanca" \
      -e TZ="Africa/Casablanca" \
      -e N8N_METRICS="true" \
      "${N8N_IMAGE}" >/dev/null
    ok "${N8N_CONTAINER} demarre sur le port ${N8N_PORT}."
  fi

  # Verifie que le container peut joindre Postgres sur 127.0.0.1
  if docker exec "${N8N_CONTAINER}" sh -c "command -v nc >/dev/null 2>&1 && nc -z host.docker.internal ${PG_PORT}" 2>/dev/null; then
    ok "n8n -> Postgres (host.docker.internal:${PG_PORT}) OK."
  else
    warn "n8n ne voit pas Postgres via host.docker.internal. Si tes credentials n8n pointent sur 127.0.0.1, adapte-les a 'host.docker.internal' dans l'UI."
  fi
}

# -----------------------------------------------------------------------------
# 4. Resume final
# -----------------------------------------------------------------------------
print_summary() {
  cat <<EOF

============================================================
  Finance Master v13.0 - Installation terminee
============================================================

Il reste exactement 2 actions manuelles a faire dans n8n :

  1) Importer le workflow
     - Ouvre n8n : http://<ton-ip>:${N8N_PORT}/
     - Menu Workflows -> Import from File
     - Choisis : ${FINANCE_DIR}/super_agent_cfo.json
     - Active-le (toggle "Active" en haut a droite)

  2) Copier l'URL du Webhook dans l'app
     - Ouvre le node "Webhook CFO Web" dans le workflow
     - Copie l'URL PROD (ex: https://n8n.tondomaine.com/webhook/${WEBHOOK_PATH})
     - Dans Finance Master -> onglet "CFO Agent" (Desktop ou Mobile)
     - Colle l'URL dans le champ (elle sera memorisee en localStorage)

Tous les credentials sont deja references par ID dans le JSON :
  - Telegram    : fn59pzxSFtgQkLhN
  - PostgreSQL  : 7cQfM9fXdo0Pso5h
  - Deepseek    : 7QibYEfnaV5yDVxk

Test rapide (depuis ton poste) :
  curl -X POST https://n8n.tondomaine.com/webhook/${WEBHOOK_PATH} \\
       -H "Content-Type: application/json" \\
       -d '{"session_id":"test_1","question":"Diagnostic","source":"web","finance_data":{}}'

Securite :
  - L'outil Committer n'ecrit dans save_data.php QUE si l'utilisateur a
    explicitement dit "OUI" (triple-garde dans le JSON).
  - Toutes les simulations passent par Budget Engine en mode simulate=true
    avant d'etre proposees a la validation.

Bon pilotage.
============================================================
EOF
}

# -----------------------------------------------------------------------------
# Contrôle anti-hameçonnage (v37.44) — LECTURE SEULE, ne modifie rien.
#  Chrome signale n8n.beau.ink comme site d'hameçonnage. Avant de demander un
#  réexamen à Google, on s'assure que n8n ne sert pas une VRAIE page piégée :
#  workflows actifs exposant un webhook, un formulaire n8n ou une page HTML.
#  Seul :  sudo bash install.sh securite
# -----------------------------------------------------------------------------
WEBHOOKS_CONNUS="finance-cfo-web finance-memory-ingest sante-cmo"
verifier_securite() {
  if ! command -v docker >/dev/null 2>&1 || ! docker ps --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}"; then
    warn "Conteneur ${N8N_CONTAINER} introuvable : controle n8n impossible."
    return 0
  fi
  log "Version de n8n : $(docker exec "${N8N_CONTAINER}" n8n --version 2>/dev/null | tail -1 || echo inconnue) (version conseillee : ${N8N_CIBLE} ; pour mettre a jour : sudo bash install.sh n8n-maj)"
  local dans="/tmp/fm_workflows_$$.json" ici
  ici="$(mktemp)"
  if ! docker exec "${N8N_CONTAINER}" n8n export:workflow --all --output="${dans}" >/dev/null 2>&1 \
     || ! docker exec "${N8N_CONTAINER}" cat "${dans}" > "${ici}" 2>/dev/null; then
    docker exec "${N8N_CONTAINER}" rm -f "${dans}" >/dev/null 2>&1 || true
    rm -f "${ici}"
    warn "Export des workflows impossible (n8n export:workflow) : controle non fait."
    return 0
  fi
  docker exec "${N8N_CONTAINER}" rm -f "${dans}" >/dev/null 2>&1 || true
  WEBHOOKS_CONNUS="${WEBHOOKS_CONNUS}" php -- "${ici}" <<'PHP'
<?php
$wf = json_decode((string)file_get_contents($argv[1]), true);
if (!is_array($wf)) { echo "[!] Export illisible.\n"; exit(0); }
if (isset($wf['nodes'])) $wf = [$wf];
$connus = preg_split('/\s+/', trim((string)getenv('WEBHOOKS_CONNUS')));
$alertes = 0; $actifs = 0;
foreach ($wf as $w) {
    if (empty($w['active'])) continue;
    $actifs++;
    $exp = [];
    foreach ($w['nodes'] ?? [] as $n) {
        $t = (string)($n['type'] ?? ''); $p = $n['parameters'] ?? [];
        if ($t === 'n8n-nodes-base.webhook') {
            $chemin = trim((string)($p['path'] ?? ''), '/'); $meth = strtoupper((string)($p['httpMethod'] ?? 'GET'));
            $exp[] = ['quoi' => "webhook $meth /webhook/$chemin", 'suspect' => !in_array($chemin, $connus, true) || $meth === 'GET'];
        } elseif ($t === 'n8n-nodes-base.formTrigger' || $t === 'n8n-nodes-base.form') {
            $exp[] = ['quoi' => 'formulaire n8n PUBLIC (page HTML)', 'suspect' => true];
        } elseif ($t === '@n8n/n8n-nodes-langchain.chatTrigger' && !empty($p['public'])) {
            $exp[] = ['quoi' => 'chat n8n PUBLIC (page HTML)', 'suspect' => true];
        } elseif ($t === 'n8n-nodes-base.respondToWebhook') {
            $corps = json_encode($p);
            $html = stripos($corps, 'text/html') !== false || stripos($corps, '<html') !== false || stripos($corps, '<form') !== false;
            if ($html || ($p['respondWith'] ?? '') === 'text') $exp[] = ['quoi' => 'reponse ' . ($html ? 'HTML' : 'texte') . ' a un webhook', 'suspect' => $html];
        }
    }
    if (!$exp) continue;
    $suspect = (bool)array_filter($exp, fn($e) => $e['suspect']);
    if ($suspect) $alertes++;
    printf("%s %s\n", $suspect ? '[A VERIFIER]' : '[ok]        ', (string)($w['name'] ?? '(sans nom)'));
    foreach ($exp as $e) printf("               - %s%s\n", $e['quoi'], $e['suspect'] ? '  <==' : '');
}
echo "\n$actifs workflow(s) actif(s).\n";
echo $alertes
    ? "[!] $alertes workflow(s) a verifier : ouvrez-les dans n8n. Un workflow que vous n'avez pas cree => desactivez-le, changez vos mots de passe n8n, mettez n8n a jour (sudo bash install.sh n8n-maj).\n"
    : "[OK] Aucun webhook inconnu, aucun formulaire public, aucune page HTML servie : le signalement est tres probablement un faux positif. Demandez le reexamen (voir SAFE_BROWSING.md).\n";
PHP
  rm -f "${ici}"
}

# -----------------------------------------------------------------------------
# v37.69 — Le workflow « Super-Agent CFO » devient une coquille
#   sudo bash install.sh cfo         : met a jour le workflow DANS n8n (une fois)
#   sudo bash install.sh cfo-retour  : remet la version d'avant (derniere sauvegarde)
# Ne change que deux noeuds (Build Agent Input, AI Agent) : identifiants et autres
# noeuds intacts. Ensuite, le contexte et les consignes du CFO viennent du VPS
# (cfo_contexte.php + cfo_system_prompt.md) : un git pull suffit pour les faire evoluer.
# -----------------------------------------------------------------------------
CFO_SAUVEGARDES="/var/backups/finance"

n8n_cmd() { docker exec "${N8N_CONTAINER}" n8n "$@"; }

n8n_exporter_tout() {   # $1 = fichier de sortie sur l'hote
  local dans="/tmp/fm_export_$$.json"
  n8n_cmd export:workflow --all --output="${dans}" >/dev/null 2>&1 || return 1
  docker exec "${N8N_CONTAINER}" cat "${dans}" > "$1" 2>/dev/null || return 1
  docker exec "${N8N_CONTAINER}" rm -f "${dans}" >/dev/null 2>&1 || true
}

n8n_importer_et_publier() {   # $1 = fichier workflow (un seul) sur l'hote, $2 = id
  # n8n tourne sous un autre utilisateur que root dans son conteneur : le fichier doit
  # lui etre lisible (mktemp le cree en 600, et docker cp garde ces droits).
  chmod 644 "$1"
  docker exec -u root "${N8N_CONTAINER}" rm -f /tmp/fm_cfo.json >/dev/null 2>&1 || true
  docker cp "$1" "${N8N_CONTAINER}:/tmp/fm_cfo.json" >/dev/null || return 1
  docker exec -u root "${N8N_CONTAINER}" chmod 644 /tmp/fm_cfo.json >/dev/null 2>&1 || true
  n8n_cmd import:workflow --input=/tmp/fm_cfo.json || return 1
  docker exec -u root "${N8N_CONTAINER}" rm -f /tmp/fm_cfo.json >/dev/null 2>&1 || true
  if [[ -n "$2" ]]; then
    # (aide lue d'abord dans une variable : avec pipefail, « | grep -q » coupe n8n et fausse le test)
    local aide; aide="$(n8n_cmd --help 2>&1 || true)"
    if grep -q 'publish:workflow' <<<"${aide}"; then
      n8n_cmd publish:workflow --id="$2" || warn "publish:workflow a echoue : publiez le workflow dans l'interface n8n."
    else
      n8n_cmd update:workflow --id="$2" --active=true || warn "activation a echoue : activez le workflow dans l'interface n8n."
    fi
  fi
  log "Redemarrage de n8n (prise en compte du workflow)..."
  docker restart "${N8N_CONTAINER}" >/dev/null
  local i
  for i in $(seq 1 60); do
    curl -fsS "http://127.0.0.1:${N8N_PORT}/healthz" >/dev/null 2>&1 && return 0
    sleep 2
  done
  warn "n8n ne repond pas encore sur /healthz : verifiez dans quelques instants."
}

installer_cfo() {
  if ! command -v docker >/dev/null 2>&1 || ! docker ps --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}"; then
    die "Conteneur ${N8N_CONTAINER} introuvable."
  fi
  command -v php >/dev/null 2>&1 || die "php introuvable sur l'hote."
  local ici patch resume id
  local dir; dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -f "${dir}/n8n/maj_workflow_cfo.php" ]] || die "n8n/maj_workflow_cfo.php absent : faites d'abord git pull."
  ici="$(mktemp)"; patch="$(mktemp)"
  n8n_exporter_tout "${ici}" || die "Export des workflows impossible (n8n export:workflow)."
  mkdir -p "${CFO_SAUVEGARDES}"
  cp "${ici}" "${CFO_SAUVEGARDES}/n8n_workflows_$(date +%Y%m%d_%H%M%S).json"
  ok "Sauvegarde des workflows : ${CFO_SAUVEGARDES}/"
  # La liste des identifiants (noms et types seulement : le contenu reste chiffre) — pour
  # rebrancher les noeuds Telegram sur le bot du CFO s'ils pointent sur un autre bot.
  local creds; creds="$(mktemp)"
  local dansc="/tmp/fm_creds_$$.json"
  if n8n_cmd export:credentials --all --output="${dansc}" >/dev/null 2>&1; then
    docker exec "${N8N_CONTAINER}" cat "${dansc}" > "${creds}" 2>/dev/null || true
    docker exec -u root "${N8N_CONTAINER}" rm -f "${dansc}" >/dev/null 2>&1 || true
  fi
  resume="$(php "${dir}/n8n/maj_workflow_cfo.php" "${ici}" "${patch}" "${creds}")" || { rm -f "${creds}"; die "Mise a jour du workflow impossible (voir message ci-dessus)."; }
  rm -f "${creds}"
  log "Workflow : ${resume}"
  if grep -q '"deja_a_jour":true' <<<"${resume}"; then
    ok "Le workflow du CFO est deja a jour. Rien a faire."
  else
    id="$(php -r '$r=json_decode($argv[1],true); echo $r["id"] ?? "";' "${resume}")"
    n8n_importer_et_publier "${patch}" "${id}" || die "Import dans n8n impossible."
    local verif; verif="$(mktemp)"
    if n8n_exporter_tout "${verif}" && grep -q 'BUILD AGENT INPUT v3' "${verif}"; then
      ok "Workflow du CFO mis a jour dans n8n (contexte et consignes servis par le VPS)."
    else
      warn "Mise a jour non retrouvee dans l'export : ouvrez le workflow dans n8n pour verifier."
    fi
    rm -f "${verif}"
  fi
  if curl -fsS -o /dev/null "http://127.0.0.1/finance/cfo_contexte.php" 2>/dev/null || [[ -f "${FINANCE_DIR}/cfo_contexte.php" ]]; then
    ok "cfo_contexte.php present sur le VPS."
  else
    warn "cfo_contexte.php absent de ${FINANCE_DIR} : le CFO utilisera sa copie de secours."
  fi
  rm -f "${ici}" "${patch}"
}

retour_cfo() {
  local der; der="$(ls -1t "${CFO_SAUVEGARDES}"/n8n_workflows_*.json 2>/dev/null | head -1 || true)"
  [[ -n "${der}" ]] || die "Aucune sauvegarde dans ${CFO_SAUVEGARDES}."
  local un id; un="$(mktemp)"
  id="$(php -r '
    $l = json_decode(file_get_contents($argv[1]), true); if (isset($l["nodes"])) $l = [$l];
    foreach ($l as $w) { $n = array_column($w["nodes"] ?? [], "name");
      if (in_array("Build Agent Input", $n, true) && in_array("AI Agent", $n, true) && !empty($w["active"])) {
        file_put_contents($argv[2], json_encode($w, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); echo $w["id"] ?? ""; exit(0); } }
    exit(1);' "${der}" "${un}")" || die "Workflow du CFO introuvable dans ${der}."
  n8n_importer_et_publier "${un}" "${id}" || die "Import impossible."
  ok "Workflow du CFO remis comme dans ${der}."
  rm -f "${un}"
}

# -----------------------------------------------------------------------------
# Sante v1.6 — L'agent Telegram « [SANTE] - Medecin-Chef IA »
#   sudo bash install.sh sante        : reecrit le workflow Sante depuis n8n/agent_sante.json et le publie
#   sudo bash install.sh sante-retour : remet la version d'avant (derniere sauvegarde)
# Reprend l'id du workflow Sante existant (l'agent maitre continue de l'appeler), le bot « Telegram sante »,
# les identifiants Postgres / Gemini / OpenAI / Deepseek deja en place. Consignes : sante/cmo_system_prompt.md.
# -----------------------------------------------------------------------------
installer_sante() {
  if ! command -v docker >/dev/null 2>&1 || ! docker ps --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}"; then
    die "Conteneur ${N8N_CONTAINER} introuvable."
  fi
  command -v php >/dev/null 2>&1 || die "php introuvable sur l'hote."
  local dir; dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -f "${dir}/n8n/maj_workflow_sante.php" && -f "${dir}/n8n/agent_sante.json" ]] || die "n8n/maj_workflow_sante.php absent : faites d'abord git pull."
  local ici patch resume id creds base
  ici="$(mktemp)"; patch="$(mktemp)"; creds="$(mktemp)"
  n8n_exporter_tout "${ici}" || die "Export des workflows impossible (n8n export:workflow)."
  mkdir -p "${CFO_SAUVEGARDES}"
  cp "${ici}" "${CFO_SAUVEGARDES}/n8n_workflows_$(date +%Y%m%d_%H%M%S).json"
  ok "Sauvegarde des workflows : ${CFO_SAUVEGARDES}/"
  local dansc="/tmp/fm_creds_$$.json"
  if n8n_cmd export:credentials --all --output="${dansc}" >/dev/null 2>&1; then
    docker exec "${N8N_CONTAINER}" cat "${dansc}" > "${creds}" 2>/dev/null || true
    docker exec -u root "${N8N_CONTAINER}" rm -f "${dansc}" >/dev/null 2>&1 || true
  fi
  base="$(docker exec "${N8N_CONTAINER}" printenv WEBHOOK_URL 2>/dev/null | sed -E 's#^(https?://[^/]+).*#\1#' || true)"
  if [[ -n "${base}" ]]; then
    resume="$(php "${dir}/n8n/maj_workflow_sante.php" "${ici}" "${patch}" "${creds}" "${base}")" || { rm -f "${creds}"; die "Reecriture du workflow Sante impossible (voir message ci-dessus)."; }
  else
    resume="$(php "${dir}/n8n/maj_workflow_sante.php" "${ici}" "${patch}" "${creds}")" || { rm -f "${creds}"; die "Reecriture du workflow Sante impossible (voir message ci-dessus)."; }
  fi
  rm -f "${creds}"
  log "Workflow : ${resume}"
  if grep -q '"deja_a_jour":true' <<<"${resume}"; then
    ok "L'agent Sante est deja a jour. Rien a faire."
  else
    id="$(php -r '$r=json_decode($argv[1],true); echo $r["id"] ?? "";' "${resume}")"
    n8n_importer_et_publier "${patch}" "${id}" || die "Import dans n8n impossible."
    local verif; verif="$(mktemp)"
    if n8n_exporter_tout "${verif}" && grep -q 'MÉDECIN-CHEF IA v1' "${verif}"; then
      ok "Agent Sante (Medecin-Chef IA) publie dans n8n, sur le bot « Telegram sante »."
    else
      warn "Mise a jour non retrouvee dans l'export : ouvrez le workflow dans n8n pour verifier."
    fi
    rm -f "${verif}"
  fi
  # Les outils de l'agent lisent et ecrivent via /finance/sante/sante_api.php, derriere le mot de passe du site
  local envs; envs="$(docker exec "${N8N_CONTAINER}" sh -c 'echo "${FINANCE_USER:+OK} ${FINANCE_PASS:+OK} ${N8N_BLOCK_ENV_ACCESS_IN_NODE:-}"' 2>/dev/null || true)"
  if [[ "${envs}" == "OK OK false" ]]; then
    ok "n8n connait FINANCE_USER / FINANCE_PASS : l'agent peut lire le dossier Sante."
  else
    warn "n8n ne voit pas FINANCE_USER / FINANCE_PASS (ou N8N_BLOCK_ENV_ACCESS_IN_NODE n'est pas false) : l'agent recevra 401. Voir N8N_AUTH_CADDY.md."
  fi
  grep -q '"avertissements":\[\]' <<<"${resume}" || warn "Avertissements : voir le resume ci-dessus."
  rm -f "${ici}" "${patch}"
}

retour_sante() {
  local der; der="$(ls -1t "${CFO_SAUVEGARDES}"/n8n_workflows_*.json 2>/dev/null | head -1 || true)"
  [[ -n "${der}" ]] || die "Aucune sauvegarde dans ${CFO_SAUVEGARDES}."
  local un id; un="$(mktemp)"
  id="$(php -r '
    $l = json_decode(file_get_contents($argv[1]), true); if (isset($l["nodes"])) $l = [$l];
    $s = fn($x) => strtolower(strtr((string)$x, ["É" => "e", "é" => "e"]));
    foreach ($l as $w) { $agent = false; foreach ($w["nodes"] ?? [] as $n) if (($n["type"] ?? "") === "@n8n/n8n-nodes-langchain.agent") $agent = true;
      if ($agent && str_contains($s($w["name"] ?? ""), "sante")) { file_put_contents($argv[2], json_encode($w, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); echo $w["id"] ?? ""; exit(0); } }
    exit(1);' "${der}" "${un}")" || die "Workflow Sante introuvable dans ${der}."
  n8n_importer_et_publier "${un}" "${id}" || die "Import impossible."
  ok "Agent Sante remis comme dans ${der}."
  rm -f "${un}"
}

# -----------------------------------------------------------------------------
# v37.96 — Sauvegarde hors du VPS (Telegram) + surveillance horaire
#   Le jeton du bot du CFO est lu dans n8n (export dechiffre, efface aussitot, jamais affiche) et range
#   dans /etc/finance-master/sauvegarde.conf (root seul). Le chat : TELEGRAM_CHAT_IDS de n8n, sinon la
#   derniere conversation Telegram vue par le CFO.
# -----------------------------------------------------------------------------
installer_sauvegarde() {
  command -v php >/dev/null 2>&1 || die "php introuvable sur l'hote."
  php -m | grep -qi '^curl$' || install_php_extensions
  local dir; dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -f "${dir}/sauvegarde.php" ]] || die "sauvegarde.php absent : faites d'abord git pull."
  local conf_dir="/etc/finance-master" conf="/etc/finance-master/sauvegarde.conf"
  mkdir -p "${conf_dir}"; chmod 700 "${conf_dir}"
  local jeton="" chat=""
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}"; then
    local dansc="/tmp/fm_creds_dec_$$.json" tmpc; tmpc="$(mktemp)"; chmod 600 "${tmpc}"
    if n8n_cmd export:credentials --all --decrypted --output="${dansc}" >/dev/null 2>&1; then
      docker exec "${N8N_CONTAINER}" cat "${dansc}" > "${tmpc}" 2>/dev/null || true
    fi
    docker exec -u root "${N8N_CONTAINER}" rm -f "${dansc}" >/dev/null 2>&1 || true
    jeton="$(php "${dir}/sauvegarde.php" jeton < "${tmpc}" 2>/dev/null || true)"
    shred -u "${tmpc}" 2>/dev/null || rm -f "${tmpc}"
    chat="$(php "${dir}/sauvegarde.php" chat "$(docker exec "${N8N_CONTAINER}" printenv TELEGRAM_CHAT_IDS 2>/dev/null || true)" "${FINANCE_DIR}/pending/etapes" 2>/dev/null || true)"
  fi
  [[ -n "${jeton}" ]] || die "Jeton du bot Telegram du CFO introuvable dans n8n (identifiant Telegram dont le nom contient « CFO »)."
  [[ -n "${chat}" ]] || die "Conversation Telegram inconnue : envoyez un message au bot du CFO, puis relancez « sudo bash install.sh sauvegarde »."
  umask 077
  php -r 'echo json_encode(["bot_token"=>$argv[1],"chat_id"=>$argv[2],"dossier"=>"/var/backups/finance-master"], JSON_UNESCAPED_SLASHES);' "${jeton}" "${chat}" > "${conf}"
  chmod 600 "${conf}"; umask 022
  ok "Reglages ecrits dans ${conf} (root seul)."
  mkdir -p /var/backups/finance-master; chmod 700 /var/backups/finance-master
  mkdir -p "${FINANCE_DIR}/pending"; chown "${WEB_USER}:${WEB_GROUP}" "${FINANCE_DIR}/pending" 2>/dev/null || true
  cat > /etc/cron.d/finance-master <<CRON
# Finance Master (v37.96) — sauvegarde quotidienne envoyee sur Telegram, surveillance horaire
17 3 * * * root php ${FINANCE_DIR}/sauvegarde.php quotidienne >> /var/log/finance-sauvegarde.log 2>&1
7 * * * * root php ${FINANCE_DIR}/sauvegarde.php surveillance >> /var/log/finance-sauvegarde.log 2>&1
CRON
  chmod 644 /etc/cron.d/finance-master
  ok "Taches planifiees : sauvegarde a 03:17, surveillance chaque heure (/etc/cron.d/finance-master)."
  log "Premiere sauvegarde, tout de suite..."
  if php "${FINANCE_DIR}/sauvegarde.php" quotidienne; then ok "Sauvegarde envoyee : regardez votre conversation Telegram avec le bot du CFO."; else warn "La premiere sauvegarde a echoue (voir ci-dessus)."; fi
}

# -----------------------------------------------------------------------------
# v37.233 — Mettre n8n a jour sans risque (n8n gere par docker compose)
#   sudo bash install.sh n8n-maj     : telecharge, sauvegarde, met a jour, verifie
#   sudo bash install.sh n8n-retour  : remet le n8n d'avant (derniere sauvegarde)
# Ordre voulu : telecharger d'abord (n8n tourne encore), puis arreter, copier TOUT le dossier
# de donnees (workflows, identifiants, cle de chiffrement), et seulement ensuite changer de
# version. n8n convertit sa base au demarrage : revenir en arriere demande donc cette copie.
# Si n8n ne repond pas, ou s'il manque un workflow actif, l'ancien est remis tout seul.
# -----------------------------------------------------------------------------
n8n_lire() { docker inspect "${N8N_CONTAINER}" --format "$1" 2>/dev/null; }

n8n_compose() {   # docker compose (ou l'ancien docker-compose), dans le dossier et le projet d'origine
  local compose="$1" projet="$2"; shift 2
  if docker compose version >/dev/null 2>&1; then (cd "$(dirname "${compose}")" && docker compose -p "${projet}" -f "${compose}" "$@")
  else (cd "$(dirname "${compose}")" && docker-compose -p "${projet}" -f "${compose}" "$@"); fi
}

n8n_repond() {   # attend que n8n reponde et que sa base soit prete (5 minutes au plus)
  local i
  for i in $(seq 1 "${N8N_ESSAIS:-150}"); do
    docker exec "${N8N_CONTAINER}" node -e 'fetch("http://127.0.0.1:"+(process.env.N8N_PORT||5678)+"/healthz/readiness").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

n8n_actifs() {   # les workflows actifs, un par ligne : « id nom »
  local f; f="$(mktemp)"
  if ! n8n_exporter_tout "${f}"; then rm -f "${f}"; return 1; fi
  php -r '$w = json_decode((string)file_get_contents($argv[1]), true); if (!is_array($w)) exit(1); if (isset($w["nodes"])) $w = [$w];
    foreach ($w as $x) if (!empty($x["active"])) echo ($x["id"] ?? "?"), " ", $x["name"] ?? "", "\n";' "${f}" | sort
  local rc="${PIPESTATUS[0]}"; rm -f "${f}"; return "${rc}"
}

# Un workflow peut rester « actif » et ne plus repondre : depuis la 2.50, n8n refuse de publier au
# demarrage un workflow dont un identifiant (credential) n'existe plus. n8n note le resultat dans sa
# base : on l'y lit (lecture seule). Affiche les refus, un par ligne ; vide = tout est publie.
n8n_refus() {
  docker exec -i "${N8N_CONTAINER}" node - 2>/dev/null <<'JS'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
const lire = () => {
  if (!db.prepare("select 1 from sqlite_master where name = 'workflow_publication_outbox'").get()) return [];   // version sans cette table
  return db.prepare("select id, name from workflow_entity where active = 1").all().map(w => ({ w, p: db.prepare('select status, errorMessage from workflow_publication_outbox where workflowId = ? order by id desc limit 1').get(w.id) }));
};
const fin = Date.now() + 60000;
(function tour() {
  const l = lire(), attente = l.filter(x => !x.p || ['pending', 'in_progress'].includes(x.p.status));
  if (attente.length && Date.now() < fin) return setTimeout(tour, 1000);
  l.filter(x => !x.p || x.p.status !== 'completed').forEach(x => console.log(x.w.name + ' : ' + ((x.p && x.p.errorMessage) || 'pas publie')));
})();
JS
}

n8n_remettre() {   # $1 = dossier de sauvegarde : remet le fichier compose, les donnees et la version d'avant
  local s="$1" compose donnees service projet
  compose="$(cat "${s}/compose.chemin")"; donnees="$(cat "${s}/donnees.chemin")"; service="$(cat "${s}/service")"; projet="$(cat "${s}/projet")"
  docker stop "${N8N_CONTAINER}" >/dev/null 2>&1 || true
  # rien n'est efface : les donnees d'apres la mise a jour sont mises de cote
  mv "${donnees}" "${donnees}.apres-maj-$(date +%Y%m%d-%H%M%S)" || return 1
  cp -a "${s}/donnees" "${donnees}" && cp -a "${s}/docker-compose.yml" "${compose}" || return 1
  docker tag "$(cat "${s}/image.id")" "$(cat "${s}/image.nom")" 2>/dev/null || true
  n8n_compose "${compose}" "${projet}" up -d --no-deps "${service}" >/dev/null 2>&1 || return 1
  n8n_repond
}

maj_n8n() {
  command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx "${N8N_CONTAINER}" || die "Conteneur ${N8N_CONTAINER} introuvable ou arrete."
  command -v php >/dev/null 2>&1 || die "php introuvable sur l'hote."
  docker compose version >/dev/null 2>&1 || command -v docker-compose >/dev/null 2>&1 || die "docker compose introuvable : rien n'a ete change."
  local compose service projet donnees image avant actifs s besoin libre apres refus
  projet="$(n8n_lire '{{index .Config.Labels "com.docker.compose.project"}}')"
  compose="$(n8n_lire '{{index .Config.Labels "com.docker.compose.project.config_files"}}')"
  service="$(n8n_lire '{{index .Config.Labels "com.docker.compose.service"}}')"
  donnees="$(n8n_lire '{{range .Mounts}}{{if eq .Destination "/home/node/.n8n"}}{{.Source}}{{end}}{{end}}')"
  image="$(n8n_lire '{{.Config.Image}}')"
  [[ -n "${service}" && -n "${projet}" && -f "${compose}" ]] || die "n8n n'est pas gere par un seul fichier docker compose : rien n'a ete change."
  [[ -n "${donnees}" && -d "${donnees}" ]] || die "Dossier de donnees de n8n introuvable : rien n'a ete change."
  [[ -f "${donnees}/database.sqlite" ]] || die "La base de n8n n'est pas dans ${donnees} (autre base ?) : cette commande ne saurait pas la sauvegarder. Rien n'a ete change."
  ! grep -q 'pull_policy' "${compose}" || die "${compose} contient « pull_policy » : le retour en arriere ne serait pas sur. Rien n'a ete change."
  local ligne='^([[:space:]]*image:[[:space:]]*["'"'"']?([a-z0-9.]+/)?n8nio/n8n)(:[A-Za-z0-9._-]+)?(["'"'"']?[[:space:]]*(#.*)?)$'
  [[ "$(grep -cE "${ligne}" "${compose}")" == 1 ]] || die "La ligne « image: n8nio/n8n » n'est pas unique dans ${compose} : rien n'a ete change."
  avant="$(docker exec "${N8N_CONTAINER}" n8n --version 2>/dev/null | tail -1)"
  if [[ "${avant}" == "${N8N_CIBLE}" ]]; then ok "n8n est deja en ${N8N_CIBLE} : rien a faire."; return 0; fi
  [[ "$(printf '%s\n%s\n' "${avant}" "${N8N_CIBLE}" | sort -V | tail -1)" == "${N8N_CIBLE}" ]] || die "n8n est en ${avant}, plus recent que ${N8N_CIBLE} : rien n'a ete change."
  [[ "${avant%%.*}" == "${N8N_CIBLE%%.*}" ]] || die "Passer de ${avant} a ${N8N_CIBLE} change de version majeure : a preparer a part. Rien n'a ete change."
  actifs="$(n8n_actifs)" || die "Lecture des workflows impossible : rien n'a ete change."
  log "n8n ${avant} -> ${N8N_CIBLE} · $(grep -c . <<<"${actifs}" || true) workflow(s) actif(s)"

  log "1/4 Telechargement (n8n continue de tourner)..."
  docker pull -q "${N8N_IMAGE}" >/dev/null || die "Telechargement impossible : rien n'a ete change."
  mkdir -p "${N8N_SAUVEGARDES}" && chmod 700 "${N8N_SAUVEGARDES}"
  besoin="$(du -sk "${donnees}" | cut -f1)"; libre="$(df -Pk "${N8N_SAUVEGARDES}" | awk 'NR==2 {print $4}')"
  (( libre > besoin * 2 + 512000 )) || die "Pas assez de place pour la sauvegarde ($((besoin / 1024)) Mo a copier, $((libre / 1024)) Mo libres) : rien n'a ete change."

  s="${N8N_SAUVEGARDES}/$(date +%Y%m%d-%H%M%S)-${avant}"
  log "2/4 Arret de n8n et sauvegarde ($((besoin / 1024)) Mo) dans ${s}"
  mkdir -p "${s}"
  printf '%s' "${compose}" > "${s}/compose.chemin"; printf '%s' "${donnees}" > "${s}/donnees.chemin"; printf '%s' "${service}" > "${s}/service"; printf '%s' "${projet}" > "${s}/projet"
  printf '%s' "${image}" > "${s}/image.nom"; n8n_lire '{{.Image}}' | tr -d '\n' > "${s}/image.id"; printf '%s' "${avant}" > "${s}/version"
  docker tag "$(cat "${s}/image.id")" "n8nio/n8n:avant-maj" >/dev/null 2>&1 || true   # l'ancienne version ne sera pas nettoyee par docker
  docker stop "${N8N_CONTAINER}" >/dev/null
  if ! { cp -a "${compose}" "${s}/docker-compose.yml" && cp -a "${donnees}" "${s}/donnees"; }; then
    docker start "${N8N_CONTAINER}" >/dev/null; die "Sauvegarde impossible : n8n est redemarre tel quel, rien n'a ete change."
  fi
  touch "${s}/complete"

  log "3/4 Passage en ${N8N_CIBLE}..."
  sed -i -E "s~${ligne}~\\1:${N8N_CIBLE}\\4~" "${compose}"
  if n8n_compose "${compose}" "${projet}" up -d --no-deps "${service}" >"${s}/journal.txt" 2>&1 && n8n_repond; then
    log "4/4 Verification des workflows..."
    apres="$(n8n_actifs || echo illisible)"
    refus="$(n8n_refus || echo 'etat des workflows illisible')"
    if [[ "${apres}" == "${actifs}" && -z "${refus}" ]]; then
      ok "n8n est en $(docker exec "${N8N_CONTAINER}" n8n --version 2>/dev/null | tail -1). Workflows actifs, comme avant :"
      sed 's/^[^ ]* /     - /' <<<"${apres}"
      log "Sauvegarde gardee : ${s}   (pour revenir en arriere : sudo bash install.sh n8n-retour)"
      return 0
    fi
    if [[ -n "${refus}" ]]; then
      warn "n8n ${N8N_CIBLE} refuse de demarrer ce(s) workflow(s) :"; sed 's/^/     - /' <<<"${refus}" | tee -a "${s}/journal.txt"
      grep -q 'credential' <<<"${refus}" && warn "A faire dans n8n : ouvrez ce workflow, choisissez a nouveau l'identifiant du noeud cite, publiez, puis relancez n8n-maj."
    else warn "Les workflows actifs ne sont plus les memes."; fi
  else
    warn "n8n ne repond pas en ${N8N_CIBLE}."
  fi
  docker logs --tail 60 "${N8N_CONTAINER}" >> "${s}/journal.txt" 2>&1 || true
  warn "Retour automatique a la version ${avant}..."
  if n8n_remettre "${s}"; then warn "n8n est revenu en ${avant}, comme avant. Le detail est dans ${s}/journal.txt"
  else warn "Le retour automatique a echoue. La sauvegarde complete est dans ${s}"; fi
  return 1
}

retour_n8n() {
  local s; s="$(ls -1d "${N8N_SAUVEGARDES}"/*/complete 2>/dev/null | sort | tail -1 || true)"; s="${s%/complete}"
  [[ -n "${s}" ]] || die "Aucune sauvegarde de n8n dans ${N8N_SAUVEGARDES}."
  if [[ "$(docker exec "${N8N_CONTAINER}" n8n --version 2>/dev/null | tail -1)" == "$(cat "${s}/version")" ]]; then ok "n8n est deja en $(cat "${s}/version") : rien a faire."; return 0; fi
  log "Retour a n8n $(cat "${s}/version"), sauvegarde ${s}"
  warn "Ce qui a ete modifie dans n8n depuis cette sauvegarde est mis de cote, pas efface."
  n8n_remettre "${s}" || { warn "n8n ne repond pas. La sauvegarde est dans ${s}"; return 1; }
  ok "n8n est revenu en $(docker exec "${N8N_CONTAINER}" n8n --version 2>/dev/null | tail -1)."
}

# -----------------------------------------------------------------------------
# Main
# -----------------------------------------------------------------------------
main() {
  require_root
  if [[ "${1:-}" == "php" ]]; then
    install_php_extensions
    return 0
  fi
  if [[ "${1:-}" == "securite" ]]; then
    verifier_securite
    return 0
  fi
  if [[ "${1:-}" == "n8n-maj" ]]; then
    maj_n8n
    return
  fi
  if [[ "${1:-}" == "n8n-retour" ]]; then
    retour_n8n
    return
  fi
  if [[ "${1:-}" == "cfo" ]]; then
    installer_cfo
    return 0
  fi
  if [[ "${1:-}" == "sauvegarde" ]]; then
    installer_sauvegarde
    return 0
  fi
  if [[ "${1:-}" == "cfo-retour" ]]; then
    retour_cfo
    return 0
  fi
  if [[ "${1:-}" == "sante" ]]; then
    installer_sante
    return 0
  fi
  if [[ "${1:-}" == "sante-retour" ]]; then
    retour_sante
    return 0
  fi
  install_php_extensions
  fix_permissions
  prepare_postgres
  setup_n8n
  print_summary
}

main "$@"
