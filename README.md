# USAT – Gestion des étudiants (démo)

## Lancer dans Visual Studio Code
1. Ouvrez le dossier `usat-app` dans VS Code.
2. Installez l'extension **Live Server**, puis clic droit sur `index.html` → **Open with Live Server**.
   (Double-cliquer sur `index.html` fonctionne aussi.) Internet est nécessaire (Tailwind, polices, logo).

## Connexion de démo
- Identifiant : `a.diallo@usat.edu` (ou `a.diallo`) · Mot de passe : `usat2026`
- Le code à 6 chiffres s'affiche sur la page de vérification (mode démo, pas de SMS).
- Autres comptes : `k.mensah` (agent), `s.bamba` (comptable), mot de passe identique. `c.toure` est suspendu.

## Fichiers
- 11 pages HTML (design Stitch conservé) : index, verification, dashboard, recherche, etudiant, etudiants, formulaire, archivage, recu, utilisateurs, journal.
- `app.js` : toute la logique, partagée par les pages (attribut `data-page` sur `<body>`).

## Sauvegarde temporaire
Les données sont dans le `localStorage` du navigateur (clé `usat_db_v1`), avec 3 copies de secours (`usat_backups_v1`).
Page Journal : exporter / importer une sauvegarde JSON, ou réinitialiser les données de démo.

## Automatisations
Sauvegarde auto à chaque action · matricule auto (USAT26000011…) · nom en MAJUSCULES et prénoms capitalisés ·
soldes, pourcentages et statuts (Soldé / En cours) calculés · reçus numérotés (REC-2026-00001…) ·
journal automatique de chaque action · 2FA validée dès le 6e chiffre · verrouillage 60 s après 3 échecs ·
déconnexion après 10 min d'inactivité · droits par rôle (Administrateur : tout ; Agent : dossiers ; Comptable : paiements).

## Avant une vraie mise en production
Ces protections sont côté navigateur (démo). Il faudra un serveur + base de données, mots de passe hachés côté serveur, vrai SMS/e-mail pour la 2FA, HTTPS. Retirer le code affiché à l'écran et l'indice de connexion.
