# Pont Santé — le mini-pont Android (remplace HC Webhook)

Une appli Android minuscule, sans design : un écran d'état et un bouton « Synchroniser ». Son seul rôle : demander à
**Health Connect les totaux par jour déjà dédoublonnés par Android** (`aggregate()` — montre et téléphone ne sont pas
additionnés, la priorité des applis est celle de Health Connect) et les envoyer à l'appli Santé, pour les **30 derniers
jours**, à chaque synchro. Côté serveur, un jour reçu **remplace** le jour (`sante/sante_pont.php`) : plus de morceaux à
recoller. Tant que le pont a envoyé dans les 48 h, les envois de HC Webhook sont ignorés.

Lu (lecture seule) : pas, distance, calories actives et totales, fréquence cardiaque (moyenne, min, max), FC au repos,
durée des séances, sommeil (par jour de réveil, siestes écartées), poids (dernière pesée du jour), VFC, SpO2.

## Installer

1. Sur le téléphone, ouvrir la page des versions du dépôt GitHub → **« Pont Santé — dernière version »** → télécharger
   `pont-sante.apk`, puis l'ouvrir (Android demande d'autoriser l'installation depuis le navigateur).
2. Dans le Pont : **1. Serveur** — recopier depuis l'appli Santé (onglet Samsung, synchro automatique) l'**adresse** et la
   **valeur de l'en-tête** (« Basic … »), les mêmes que dans HC Webhook. « Enregistrer et tester la connexion » → « ✓ Connexion OK ».
3. **2. Health Connect** — « Autoriser la lecture » : tout cocher, **y compris « en arrière-plan »**.
4. **3. Synchro** — « Synchroniser maintenant ». L'écran affiche les pas du jour lus par Health Connect : **comparer avec
   Samsung Health**. Puis « Ne pas restreindre la batterie ».
5. Une fois les chiffres justes dans l'appli Santé : **désinstaller HC Webhook**.

## Compiler

Rien à installer : chaque modification de `android-pont/` est compilée par GitHub Actions
(`.github/workflows/pont-android.yml`) ; sur `main`, l'APK est publié dans la version « pont-sante ». La clé de signature
(`pont-sante.keystore`) est dans le dépôt exprès : elle n'a aucune valeur secrète, elle permet seulement d'installer chaque
nouvelle version par-dessus la précédente.

## Si ça ne va pas

- « ✗ Refusé (401) » : l'en-tête Authorization (mot de passe du site) est faux — le recopier depuis l'appli Santé.
- « ✗ Refusé (403) » : jeton ou mot de passe refusé par l'appli Santé.
- « non lus : … » : l'autorisation de ce type n'a pas été donnée dans Health Connect.
- Pas de synchro automatique : vérifier « en arrière-plan » dans Health Connect et la batterie « non restreinte ».
