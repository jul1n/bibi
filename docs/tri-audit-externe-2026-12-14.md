# Tri de l'audit externe du 14 décembre 2026

Ce document trie les constats de l'audit externe (numérotés A1-1 à A5-2).

- **Section 1 :** ce qui est déjà corrigé dans la copie de travail, sans test.
- **Section 2 :** ce qui est retenu mais reste à faire.
- **Section 3 :** ce qui est écarté, avec la raison.
- **Section 4 :** les règles à respecter et les tests à faire.

État : rien n'est commité ni compilé, et rien n'a été testé. Le dépôt `C:\dev\429.Bibi\bibi-src` contient des modifications sur 12 fichiers. Pour repartir de zéro : `git checkout -- __src`.

## 1. Déjà corrigé dans la copie de travail (à tester)

### `__src/bibi/sanitize-epub.php`

**Authentification**
- **A2-2 :**
  - Le compteur d'échecs est dans `bibi/logs/` au lieu de `/tmp`. Le dossier et son `.htaccess` sont recréés au besoin par `privateDir()`.
  - La lecture et l'écriture du compteur se font sous un seul verrou (`flock`).
  - Les adresses IPv6 sont comptées par réseau /64.
  - Les échecs 401 et 403 sont écrits dans `import.log` avec l'adresse IP. Les 429 ne le sont pas, pour éviter d'inonder le journal.
- **A2-4 :** la session est libérée (`session_write_close()`) juste après le contrôle CSRF.

**Archive et structure du livre**
- **A1-9 :** une archive est refusée entièrement si un nom d'entrée contient `..`, `%2e%2e`, `%00`, un caractère de contrôle, un chemin absolu ou une lettre de lecteur. Elle l'est aussi si une entrée apparaît deux fois, même avec une casse différente. Les chemins sont normalisés par `normalizeZipPath()`, et les entrées sont lues par leur numéro d'index.
- **A1-6, point 2 :** `container.xml`, l'OPF et `encryption.xml` sont lus avec une taille maximale (`readZipEntryBounded`), qui accepte désormais un index ou un nom.
- **A1-11 :** `container.xml` passe par `toUtf8()`.
- **A1-7 :**
  - Le livre est refusé (422) si aucun élément du sommaire de lecture (`<itemref>`) ne pointe vers un fichier existant.
  - Il est aussi refusé si `encryption.xml` utilise un autre algorithme que l'obfuscation de polices IDPF ou Adobe.
- **A1-8 :** `rawurldecode` remplace `urldecode` dans le manifeste.
- **A1-5, en partie :**
  - Le type déclaré (`media-type`) est normalisé : la partie après `;` est retirée.
  - L'UTF-16 est reconnu comme du balisage, et jusqu'à 64 Kio d'espaces initiaux ne le masquent plus.
  - Les GIF sont rangés parmi les images.

**Nom et enregistrement**
- **A2-5 :**
  - `slugify()` remplace aussi les points (`livre.php.epub` devient `livre-php.epub`).
  - Le fichier est construit dans `bibi-bookshelf/.tmp_*`, ignoré par `bookshelf.php`, puis renommé de façon atomique.
  - Le nom final est réservé avec `fopen('x')`, jusqu'à 20 essais, ce qui évite tout écrasement.

**Images**
- **A1-3, en partie :** `reencodeImage()` renvoie `null` quand les octets ne sont pas une image (type MIME hors `image/`). Le fichier est alors retiré du livre et le retrait est noté dans le journal. Une vraie image qui ne peut pas être décodée est gardée telle quelle : GIF, plus de 16 mégapixels (limite abaissée depuis 40), ou GD absent.

**CSS**
- **A1-4, points 1 à 5 :**
  - `cssNormalize()` retire les commentaires, en dehors des chaînes.
  - Elle remplace aussi les échappements de lettres, y compris dans les chaînes.
  - `@import` est retiré même sans espace après le mot.
  - `//`, `/\` et `\\` sont traités comme des adresses externes (constante `BIBI_CSS_EXTERNAL_URL`).

**Balisage**
- **A1-1 :** le `continue` placé sur `<style>` est supprimé : ses attributs sont maintenant contrôlés.
- **A1-2 :** les noms d'attributs sont comparés en minuscules pour `meta http-equiv` et `link rel/href`. Un `href` ou un `rel` en double entraîne la suppression du lien.
- **A1-10 :**
  - Le préfixe est retiré du nom de balise (`s:script`).
  - La profondeur d'imbrication est limitée à 10 000 niveaux (`BIBI_MAX_DOM_DEPTH`) ; au-delà, le fichier est refusé.
  - Tout reste de déclaration (`<!ENTITY`, `<!DOCTYPE`, `<!ATTLIST`, `<!ELEMENT`, `<!NOTATION`) entraîne un refus.
  - Un document sans élément racine est refusé.
  - Un SVG, SMIL ou XML mal formé est retiré du livre, au lieu d'être réécrit en HTML. Le repli vers le parseur HTML ne vaut plus que pour les chapitres `.xhtml`, `.xht`, `.html` et `.htm`.
- **A1-10, point 6 :** `sanitizeStructuralXml` convertit les sections CDATA en texte et retire `src`/`href` dangereux (par exemple `<content src="javascript:">` du NCX). Il retire aussi `script`, `style`, `link` et les autres éléments sans espace de noms.

### `__src/bibi/bookshelf.php`
- `display_errors` est désactivé.
- Un échec de `random_bytes` donne un jeton CSRF vide (import refusé) au lieu d'un jeton prévisible.
- Les lectures dans le zip ont une taille maximale (`readZipBounded`).
- `rawurldecode` est utilisé aux deux endroits.
- La limite GD passe à 16 mégapixels.
- `safeLoadXml` convertit l'UTF-16 avant de contrôler le DOCTYPE.

### `.htaccess`
- **`bibi-bookshelf/.htaccess` (A2-1) :**
  - Le `FilesMatch` est insensible à la casse (`(?i)`) et couvre aussi `php\d`, `py` et `.user.ini`.
  - Ajout de `nosniff`, d'une CSP `default-src 'none'; sandbox; frame-ancestors 'none'` et de `Referrer-Policy`.
- **`bibi/.htaccess` (A2-5, point 4) :** refus des fichiers `*.log*`, `*~`, `.bak`, `.old`, `.orig`, `.swp` et `.tmp`, ainsi que de `.bibi-secret.php*` (y compris ses copies de sauvegarde).

### `__src/bibi/resources/scripts/bibi.heart.js`
- **A3-1 :**
  - `B.FullTitle` est échappé dans le `<title>` des pages générées.
  - `<?xml-stylesheet?>` ne fournit plus qu'un `href` relatif échappé, et seulement si son `type` est `text/css`.
  - Aucune URL `blob:` n'est créée pour du JavaScript tant que `allow-scripts-in-content` vaut false : ni dans `preprocessResources`, ni dans le motif `src` de l'HTML (`js` n'est ajouté par `init()` que si les scripts sont autorisés).
- **A3-2 :**
  - `O.error` échappe le message.
  - `SafeHref` du NCX retire les caractères de contrôle avant de juger le lien et bloque aussi `file:`.
  - Les `id` du NCX sont préfixés par `bibi-nav-`.
  - Le filtre de secours du sommaire retire aussi `style`, `svg`, `math` et `img`.
- **A3-5 :**
  - Un lien externe n'ouvre que `http`, `https` et `mailto`, avec `noopener,noreferrer`.
  - `SVGAnimatedString` est géré par `.baseVal`.
  - `L.openNewWindow` utilise `noopener`.
  - `O.Biscuits` est protégé par `try/catch` (accès au stockage, `JSON.parse`, `setItem`).
- **A3-6 :** `woff2` et `webp` sont acceptés dans les CSS, les images du sommaire de lecture et `poster`.
- **A4-4 :**
  - `decodeURIComponent(?book=)` est protégé par `try/catch`.
  - L'extraction « à la volée » n'est choisie que si `DecompressionStream('deflate-raw')` existe (`O.canInflateRaw()`). Sinon, Bibi utilise l'extraction d'un seul tenant.
- **A5-1 :**
  - Le `reduce` de `trustworthy-origins` renvoie bien l'accumulateur.
  - Une chaîne de repli (`fallback`) cyclique ne boucle plus.
  - `(Item.Skipped = true) && …` est corrigé.
  - `arguments` est remplacé par `...Args` dans `createButton` (les actions n'utilisent que `this` : aucun effet visible).
  - La ligne morte `FunctionsToBeCanceled` est supprimée, sans changer le comportement.
- **A4-1 :** `#bibi-veil-play` a `role="button"`, `tabindex="0"`, un `aria-label` et répond à Entrée et à Espace.

### Autres fichiers JS
- **`extensions/sanitizer.js` :** `/\` et `\\` sont bloqués dans `<link href>`.
- **`extensions/extractor/at-once.js` :** le nom du fichier est échappé avant `innerHTML`. Les expressions régulières construites à partir des noms de dossier sont entièrement échappées.
- **`and/jo.js` :**
  - `JSON.parse(Eve.data)` remplace la variable non déclarée.
  - `postMessage` utilise `JSON.stringify`.
  - Les `replace(/\s+/g)` portent l'option `g`.
- **`extensions/epubcfi.js` :** `let Side` remplace `const Side`, et l'identifiant est passé dans `CSS.escape`.
- **`bibi-zip-loader/archive.js` :** `>=` remplace `>`.
- **`sw.js` :**
  - `CACHE_NAME` passe à `bibi-reader-v30`, avec un commentaire sur la règle de version.
  - `?csrf=` et `sanitize-epub.php` ne sont jamais mis en cache.
  - Un livre sans `Content-Length` n'est pas mis en cache.
- **`index.html` :** `bibi-enhancements.js?v=30`.
- **`bibi-enhancements.js` :**
  - **A3-3, cookies :**
    - Leur chemin est limité au dossier du lecteur (`COOKIE_PATH`).
    - Une migration supprime les anciens cookies posés sur `path=/`.
    - La progression de lecture n'est plus que dans le stockage local, plus un seul cookie `bibi_progress_last`.
  - Le jeton CSRF est remis à zéro après « Invalid CSRF token ».
  - Les champs de `#bibi-catcher` sont retirés de l'ordre de tabulation (`tabindex=-1`).
  - Le fond passe en `inert` pendant que la bibliothèque est ouverte (sauf la bannière d'installation et les fenêtres modales).

## 2. Retenu, reste à faire

1. **Contraste A4-1 (texte des boutons d'accent).**
   - Ajouter `--bibi-on-accent` : `#fff` en thème clair et sépia, `#161513` en sombre (contraste 5,65:1 sur `#c97b63`).
   - L'utiliser au lieu de `#fff` dans `.bibi-modal-primary`, `.bibi-search-btn.active`, `#bibi-install-banner .bibi-install-go` et `bibi-tts.js` (`.tts-play` aux lignes 394 et 420).
2. **Contraste A4-1 (bordures des champs).**
   - Ajouter `--bibi-control-border`. Valeurs mesurées sur la surface et sur le fond : clair `#8a8073` (3,66 et 3,47:1), sombre `#7a7165` (3,54 et 3,80:1), sépia `#8a765a` (3,81 et 3,48:1).
   - L'appliquer seulement aux champs : `.bibi-lib-search`, `#bibi-search-input`, `.bibi-modal-input` et `select`. Les boutons gardent leur bordure : leur texte suffit à les identifier.
3. **Taille de cible A4-1 (WCAG 2.5.8).** Les boutons `.bibi-hl-btn` doivent mesurer au moins 24 px (`min-height` et `min-width`).
4. **Mode TTS plein écran (A4-1).** Dans `setMode('full')` de `bibi-tts.js`, mettre en `inert` les autres enfants de `body`, puis les rétablir en quittant ce mode.
5. **Lecture à voix haute après une recherche (A4-4, point 1).** Dans `buildItem()` de `bibi-tts.js`, garder la longueur de chaque nœud texte. Il faut reconstruire le cache si un nœud n'est plus attaché à la page (`!isConnected`) ou si sa longueur a changé.
6. **Poids, A4-2 points 2 et 4.**
   - Ne plus copier `locales/translations.json` dans `__dist` (déjà intégré au script), après avoir vérifié qu'aucun code ne le charge.
   - Exclure `bibi-bookshelf/__samples` du build.
7. **Poids, A4-2 point 1 (MaterialIcons, 125 Kio).** Réduire la police aux icônes utilisées avec `pyftsubset` en gardant les ligatures, ou passer à des SVG. Recenser les icônes du SCSS **et** du JS. Vérifier ensuite visuellement chaque menu.
8. **CSP A2-3.** Retirer `blob:` de `script-src` et `data:` de `frame-src` dans `bibi/.htaccess`. Avant cela, vérifier dans le navigateur que des livres réels s'ouvrent, avec la CSP appliquée par le routeur local.
9. **Code mort (A5-2, partiel).** Supprimer `O.Cookies` dans `bibi.heart.js`, qui n'est jamais appelé et contient un `console.log`.
10. **HSTS et cookie `Secure` derrière un proxy (A2-3).** Vérifier en lecture seule avec `curl -I https://houss.in/bibi/` que `Strict-Transport-Security` est bien présent.

## 3. Écarté, avec la raison

### Nettoyage EPUB
- **A1-3, refuser tout le livre pour une image :** une image abîmée ne présente aucun danger quand elle est affichée comme image. Refuser le livre entier priverait le lecteur d'un livre lisible. Les faux fichiers image sont retirés, les vraies images trop grandes sont gardées sans être décodées, et les GIF restent tels quels pour garder leur animation.
- **A1-4, point 6, adresses externes dans `img src`, `poster` ou `fill="url()"` :** la CSP (`img-src 'self' data: blob:`) bloque déjà ces chargements, et DOMPurify passe en plus.
- **A1-5, liste blanche stricte et contrôle des signatures de fichier :** les polices obfusquées, qui sont légitimes, ont leurs 1 040 premiers octets brouillés. Ce contrôle rejetterait des livres corrects.
- **A1-6, point 3, construire le zip sans tout garder en mémoire :** ce serait une refonte. Un dépassement mémoire est déjà refusé avec un message clair. La limite GD est passée à 16 mégapixels.
- **A1-10, point 2, seuil de perte de texte :** détail mineur.
- **A1-10, point 4, MathML :** MathML est valide en HTML.
- **A1-10, point 5, refuser tout DOCTYPE avec sous-ensemble interne :** il est retiré avant l'analyse, donc sans effet. Les restes éventuels sont maintenant refusés.
- **A1-11, `&nbsp;` dans les sections CDATA et encodage inconnu :** effet minime.

### Serveur
- **A2-1, `SetHandler` / `RemoveHandler` :** si l'hébergeur n'autorise pas `FileInfo`, toute la bibliothèque tomberait en erreur 500. Le refus par nom (`FilesMatch`) fonctionne déjà sous PHP-FPM.
- **A2-4, conflit lors de la purge des couvertures :** sans conséquence, la vignette est recréée à la visite suivante.
- **A2-5, noms réservés de Windows :** le serveur tourne sous Linux.

### Lecteur et service worker
- **A3-4 :**
  - **`ignoreSearch` :** gardé. La règle est d'incrémenter `CACHE_NAME` en même temps que `?v=`, et elle est maintenant écrite en commentaire.
  - **`bibi-tts.js` dans `SHELL_ASSETS` :** 36 Kio téléchargés par tout le monde pour une fonction optionnelle. Il est déjà mis en cache dès sa première utilisation.
  - **`allSettled` :** si une seule ressource échoue sur un réseau instable, le service worker ne s'installerait jamais.
  - **Limite du cache des couvertures :** petit volume, vidé à chaque nouvelle version.
- **A3-5 :**
  - **Jeton d'import dans `sessionStorage` :** c'est une fonction voulue (ne pas ressaisir le jeton). La CSP limite le risque.
  - **`<style>` dans les EPUB ouverts localement :** il s'agit des propres fichiers du lecteur.

### Accessibilité, poids et vitesse
- **A4-1 :**
  - **Curseur et flèches au clavier :** les touches fléchées et le sommaire couvrent déjà ces fonctions, ce que demande le critère 2.1.1.
  - **Identifiant fixe de la fenêtre modale :** une seule fenêtre est ouverte à la fois.
- **A4-2 :**
  - **Traductions chargées langue par langue :** une requête de plus à chaque ouverture, pour un gain compressé faible.
  - **Remplacer JSZip dans `at-once` :** ce module n'est chargé qu'en solution de secours ; la refonte serait risquée.
- **A4-3 :**
  - **Délai de 1 234 ms sur mobile :** il vient du Bibi d'origine, sans doute pour laisser la fenêtre d'iOS se stabiliser. Je ne le retire pas sans test sur un vrai téléphone.
  - **`MutationObserver` sur `body` :** son déclenchement est regroupé toutes les 100 ms, son coût est négligeable.
  - **Minuteries de traduction (600 et 1 800 ms) :** elles fonctionnent.
- **A4-4, `toLowerCase` et le İ turc :** cas marginal.

### Qualité du code
- **A5-1 :**
  - **`FunctionsToBeCanceled` :** « corriger » ce code désactiverait les clics sur les flèches. La ligne morte est supprimée à la place.
  - **`Jo.encode` avec `/g` :** aucun code ne décode ces valeurs ; je ne le change pas.
  - **Limite de position dans `zip-reader` :** `DataView` lève déjà une exception si on lit au-delà.
- **A5-2 :**
  - **Fichier commun `bibi-common.php` :** ajouterait un fichier à déployer, pour un risque supérieur au bénéfice. Les écarts entre les deux scripts sont corrigés un par un.
  - **Suppression des restes IE, Zine et BackCompatKit :** compatibilité avec le Bibi d'origine et modification très large.

### Pistes générales de l'audit
- **Passer à esbuild :** chantier à part.
- **`git filter-repo` :** réécrit l'historique, donc destructif.
- **Compression deflate de 9 à 6 :** fichiers plus lourds pour les lecteurs, pour un import plus rapide qui n'est pas critique.
- **`index.json` dans `bookshelf.php` :** les métadonnées sont déjà en cache.
- **PHPStan, ESLint et Playwright + axe :** d'accord sur le principe, mais c'est un chantier à part.

## 4. Règles à respecter et tests à faire

**Règles**
- **`bibi.js` :** ne jamais lui ajouter `?v=`. La clé du stockage local (`O.Biscuits.LabelBase`) dépend de son adresse, et les lecteurs perdraient leur position de lecture.
- **À chaque modification de `bibi-enhancements.js` ou d'un script mis en cache :** incrémenter `?v=` dans `index.html` **et** `CACHE_NAME` dans `sw.js`.
- **`.bibi-secret.php` :** ne jamais l'afficher ni l'envoyer.
- **Commit, push et déploiement :** seulement sur ordre explicite, chacun séparément, après avoir sauvegardé la version en ligne.

**Tests**
- **PHP :** `C:\laragon\bin\php\php-8.3.37-Win32-vs16-x64\php.exe` avec `-d extension=gd -d extension=zip -d extension=fileinfo -d extension=mbstring`. Les deux fichiers PHP passent déjà la vérification de syntaxe (`php -l`).
- **Fichiers piégés :** dans `scratchpad\traps\out` (32 fichiers), envoyés par `traps\upload.py`. Les résultats de référence sont dans `scratchpad\phptest4\bibi-bookshelf`.
- **Changements de résultat attendus :**
  - t01-zipslip : refusé (400).
  - t20-dup : refusé (400).
  - t12e-spine-empty : refusé (422).
  - t21-drm : refusé (422).
  - t08-deep (6 000 niveaux) : toujours accepté.
  - Les autres fichiers doivent rester identiques, sauf ceux qui contiennent des commentaires CSS (désormais retirés) ou des points dans leur nom.
- **Livres réels :** `scratchpad\traps\real` (5 livres), à importer puis à ouvrir dans le navigateur.
- **À vérifier dans le navigateur :**
  - Un livre avec une image dans le sommaire de lecture et un titre contenant `&lt;`.
  - Une police `woff2`.
  - La bibliothèque au clavier (Tab), en mode sombre.
  - L'enchaînement recherche puis lecture à voix haute.
  - La migration des cookies (aucun cookie `bibi_progress_*` restant sur `/`).
