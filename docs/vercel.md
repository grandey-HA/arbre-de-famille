# Mettre le site en ligne sur Vercel

Comptez une demi-heure la première fois, une minute ensuite.

**Pourquoi Vercel ?** Le mot de passe, les comptes et le carnet des proches sont écrits pour lui. Sur un hébergement de simples fichiers, comme GitHub Pages, **rien ne protégerait vos données** : n'y mettez pas ce site.

**Comment ça marche.** Vos données ne sont pas dans git. Le site est donc compilé sur votre ordinateur, puis envoyé tout prêt. Les données et les scans partent chez Vercel, derrière le mot de passe.

## 1. Créer un compte

Sur [vercel.com](https://vercel.com/signup). L'offre gratuite (*Hobby*) est réservée à un usage personnel, non commercial : c'est le cas ici. Ses limites sont sur [leur page de tarifs](https://vercel.com/pricing).

## 2. Installer l'outil et se connecter

```bash
npm install -g vercel
```

```bash
vercel login
```

## 3. Relier le dossier

Depuis le dossier de l'appli :

```bash
vercel link
```

- *Set up?* : oui.
- *Link to existing project?* : non.
- *Project name* : il donnera l'adresse, par exemple `famille-tilleul` → `famille-tilleul.vercel.app`. Un nom sans votre nom de famille est plus discret.
- Les autres réglages : gardez ce qui est proposé.
- **Si l'outil propose de relier le dépôt GitHub : non.** Vos données n'y sont pas, le site partirait vide. `vercel.json` bloque d'ailleurs ces envois automatiques.

## 4. Choisir le mot de passe

```bash
vercel env add SITE_PASSWORD production
```

L'outil demande la valeur : tapez le mot de passe de la famille. Prenez plusieurs mots, pas un prénom ni une date qu'on trouve dans l'arbre. Sans mot de passe, le site reste fermé.

## 5. Publier

```bash
npm run publier
```

La commande vérifie les données, compile, envoie, puis affiche l'adresse. À la moindre erreur elle s'arrête, et le site en ligne ne change pas.

Pour un essai avec la famille inventée, avant de saisir la vôtre :

```bash
npm run publier -- --exemple
```

**Vérifiez** dans une fenêtre de navigation privée : le site doit demander le mot de passe. Ensuite, envoyez l'adresse et le mot de passe à vos proches, de préférence dans deux messages.

## 6. Le carnet des proches (facultatif)

Pour que la famille laisse des notes et des photos.

1. Sur vercel.com, ouvrez votre projet, onglet **Storage**, puis créez un stockage **Blob**. Choisissez l'accès **privé** (il ne se change plus ensuite) et une région proche, comme Paris. Reliez-le au projet, pour les environnements *Production* et *Development*.
2. Récupérez l'accès sur votre ordinateur. Ce fichier est secret ; git l'ignore :

```bash
vercel env pull .vercel/.env.carnet --environment=development
```

3. Écrivez l'adresse du site dans `donnees/arbre.json` : `"site": "https://famille-tilleul.vercel.app"`.
4. Publiez de nouveau :

```bash
npm run publier
```

5. Demandez votre lien :

```bash
npm run carnet -- inviter
```

Ce lien ouvre le compte de la personne n° 1, celle qui tient l'arbre. Il sert une fois, pendant 14 jours : gardez-le pour vous. Elle invite ensuite les autres depuis son menu, et elle seule ajoute des fiches sur l'arbre, par le « + » au survol d'une carte.

Dès que le carnet existe, `npm run publier` s'arrête s'il reste une note à lire. Une publication n'efface jamais le carnet : il vit à part.

## Ensuite

| Je veux… | Je fais |
|---|---|
| mettre à jour le site | `npm run publier` |
| changer le mot de passe | `vercel env rm SITE_PASSWORD production`, puis l'étape 4, puis `npm run publier` |
| déconnecter tout le monde | même chose avec la variable `AUTH_SECRET` et une valeur au hasard |
| revenir à la version d'avant | sur vercel.com, onglet *Deployments*, l'ancienne version, *Promote* ou *Rollback* |
| changer l'adresse | sur vercel.com, *Settings* → *Domains* ; gardez l'ancienne en renvoi si vous l'avez donnée |
| tout retirer | sur vercel.com, *Settings* → *Delete Project*, et supprimez aussi le stockage |

## Si ça coince

| Message | Cause |
|---|---|
| « Le site n'est pas encore ouvert » | `SITE_PASSWORD` manque, ou a été ajouté après la dernière publication : `npm run publier` |
| « point(s) à corriger, rien n'a été changé » | une donnée est incomplète ; la liste dit laquelle |
| « Il reste des notes… à relire » | `npm run carnet`, puis `npm run carnet -- lue <id>` |
| le site s'ouvre, mais sans famille | il a été compilé par Vercel au lieu de l'être chez vous : `npm run publier` |
| `pdftoppm` introuvable | installez poppler (voir le [README](../README.md#mettre-votre-famille)) |
