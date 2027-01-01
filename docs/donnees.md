# Le format des données

Tout tient dans `donnees/` :

```
donnees/
  arbre.json     la famille
  lieux.json     la position des communes, et des vues de lieux si vous en avez
  journal.md     vos recherches, trouvées ou non
  actes/         les scans (JPG, PNG, PDF)
  lieux/         les vues de lieux (facultatif)
  carnet/        copie du carnet des proches, écrite par npm run carnet
```

Le plus simple est d'ouvrir `exemple/arbre.json` à côté : chaque cas ci-dessous y figure. `npm run import` signale ce qui ne va pas.

## `arbre.json`

```json
{
  "nom": "Les Tilleul",
  "site": "https://adresse-de-votre-site",
  "personnes": [], "familles": [], "sources": [],
  "evenements": [], "documents": [], "liens_complementaires": []
}
```

### Une personne

```json
{
  "id": 10,
  "nom": "Yves Marie /Tilleul/",
  "sexe": "M",
  "naissance": { "date_gedcom": "5 MAR 1926", "lieu": "Douarnenez, Finistère, France", "source": 5 },
  "deces": null,
  "sources": [5, 7],
  "vie": [{ "texte": "Yves naît à Douarnenez le 5 mars 1926.", "sources": [5] }],
  "notice": "L’acte de mariage écrit « Le Hou » pour le nom de sa mère.",
  "notice_sources": [5]
}
```

- **La personne n° 1 est au centre.** Les côtés « paternel », « maternel » et celui du conjoint se calculent à partir d'elle. Les numéros à partir de 10000 sont réservés aux fiches ajoutées sur le site.
- `nom` : les prénoms, puis le nom de naissance entre barres obliques.
- `vie` raconte ; `notice` explique un doute, une contradiction, une graphie. Chaque paragraphe cite au moins une source.
- Facultatif : `court` (prénom d'usage), `alias`, `incertain: true` (« ? » sur la carte), `role` (pour quelqu'un sans lien de parenté, comme un témoin).

### Les dates

En notation GEDCOM : jour, mois en trois lettres anglaises, année. `12 MAR 1954`, `MAR 1954`, `1954`. Une date approchée commence par `ABT` (vers), `BEF` (avant), `AFT` (après), `EST` (estimée) ou `CAL` (calculée). Date inconnue mais lieu connu : `""`.

Mois : JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC.

### Les lieux

`Commune, Département, Pays`. Un arrondissement s'écrit `Paris 14e, Paris, France`.

### Une famille

```json
{ "id": 2, "parent1": 5, "parent2": 6, "enfants": [1, 7],
  "mariage": { "date_gedcom": "14 MAY 1983", "lieu": "Angers, Maine-et-Loire, France", "source": 1 },
  "source": 1 }
```

- Un parent inconnu vaut `null`. Une fratrie dont on ne connaît aucun parent est aussi une famille.
- Les enfants se rangent de l'aîné au plus jeune.
- Facultatif : `divorce: true`, `union_libre: true`, `adoption: true` (trait à part), `probables: [22]` (enfants dont la filiation reste à prouver : trait en pointillés).
- Une personne mariée deux fois figure dans deux familles.

### Une source

```json
{ "id": 2, "reference": "Archives départementales du Finistère, état civil de Douarnenez, naissances 1895, acte n° 112, cote …, vue 42" }
```

Assez précise pour que quelqu'un d'autre retrouve la page. La source 0 est le récit familial.

### Un document, un événement, un lien

```json
{ "id": "naissance-corentin-1895", "titre": "Acte de naissance de Corentin Tilleul", "detail": "Douarnenez, n° 112",
  "type": "naissance", "annee": 1895, "source": 2, "fichier": "1895-naissance-corentin.png", "pages": [1] }
```

Le document s'affiche sur la fiche de toutes les personnes qui citent sa source. `pages` : pour un PDF, les pages à montrer.

```json
{ "type": "recensement", "titre": "Recensement sur le port", "date": "1931",
  "lieu": "Douarnenez, Finistère, France", "personnes": [18, 19, 10, 36], "source": 4 }
```

Types : `naissance`, `mariage`, `deces`, `recensement`, `metier`, `adoption`, `divorce`. Naissances, mariages et décès viennent déjà des fiches et des familles : inutile de les répéter.

```json
{ "personne_a": 34, "personne_b": 18, "role_de_b_pour_a": "Marié dont il est témoin", "role_de_a_pour_b": "Témoin de son mariage" }
```

Pour quelqu'un cité dans un acte, sans lien de parenté.

## `lieux.json`

```json
{ "communes": { "Turin": [7.687, 45.07] }, "photos": [] }
```

Longitude, puis latitude. `npm run lieux` remplit les communes françaises ; les autres s'écrivent à la main.

Le fond de carte couvre la France et ses voisins. Une commune plus lointaine reste dans les fiches, mais sort du cadre de la carte.

Une vue de lieu (fichier dans `donnees/lieux/`) :

```json
{ "id": "port", "titre": "Le port", "legende": "Vers 1910", "auteur": "…", "licence": "CC BY-SA 4.0", "url": "https://…",
  "fichier": "port.jpg", "lieux": ["Douarnenez"], "personnes": [] }
```

Elle apparaît chez ceux qui ont vécu dans ce lieu. Wikimedia Commons est une bonne réserve : l'auteur et la licence sont à recopier.
