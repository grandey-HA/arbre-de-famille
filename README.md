# Arbre de famille

Une appli web pour raconter une famille à ses proches, et une méthode pour la reconstituer à partir des actes.

Ce dépôt ne contient **aucune vraie famille**. Les Tilleul, qui s'affichent au premier lancement, sont inventés de bout en bout, leurs actes aussi. Vos données iront dans un dossier `donnees/`, que git ignore : elles restent sur votre ordinateur.

## Ce que fait l'appli

- **Arbre** : se construit et se range tout seul autour de la personne n° 1. On peut le centrer sur quelqu'un, réduire une branche (clic droit ou appui long), filtrer par côté.
- **Éventail** et **Constellation** : deux autres façons de voir l'arbre.
- **Carte** : les lieux de naissance, et **Voyage**, qui suit chacun d'un lieu à l'autre au fil des années.
- **Chronologie** et **Rivière du temps** : un fil par vie, sur la frise des années.
- **Actes** : les documents numérisés, à zoomer en plein écran.
- **Fiches** : le récit de chaque vie, avec un numéro de source après chaque phrase.
- **« Qui êtes-vous ? »** : chacun se choisit, et l'appli dit « votre arrière-grand-mère ».
- **Carnet** : les proches invités laissent des notes et des photos ; vous les relisez.
- **Export GEDCOM**, lisible par les autres logiciels de généalogie.

## Essayer

Il faut [Node.js](https://nodejs.org) 24 et git.

```bash
npm install
```

```bash
npm run import
```

```bash
npm run dev
```

Ouvrez ensuite http://localhost:5310 : la famille d'exemple s'affiche.

## Mettre votre famille

1. `npm run nouveau` crée `donnees/` avec trois fiches à compléter : vous (n° 1), votre père, votre mère.
2. Remplissez `donnees/arbre.json`. Le format est décrit dans [docs/donnees.md](docs/donnees.md).
3. Déposez les scans dans `donnees/actes/`. Pour les PDF, installez poppler (`brew install poppler` sur Mac, `apt install poppler-utils` sous Linux).
4. `npm run lieux` place les communes françaises sur la carte. Seuls des noms de communes sont envoyés au service public des adresses.
5. `npm run import` vérifie tout, puis prépare l'appli. S'il reste une erreur (date illisible, texte sans source, lien cassé), il la nomme et ne change rien.

Refaites `npm run import` après chaque modification. Pensez à **sauvegarder `donnees/`** ailleurs : git ne le fait pas, c'est voulu.

## Chercher

- [docs/methode.md](docs/methode.md) : comment remonter, prouver, écrire aux mairies, noter ce qu'on ne trouve pas.
- [docs/sites.md](docs/sites.md) : où chercher, ce que chaque site contient, ses limites.
- [docs/modele-journal.md](docs/modele-journal.md) : le journal de recherche, copié dans `donnees/journal.md`.
- [CLAUDE.md](CLAUDE.md) : les mêmes règles pour un assistant IA (Claude Code ou un autre), si vous voulez vous faire aider.

## Mettre en ligne, derrière un mot de passe

L'appli est prévue pour [Vercel](https://vercel.com). La compilation se fait **chez vous**, puisque vos données ne sont pas dans git.

```bash
npm install -g vercel
```

```bash
vercel link
```

Choisissez le mot de passe de la famille. Tant qu'il n'y en a pas, le site reste fermé :

```bash
vercel env add SITE_PASSWORD production
```

Puis publiez :

```bash
npm run import && vercel build --prod && vercel deploy --prebuilt --prod
```

Un mot de passe changé ne compte qu'à la publication suivante. La variable facultative `AUTH_SECRET` déconnecte tout le monde quand on la change.

### Le carnet des proches (facultatif)

Notes, photos et comptes demandent un stockage. Dans Vercel, onglet *Storage*, créez un **Blob privé** et reliez-le au projet. Puis :

```bash
vercel env pull .vercel/.env.carnet --environment=development
```

Écrivez l'adresse du site dans `donnees/arbre.json` (`"site": "https://…"`), publiez de nouveau, et demandez votre lien :

```bash
npm run carnet -- inviter
```

Ce lien ouvre le compte de la personne n° 1, celle qui tient l'arbre. Il sert une fois, pendant 14 jours : gardez-le pour vous. Elle invite ensuite les autres depuis son menu, et elle seule ajoute des fiches directement sur l'arbre, par le « + » au survol d'une carte.

| Commande | Effet |
|---|---|
| `npm run carnet` | notes, fiches et photos à relire, copiées dans `donnees/carnet/` |
| `npm run carnet -- lue <id>` | relue, rien à reporter |
| `npm run carnet -- reportee <id>` | reportée dans une fiche ; la famille le voit |
| `npm run carnet -- publier <id>` / `refuser <id>` | photo acceptée, ou effacée |
| `npm run carnet -- verifier` | échoue s'il reste quelque chose à lire |

Avant chaque mise en ligne, lancez `npm run carnet -- verifier`. Une publication ne touche jamais au carnet, qui vit à part du code.

## Vie privée

- Ne versionnez jamais `donnees/` ni `public/archive/`. Si vous copiez ce dépôt, gardez-le privé dès que vous y mettez autre chose que du code.
- L'arbre contient des personnes vivantes. Demandez-leur avant de publier, même derrière un mot de passe, et retirez ce qu'elles ne veulent pas voir.
- Le mot de passe protège toutes les pages et tous les scans. Il ne vaut que ce que vaut sa discrétion.
- « Qui êtes-vous ? » n'est qu'un réglage d'affichage, gardé dans le navigateur. Ce n'est pas une protection.
- Certaines archives interdisent de republier leurs images, même gratuitement : voir [docs/sites.md](docs/sites.md).

## Pour modifier le code

React 19, Vite, Tailwind v4, TypeScript. `npm test` lance les tests, `npm run build` compile.

| Dossier | Contenu |
|---|---|
| `src/lib/` | calculs : modèle, liens de parenté, mise en page, carte, voyage, rivière |
| `src/components/` | les écrans |
| `server/`, `api/`, `middleware.js` | mot de passe, comptes, carnet |
| `scripts/` | import, lieux, GEDCOM, carnet |
| `exemple/` | la famille inventée, qui sert aussi aux tests |

Le fond de carte vient de [Natural Earth](https://www.naturalearthdata.com) (domaine public), par `world-atlas`. `node scripts/build-map.mjs` le régénère.

## Licence

[MIT](LICENSE) : vous pouvez utiliser, modifier et partager ce dépôt, en gardant la mention de l'auteur. Il est fourni sans garantie.
