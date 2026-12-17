# Vente au poids avec SmartPrint

## Mise en service

1. Sur une base de test, appliquer la migration dbmate `express-pos/db/migrations/20261217220000_weighted_products.sql` avec la procédure normale du projet. Elle ajoute `products.sale_unit`, puis le poids et le tarif sur les lignes et archives. Les produits existants restent vendus à l’unité. Déployer l’API avant le front. Le retour arrière SQL supprime les colonnes de pesée.
2. Sur le PC Windows relié à la balance, ouvrir **SmartPrint → Balance**. Activer le port COM de la balance. Tester le débit indiqué sur l’appareil, avec 9 600 bauds et 8N1 comme point de départ. Le port doit être libre. Ne pas sélectionner le port d’un TPE ou d’une imprimante.
3. Vérifier la mesure à vide, avec une charge connue puis après retrait. Le lecteur accepte les lignes ASCII terminées par CR ou LF du type `ST,NT,+ 0.350kg` ou `US,GS,+ 350g`. ST signifie stable, US instable, NT net et GS brut. Si un emballage est utilisé, faire la tare sur la balance et vérifier que le poids envoyé correspond au poids net à vendre. Une trame illisible ou absente exige de vérifier le protocole exact avec le fabricant. SmartPrint n’envoie aucune commande de pesée.
4. Afficher la clé d’appairage dans SmartPrint. Sur le navigateur de chaque caisse, se connecter comme administrateur puis ouvrir **Réglages → Balance RS232 → Associer une balance**. Indiquer l’IP du PC SmartPrint ou `127.0.0.1` sur ce PC. Copier la clé et choisir **Enregistrer et tester**. Autoriser l’accès au réseau local si le navigateur le demande. Utiliser Chrome sur ordinateur et SmartEat en HTTPS ou en développement sur localhost. Ne pas exposer le port 8989 sur Internet.
5. Dans **Produits**, choisir **Au poids (kg)** et saisir le **prix TTC au kilo**. Les options de personnalisation et le stock à l’unité sont incompatibles avec ce mode. Les produits au poids sont réservés aux administrateurs et aux caissiers autorisés, au comptoir ou à table.

## Contrôle en caisse

Pour un produit à 20,00 €/kg, vérifier que 350 g donnent 7,00 €. Une pesée validée représente une ligne. Ajouter deux fois 350 g doit créer deux lignes à 7,00 €. Vérifier le détail, le ticket et l’archive. Avant validation, retirer le produit, débrancher le câble ou présenter une charge instable pour vérifier le blocage. Une commande qui contient une pesée ne peut pas être modifiée après enregistrement.

## Échanges et limites

SmartEat ouvre `ws://<IP>:8989/ws` uniquement pendant la pesée ou le test. La clé HMAC non exportable est enregistrée dans IndexedDB sur ce navigateur, par établissement. Après changement de clé dans SmartPrint, refaire l’appairage. L’authentification et la signature des mesures ne chiffrent pas le trafic du réseau local. Le navigateur vérifie la signature, le numéro de séquence et l’âge de la dernière mesure reçue. Le bouton exige un poids stable et positif de 1 à 15 000 g reçu depuis moins de 2,5 s.

Le serveur reçoit `quantity: 1` et `weight_grams`, contrôle les droits, le produit et les bornes, puis recalcule le prix au centime à partir du catalogue. Il ne dispose pas de la clé de la balance et ne peut pas attester à lui seul l’origine physique de la mesure. La compatibilité de la DPCR et l’utilisation du dispositif pour la facturation doivent être vérifiées sur place avec le fournisseur.

## Test automatique

Depuis `pos-app`, avec Node 22 et les dépendances des deux projets installées, définir `SMARTPRINT_ROOT` sur le chemin du dépôt SmartPrint. Exécuter `node --test test/scale-connection.test.js test/scale-loopback.test.js`. Le second test lance l’agent sur la boucle locale avec un port COM simulé. Il reste ignoré si le chemin est absent.
