# Ravolute

Banque fictive pour serveur roleplay. Site statique + fonction Netlify (comptes partagés entre tous les joueurs, stockés dans Netlify Blobs).

## Publier

1. Crée un dépôt sur GitHub et envoie-y tout le contenu de ce dossier (à la racine du dépôt).
2. Sur Netlify : **Add new site → Import an existing project → GitHub**, choisis le dépôt.
3. Laisse les réglages par défaut (Netlify lit `netlify.toml`) puis **Deploy**.
4. Ouvre le site : le premier compte créé devient **administrateur**.

## Discord (optionnel mais recommandé)

1. Va sur https://discord.com/developers/applications → **New Application**.
2. **OAuth2 → Redirects** : ajoute l'adresse exacte de ton site Netlify (ex. `https://ton-site.netlify.app/`).
3. Copie le **Client ID** et colle-le dans `index.html` à la ligne `var DISCORD_CLIENT_ID = "";`, puis commit/push.

Sans Client ID, seule la liaison Roblox est demandée.
