# Déployer Client Impact Hub (serveur + base partagée)

En mode serveur, l'application est accessible à une adresse web, protégée par un mot de passe, et tous les utilisateurs connectés travaillent sur la même base (SQLite, dans un volume).

> **Confidentialité.** Dans ce mode, les données quittent le poste : elles sont stockées sur le serveur où l'application est déployée. Choisir un serveur que la banque autorise pour ces données, et activer HTTPS.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `ADMIN_PASSWORD` | oui | Mot de passe d'accès, 10 caractères minimum. |
| `AUTH_SECRET` | oui | Secret de signature du cookie de session, 32 caractères minimum (`openssl rand -hex 32`). |
| `PORT` | non | Port d'écoute, 3000 par défaut. |
| `DATABASE_FILE` | non | Fichier SQLite, `/app/data/client-impact-hub.db` par défaut. |

Le serveur refuse de démarrer si le mot de passe ou le secret manquent ou sont des valeurs d'exemple.

## Dokploy (Application + Dockerfile)

1. **Create Service → Application**.
2. **Provider** : GitHub, dépôt `eternel09/task-swipe`, branche `cmanage`.
3. **Build Type** : Dockerfile. Le projet est dans un sous-dossier : chemin du Dockerfile `client-impact-hub/Dockerfile`, contexte de build (Docker Context Path) `client-impact-hub`.
4. **Environment** : renseigner `ADMIN_PASSWORD` et `AUTH_SECRET`.
5. **Advanced → Volumes / Mounts → Add Mount** : type *Volume Mount*, nom `client-impact-hub-data`, chemin `/app/data`. Sans ce volume, les données sont perdues à chaque redéploiement.
6. **Domains → Add Domain** : votre sous-domaine, **Container Port 3000**, HTTPS activé (Let's Encrypt).
7. **Deploy**, puis ouvrir le domaine et se connecter avec `ADMIN_PASSWORD`.

## Docker Compose

```bash
cp .env.example .env
```

Renseigner `ADMIN_PASSWORD` et `AUTH_SECRET` dans `.env`, puis :

```bash
docker compose up -d --build
```

L'application répond sur le port 3000.

## Sans Docker (Node.js 22.13 ou plus)

```bash
npm ci
```

```bash
npm run build
```

```bash
ADMIN_PASSWORD='votre-mot-de-passe' AUTH_SECRET="$(openssl rand -hex 32)" DATABASE_FILE=./data/hub.db npm start
```

## Vérifier après déploiement

1. La page de connexion s'affiche ; un mauvais mot de passe est refusé.
2. Après connexion : *Load demo data* ou *Settings → Import Excel tracker*.
3. Ouvrir l'adresse dans un second navigateur : les mêmes dossiers apparaissent.
4. Redéployer : les données sont toujours là (volume).

## Sauvegarde

*Settings → Back up to JSON* exporte toute la base. Côté serveur, sauvegarder le volume `/app/data`.

## Limites de cette version

- Un seul mot de passe partagé, pas de comptes ni de rôles : le journal n'indique pas qui a fait une modification.
- Les modifications des collègues apparaissent au plus tard après 20 secondes. Si deux personnes modifient le même dossier en même temps, la dernière sauvegarde l'emporte.
- La session dure 12 heures. Après 8 mots de passe erronés, l'adresse est bloquée 10 minutes.
