# Jeux_Songo_Version_2_Reseau

Version réseau peer-to-peer (deux serveurs) avec clients AJAX.

Structure :
- `server/` : code serveur Node.js (expose /state, /move, /sync, /reset)
- `client/` : client web statique qui poll le serveur local via AJAX

Principe d'utilisation (mode local test) :

1. Installer dépendances du serveur :

```bash
cd server
npm install
```

2. Lancer deux instances serveur (sur la même machine pour tester) :

- Serveur A (joueur Sud, port 3000) :

```bash
PORT=3000 OPPONENT_URL=http://localhost:3001 node server.js
```

- Serveur B (joueur Nord, port 3001) :

```bash
PORT=3001 OPPONENT_URL=http://localhost:3000 node server.js
```

3. Ouvrir chaque client (chaque joueur) pointant sur son serveur local :
- Joueur Sud : ouvrir `http://localhost:3000/client/?player=south`
- Joueur Nord : ouvrir `http://localhost:3001/client/?player=north`

### Déploiement sur Render

1. Créer un compte sur https://render.com et connecter ton dépôt GitHub.
2. Dans Render, créer un nouveau **Web Service** en pointant sur le dossier `server` du dépôt.
   - Branch : `main`
   - Root directory : `Jeux_Songo_Version_2_Reseau/server`
   - Build command : `npm install`
   - Start command : `node server.js`
3. Répéter pour créer deux services (sud et nord) avec deux URLs différentes.
4. Configurer la variable d'environnement `OPPONENT_URL` pour chaque service en
   utilisant l'URL publique du service opposé (par exemple `https://songo-nord.onrender.com`).
5. Après déploiement, ouvrir :
   - `https://<songo-sud>.onrender.com/?player=south`
   - `https://<songo-nord>.onrender.com/?player=north`

### URLs de déploiement final
- Joueur Sud : https://songo-sud.onrender.com/?player=south
- Joueur Nord : https://songo-nord.onrender.com/?player=north

Notes :
- Le serveur applique localement le coup reçu via `/move` puis notifie l'adversaire en POST `/sync`.
- Le client utilise polling AJAX (`/state`) pour récupérer l'état toutes les secondes.

Limitations et améliorations possibles :
- Actuellement l'état est en mémoire (non persistant). Pour multi-session ou crash, ajouter une DB.
- On utilise polling; WebSockets rendraient l'expérience plus fluide.
- Ajouter authentification pour éviter que n'importe qui appelle `/move`.

