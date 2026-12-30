# Ciné-Salon 2.0 — Powered by Black Codeur 🇸🇳

Version Watch Party sans Hyperbeam : salons privés, lecteur vidéo HTML5 synchronisé et chat en direct.

## Fonctionnalités
- Création de salons avec code unique et invitation par lien.
- Liste des participants et transfert automatique du rôle d'hôte.
- Chat temps réel via Socket.IO.
- Lecteur vidéo HTML5 partagé : l'hôte choisit une URL HTTP/HTTPS, et les commandes lecture, pause et déplacement sont synchronisées.
- Interface responsive aux couleurs du Sénégal.
- Tous les fichiers de l'application sont à la racine du projet : aucun dossier `public`.

## Vidéos compatibles
Utilise un lien direct vers un fichier vidéo accessible publiquement, par exemple MP4, WebM ou OGG. Un lien de page YouTube, Netflix, TikTok ou une page web ordinaire n'est pas un lien vidéo direct et ne sera pas lu par le lecteur HTML5. Certains hébergeurs peuvent aussi bloquer la lecture ou exiger une authentification.

Chaque participant doit pouvoir accéder au fichier vidéo depuis son appareil. Le navigateur peut demander une action manuelle sur chaque appareil avant d'autoriser la lecture (règles d'autoplay).

## Installation locale
Node.js 20 ou plus récent :
```bash
npm install
npm start
```
Ouvre `http://localhost:3000`.

## Déploiement Render
- Runtime : Node
- Build Command : `npm install`
- Start Command : `npm start`
- Aucune clé Hyperbeam et aucune variable API externe ne sont nécessaires.
- `PORT` est fourni automatiquement par Render.

## Limites du MVP
- Les salons et messages sont stockés en mémoire : un redémarrage du serveur les efface.
- La synchronisation est événementielle avec une correction périodique de position pilotée par l'hôte ; elle dépend du réseau et peut présenter un léger décalage.
- Les plateformes avec DRM ou lecteur propriétaire ne sont pas prises en charge par ce lecteur direct.
- Avant une ouverture publique, ajouter stockage persistant, limites anti-abus, modération, authentification et tests multi-appareils.

## Structure
```text
sunu-cine/
├── index.html
├── style.css
├── app.js
├── server.js
├── package.json
├── README.md
└── .env.example
```
