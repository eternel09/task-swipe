# Client Impact Hub (V1)

Application de suivi des problèmes techniques et des évolutions qui impactent les clients, pour la responsable *Product & Sales Quality* du Cash Management. Chaque information est saisie une seule fois ; les indicateurs, les priorités, les revues datées et le mode Présentation pour l'ExCo en sont dérivés automatiquement.

L'application existe en deux modes, à partir du même code :

- **Serveur avec base partagée** : accessible à une adresse web, connexion par mot de passe, données communes à tous les utilisateurs (SQLite). Voir [DEPLOY.md](DEPLOY.md).
- **Fichier local** : `release/client-impact-hub.html`, à ouvrir par double-clic dans Chrome ou Edge. 100 % hors ligne, aucun appel réseau, données dans le navigateur (IndexedDB).

Le mode est détecté au démarrage : servie par le serveur, l'application utilise la base partagée ; ouverte comme fichier, elle reste locale.
- **Interface en anglais** (langue de l'ExCo) ; les contenus restent dans leur langue de saisie.

## Utiliser l'application en fichier local

1. Copier `release/client-impact-hub.html` sur le poste et l'ouvrir dans Chrome ou Edge.
2. Au premier lancement, choisir **Import Excel tracker** ou **Load demo data** (portefeuille fictif).
3. Garder le fichier au même emplacement : les données sont rattachées au navigateur et au profil utilisé.

> Les données vivent dans le navigateur. Vider les « données de navigation » les efface. Faire une sauvegarde JSON régulièrement (voir plus bas). La navigation privée ne conserve rien.

## Importer le tracker Excel

*Settings → Import Excel tracker* : glisser-déposer le fichier `.xlsx`, ou « Choose a file ». Rien n'est enregistré avant validation de l'aperçu.

Deux formats sont reconnus :

| Format | Détection | Contenu |
|---|---|---|
| **Executive Tracker** | en-têtes `ID` et `Issue` en ligne 1 | tous les champs, dont priorité, attention, owner, date cible |
| **Feuilles par domaine** | ligne d'en-tête contenant `SN` | description, client, nature d'impact, statut, commentaires. Priorité et attention restent « à compléter » (alerte *To classify*) : rien n'est inventé. |

L'aperçu montre, pour chaque ligne : les valeurs normalisées (avant → après), les champs manquants, les suggestions (type, produit) marquées *suggested*, et les doublons (même ID et même titre). Choisir ensuite :

- **Merge** : ajoute les nouveaux dossiers ; les doublons sont ignorés ; un ID déjà pris reçoit un nouveau numéro (indiqué dans l'aperçu).
- **Replace** : supprime les dossiers, le journal et les actions actuels, puis importe le fichier. Les revues et les réglages sont conservés.

Règles appliquées : « Productivité / Productivite / Productivity » → *Productivity*, « Qualité de service » → *Service quality*, « Risque réputationnel / Rique reputationnelle » → *Reputational risk*, « Tech & Enhancement » → *Cash Management*, « IT Run » → *IT*, « Relationship Management » → *RM*, « TBD » → pas de date, références `GDA…` extraites du texte. Les commentaires IT et les actions détaillées deviennent des entrées de journal datées de la « Review date of the file ».

## Sauvegarder, restaurer, exporter

Dans *Settings → Export, backup and restore* :

- **Back up to JSON** : copie complète (dossiers, journal, actions, revues, référentiels, réglages, logo). À ranger dans un dossier sûr.
- **Restore from JSON** : remplace tout le contenu par une sauvegarde, après confirmation. Un fichier invalide est refusé sans rien modifier.
- **Export to Excel** : un classeur avec les feuilles `EXECUTIVE TRACKER` (ré-importable), `Journal`, `Actions`, `Reviews`.

## Revues et présentation

- *Reviews → Start new review* fige un instantané du portefeuille à la date « As of ». On édite ensuite le texte « Management actions required ».
- À partir de la deuxième revue, les indicateurs affichent l'écart et une sparkline (6 dernières revues) ; *Compare* détaille nouveaux, clos, aggravés, améliorés et inchangés.
- Le sélecteur en haut de l'*Executive review* permet de consulter une revue passée en lecture seule.
- **Present** lance le diaporama 16:9 : flèches ou Espace pour avancer, flèche gauche pour reculer, `N` pour les notes, Échap pour sortir. **Export PDF** ouvre la boîte d'impression : choisir « Enregistrer au format PDF » (une diapositive par page, texte vectoriel). Un contenu trop long continue sur une diapositive « (cont.) ».

## Développement

Prérequis : Node.js 20 ou plus.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

`npm run build` vérifie les types, produit `dist/client-impact-hub.html` (JS, CSS et police Jost intégrés), contrôle qu'il ne contient aucune référence externe, puis le copie dans `release/`. Il produit aussi `dist/server.mjs`, le serveur autonome (`npm start`).

Pour développer en mode serveur : `npm run build` une fois, `npm run dev:server` (avec `ADMIN_PASSWORD` et `AUTH_SECRET` définis), puis `npm run dev` ; Vite relaie `/api` vers le port 3000.

### Structure

```
src/
  domain/    modèle, cycle de vie, alertes, journal automatique, indicateurs, comparaison de revues, opérations métier
  data/      interface Repository + implémentations Dexie (IndexedDB), API (serveur) et mémoire, sauvegarde JSON
  excel/     normalisation, import (aperçu puis validation), export
  state/     store React et routage par hash (compatible file://)
  ui/ charts/ screens/ present/   composants, graphiques SVG faits main, écrans, mode Présentation
server/      serveur HTTP (sessions par mot de passe, validation Zod) et Repository SQLite
tests/       Vitest : règles métier, contrat du repository (mémoire et Dexie), normalisation et mapping Excel
```

### Architecture

L'interface ne connaît que `Repository` (`src/data/repository.ts`). `src/main.tsx` choisit l'implémentation : `ApiRepository` quand la page est servie par le serveur, `DexieRepository` sinon. Le serveur expose les mêmes opérations sur SQLite et valide chaque écriture avec les schémas Zod du front. Comptes et rôles individuels, notifications, intégration ServiceNow et suggestion automatique du résumé exécutif restent hors périmètre.

### Notes techniques

- Tokens de design (direction « Corporate light ») : `tailwind.config.ts` et variables CSS en tête de `src/index.css`. Aucune couleur en dehors de ces tokens.
- Police Jost (licence SIL OFL, `src/assets/fonts/OFL.txt`) intégrée au fichier.
- `xlsx` (SheetJS) est installé depuis npm en version 0.18.5. SheetJS publie les versions plus récentes sur son propre site ; pour mettre à jour : `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. L'application ne lit que les fichiers que l'utilisatrice choisit elle-même.
- Deux écarts assumés par rapport au modèle du cahier des charges : `priority`, `attention` et `impactNature` sont optionnels (pour ne rien inventer à l'import), et `Item` porte `holdReason` (mise en attente manuelle) et `suggested` (suggestions à confirmer).
