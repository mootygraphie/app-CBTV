# CBTV · l'app de la ComeBack TV

Web app (PWA installable) de la ComeBack TV : lives Twitch, vidéos YouTube, Les Potes Casters, programme, cagnotte, sondages et espace membres.
Adresse visée : **https://app-cbtv.web.app** (cbtv.web.app est déjà pris par un autre projet)

## Ce que fait l'app

| Brique | Public | Membres connectés |
|---|---|---|
| Accueil (live en cours ou prochain live, le trio, Potes Casters, vidéos, programme, cagnotte) | ✓ | ✓ |
| Live : lecteur Twitch, onglets par chaîne, partage | ✓ | ✓ |
| Chat du live (chat Twitch intégré, mode grand écran) | – | ✓ |
| Vidéos YouTube (filtres par caster et par série, lecture dans l'app) | ✓ | ✓ |
| « Ma liste » : vidéos gardées de côté, sur tous les appareils | – | ✓ |
| Les Potes Casters : épisodes, prochain épisode, rappel agenda | ✓ | ✓ |
| Poser une question aux Potes Casters | – | ✓ |
| Programme + rappel agenda (.ics, alerte 15 min avant) | ✓ | ✓ |
| Sondages de la commu | voir les résultats | voter |
| Alertes de live (notification push) | – | ✓ |
| Soutenir : cagnotte, sub Twitch, Ko-fi, Discord | ✓ | ✓ |
| Pages des casters (couleur par univers : CBTV rose, TKL rouge, FunKa bleu, Koka violet) | ✓ | ✓ |
| Espace admin : programme, cagnotte, bandeau d'annonce, sondages, questions, liens | – | équipe |

Mise en page adaptée au téléphone (barre du bas), à l'iPad (rail latéral) et à l'ordinateur (rail + colonnes, chat à côté du lecteur).
Sans live, le bouton central devient « Vidéos ».

## Architecture (gratuite, plan Spark de Firebase)

- **Vite + React + TypeScript**, déployé sur **Firebase Hosting**.
- **Firestore** pour le contenu géré par l'équipe et les données des membres. Règles : `firestore.rules`.
- **Firebase Auth** : Google et e-mail / mot de passe.
- **GitHub Actions** :
  - `deploy.yml` : à chaque push sur `main`, build puis mise en ligne (Hosting + règles Firestore).
  - `sync.yml` : toutes les 10 min, `scripts/sync.mjs` lit le statut des lives Twitch et les flux YouTube, écrit dans Firestore, et envoie une notification quand un live démarre.

Sans configuration Firebase, l'app tourne en **mode démo** (données d'exemple, connexion simulée). `?demo` dans l'URL force ce mode.

## Mise en route

1. **Firebase**
   - Hosting : le site par défaut `app-cbtv` donne `app-cbtv.web.app`.
   - Firestore : créer la base (mode production).
   - Authentication : activer Google et E-mail/Mot de passe, vérifier `app-cbtv.web.app` dans les domaines autorisés.
   - Paramètres du projet > Vos applications > Web : copier la config dans `src/firebase-config.ts`.
   - Cloud Messaging > Certificats push web : générer la clé, puis la coller dans l'app (Admin > Réglages).
2. **GitHub** (Settings > Secrets and variables > Actions)
   - Secret `FIREBASE_SERVICE_ACCOUNT` : clé JSON d'un compte de service (Firebase > Paramètres > Comptes de service > Générer une clé).
   - Variable `FIREBASE_PROJECT_ID` : l'identifiant du projet.
   - Secrets `TWITCH_CLIENT_ID` et `TWITCH_CLIENT_SECRET` : application créée sur dev.twitch.tv (pour le statut des lives).
3. **Admin** : se connecter sur l'app, copier son identifiant depuis /admin, créer le document `admins/<identifiant>` dans Firestore.

## Développement

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
```
