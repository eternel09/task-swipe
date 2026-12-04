# Déployer Client Impact Hub (Laravel + PostgreSQL)

En mode serveur, l'application est accessible à une adresse web. Chaque utilisateur a son compte (email + mot de passe) et tous travaillent sur la même base PostgreSQL.

> **Confidentialité.** Dans ce mode, les données quittent le poste : elles sont stockées dans la base PostgreSQL. Choisir un serveur que la banque autorise pour ces données, et activer HTTPS.

## Ce dont l'application a besoin

- Une base **PostgreSQL** (13 ou plus) vide, avec un utilisateur qui peut y créer des tables. Les tables sont créées au premier démarrage.
- Les variables d'environnement ci-dessous.

| Variable | Obligatoire | Rôle |
|---|---|---|
| `APP_KEY` | oui | Clé de chiffrement Laravel. La générer une fois : `php artisan key:generate --show` (ou `echo "base64:$(openssl rand -base64 32)"`). Ne plus la changer ensuite. |
| `APP_URL` | oui | Adresse publique, par exemple `https://hub.mondomaine.com`. |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | oui | Connexion PostgreSQL (`DB_CONNECTION=pgsql`). |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | oui | Premier compte, créé ou mis à jour à chaque démarrage. Mot de passe de 10 caractères minimum. |
| `SESSION_SECURE_COOKIE` | en HTTPS | Mettre `true` dès que l'application est servie en HTTPS. |
| `SESSION_DRIVER`, `CACHE_STORE` | non | `database` par défaut. |

## Dokploy (Application + Dockerfile)

1. **Create Service → Application**. Provider GitHub, dépôt `eternel09/task-swipe`, branche `cmanage`.
2. **Build Type** : Dockerfile. Chemin du Dockerfile `client-impact-hub/Dockerfile`, contexte de build (Docker Context Path) `client-impact-hub`.
3. **Environment** : coller les variables du tableau, avec les coordonnées de votre PostgreSQL.
4. **Domains** : votre sous-domaine, **Container Port 80**, HTTPS activé.
5. **Deploy**. Au démarrage, le conteneur attend la base, applique les migrations, crée le compte `ADMIN_EMAIL`, puis sert l'application.

Aucun volume n'est nécessaire : toutes les données sont dans PostgreSQL.

## Dokploy (service Compose)

Le fichier `docker-compose.yml` à la racine du dépôt est prévu pour un service Dokploy de type **Compose**. Il inclut un PostgreSQL, que vous pouvez remplacer par le vôtre.

1. **Create Service → Compose**. Provider GitHub, dépôt `eternel09/task-swipe`, branche `cmanage`.
2. **Compose Path** : `./docker-compose.yml` (la valeur par défaut).
3. **Environment** : `APP_KEY`, `APP_URL`, `DB_PASSWORD`, `ADMIN_EMAIL` et `ADMIN_PASSWORD` sont obligatoires. `DB_HOST` est facultatif : sans lui, l'application utilise le PostgreSQL inclus dans le fichier (service `db`, données dans le volume `client-impact-hub-pg`). Pour votre propre PostgreSQL, renseigner `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` et `DB_PASSWORD`. Si une variable obligatoire manque, le déploiement s'arrête en la nommant.
4. **Domains** : service `web`, port `80`, HTTPS activé.
5. **Deploy**.

Si PostgreSQL est une base gérée par Dokploy, mettre dans `DB_HOST` son *Internal Host* : le fichier rattache l'application au réseau `dokploy-network`, qui permet de la joindre. `SESSION_SECURE_COOKIE` vaut `true` par défaut dans ce fichier ; le passer à `false` seulement pour un essai sans HTTPS, sinon la connexion ne tient pas.

## Docker Compose (avec un PostgreSQL inclus)

Depuis le dossier `client-impact-hub/`, avec le fichier `client-impact-hub/docker-compose.yml`.

Créer un fichier `.env` à côté de `docker-compose.yml` :

```
APP_KEY=base64:...
DB_PASSWORD=un-mot-de-passe-pour-postgres
ADMIN_EMAIL=vous@exemple.com
ADMIN_NAME=Votre Nom
ADMIN_PASSWORD=un-mot-de-passe-solide
```

```bash
docker compose up -d --build
```

L'application répond sur le port 8080.

## Sans Docker (PHP 8.3 avec pdo_pgsql, Composer, Node.js 20+)

```bash
npm ci && npm run build
```

```bash
cd backend && composer install --no-dev --optimize-autoloader && cp .env.example .env && php artisan key:generate
```

Renseigner la base et le compte dans `backend/.env`, puis :

```bash
php artisan migrate --force && php artisan hub:user --from-env
```

Servir ensuite `backend/public` avec Apache ou Nginx + PHP-FPM. Pour un essai rapide : `php artisan serve`.

## Comptes utilisateurs

```bash
php artisan hub:user collegue@exemple.com "Prénom Nom"
```

La commande demande le mot de passe (ou `--password=`). Relancée avec le même email, elle met à jour le nom et le mot de passe. Le nom signe les notes que la personne ajoute au journal.

## Vérifier après déploiement

1. La page de connexion s'affiche ; de mauvais identifiants sont refusés.
2. Après connexion : *Load demo data* ou *Settings → Import Excel tracker*.
3. Ouvrir l'adresse dans un second navigateur : les mêmes dossiers apparaissent.
4. `GET /api/health` répond `{"app":"client-impact-hub","ok":true}`.

## Sauvegarde

*Settings → Back up to JSON* exporte toute la base depuis l'application. Côté serveur, sauvegarder PostgreSQL (`pg_dump`).

## Limites de cette version

- Tous les comptes ont les mêmes droits (pas de rôles). Les comptes se créent en ligne de commande.
- Les modifications des collègues apparaissent au plus tard après 20 secondes. Si deux personnes modifient le même dossier en même temps, la dernière sauvegarde l'emporte.
- La session dure 12 heures. Après 8 échecs de connexion en 10 minutes, l'adresse est bloquée temporairement.
