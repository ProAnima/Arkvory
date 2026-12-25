---
title: La console web
---

# La console web

La console web est l’interface d’Arkvory dans le navigateur. Elle fait partie du serveur : vous ne l’installez pas séparément. Ouvrez `/console/` sur l’adresse de votre serveur, par exemple `http://127.0.0.1:8080/console/` sur le serveur lui-même, ou `https://arkvory.example/console/` une fois [HTTPS](../install/https) configuré.

La console utilise la même API HTTP que le [client en ligne de commande](../protocols/cli) et le [SDK](../protocols/sdk). Le serveur vérifie chaque requête. Lorsqu’un bouton est masqué, cela signifie seulement que votre compte ou votre clé ne peut pas effectuer cette opération.

## Disposition {#layout}

La barre latérale liste les sections. Une section de plusieurs pages les présente sous forme d’onglets, sous le titre. Sur un écran étroit, le bouton [[ui:navigationMenu]] ouvre les sections.

| Section              | Pages                                                                          |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

Les pages de fichiers portent sur un seul dépôt. Choisissez-le dans la liste [[ui:repository]], à côté des onglets : la page ouverte affiche alors l’autre dépôt. Le bouton [[ui:uploadFile]] se trouve en haut de ces pages.

[[ui:paletteOpen]], ou Ctrl+K (Cmd+K sur un Mac), ouvre une page, lance une action ou trouve un fichier par son nom.

Votre nom, en bas de la barre latérale, ouvre un menu : [[ui:accountOpen]], [[ui:settingsConsole]], l’apparence, la langue, [[ui:tourStart]], [[ui:reportOpen]] et [[ui:signOut]]. Sur un téléphone, ce menu se trouve dans la barre supérieure.

Chaque page a sa propre adresse, comme `#/catalog`, `#/packages` ou `#/backups`. Un artefact ouvert a l’adresse `#/artifact/<repository>/<id>`. Vous pouvez mettre ces adresses en favori et les envoyer à d’autres personnes. L’adresse ne contient jamais de mot de passe, de clé ni de texte de recherche. Si vous ouvrez un lien avant de vous connecter, la console l’ouvre après votre connexion.

Vous ne voyez que les pages que votre compte ou votre clé peut utiliser :

| Page                                                                                | Qui la voit                                                                  |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | Les administrateurs                                                          |
| [[ui:backups]]                                                                      | Les administrateurs et la clé de récupération                                |
| [[ui:services]]                                                                     | La clé de récupération, et les clés d’opérateur disposant de droits délégués |
| [[ui:cluster]]                                                                      | Les administrateurs d’un [cluster](../operate/cluster)                       |

Un point à côté de [[ui:sectionServer]] signale que quelque chose y demande votre attention, par exemple une nouvelle version.

## Connexion {#signing-in}

Avant la connexion, la console n’affiche que la carte de connexion. Les deux pages de la section [[ui:sectionHelp]] sont accessibles sans compte.

1. Renseignez [[ui:accountName]] et [[ui:password]].
2. Sélectionnez [[ui:signIn]]. Une session dure 12 heures.
3. La console ouvre les fichiers du premier dépôt que vous pouvez lire.

Pour vous connecter avec une clé plutôt qu’avec un mot de passe, ouvrez [[ui:keySignIn]], collez la clé et sélectionnez [[ui:connect]]. La clé reste dans la mémoire de cet onglet du navigateur. La console ne l’enregistre jamais.

[[ui:signUp]] n’apparaît que si l’administrateur autorise l’inscription libre. [[ui:signOut]], dans le menu de votre compte, met fin à la session.

Pour changer votre mot de passe ou créer un jeton d’accès personnel, ouvrez [[ui:accountOpen]] dans le même menu. Un jeton d’accès personnel est une clé pour vos propres outils. Voir [Comptes et accès](../use/accounts).

### Le premier propriétaire {#the-first-owner}

Une nouvelle installation n’a aucun compte. Le programme d’installation graphique Windows `Arkvory-Setup-x64.exe` émet lui-même le code d’installation et ouvre la console avec, vous commencez donc à l’étape 3. Avec le script Windows PowerShell, Linux ou Docker, suivez toutes les étapes :

1. Sur le serveur, exécutez `arkvory owner-code` en tant qu’administrateur. La commande affiche un code d’installation à usage unique et une adresse de la console qui le contient déjà.
2. Ouvrez l’adresse, ou ouvrez [[ui:navStart]], développez [[ui:welcomeOwner]] et saisissez le code dans [[ui:welcomeSetupCode]].
3. Saisissez un nom et un mot de passe d’au moins 10 caractères, puis sélectionnez [[ui:welcomeCreate]]. La console vous connecte.

Un code est valable 24 heures et une seule fois ; un nouveau code remplace le précédent. Le formulaire ne fonctionne que tant qu’il n’existe aucun compte. Vous ne saisissez jamais la clé de récupération dans le navigateur. Le propriétaire est un administrateur. Il obtient aussi l’accès en écriture au dépôt `releases` par l’intermédiaire du groupe `arkvory-owners`.

## Fichiers {#library}

### Tous les fichiers {#artifacts}

La page [[ui:catalog]] liste les fichiers publiés du dépôt. Recherchez par nom ou par valeur de métadonnée. [[ui:filters]] permet d’ajouter une étiquette, ainsi qu’une clé et une valeur exactes. Chaque ligne indique le nom, la taille, l’heure de publication, les étapes et les étiquettes. Sélectionnez le nom d’un fichier pour en voir les détails, ou [[ui:download]] pour l’enregistrer. [[ui:more]] affiche la page suivante.

### Paquets {#packages}

[[ui:packages]] liste les versions UPack enregistrées. Saisissez le [[ui:packageName]] exact, ou ouvrez [[ui:filters]] pour choisir [[ui:packageGroup]], [[ui:sortBy]] et [[ui:groupBy]]. La liste change aussitôt. La colonne des étapes indique où chaque version est promue. Voir [Paquets](../use/packages).

### Historique des fichiers {#file-history}

Un chemin de fichier, tel que `builds/game/1.4/GameSetup.exe`, peut pointer plusieurs fois vers un nouveau contenu. Chaque modification est une nouvelle version. Dans [[ui:history]], sélectionnez un fichier dans la liste, ou saisissez son chemin et sélectionnez [[ui:historyLoad]]. Vous voyez chaque version avec son auteur et son heure. Vous pouvez ouvrir n’importe quelle version pour télécharger son contenu d’origine. Restaurer une ancienne version crée une nouvelle version ; rien n’est supprimé. Voir [Fichiers et chemins](../use/files).

### Détails d’un artefact {#artifact-details}

La page d’un fichier commence par son nom, [[ui:download]] et [[ui:downloadLink]], qui crée un lien valable une heure sans clé. En dessous se trouvent :

- **Résumé** : [[ui:summarySize]], [[ui:summaryCreated]] et [[ui:summaryHash]] avec un bouton [[ui:copyHash]].
- [[ui:stagesTitle]] : [[ui:stageAdd]] marque l’artefact avec une étape, par exemple `qa` ou `release`. [[ui:promoteTitle]] le publie dans un autre dépôt. Voir [Promotion](../use/promotion).
- **Propriétés** : [[ui:labels]], [[ui:collections]] et [[ui:metadataFields]]. Sélectionnez [[ui:save]] pour les enregistrer. Le fichier lui-même ne change pas.
- [[ui:attachmentsTitle]] : [[ui:attachmentAdd]] associe à ce build un manifeste, un SBOM, une signature, un rapport ou un autre fichier. [[ui:attachmentHistory]] affiche les ensembles précédents.
- [[ui:settingsAdvanced]] : [[ui:register]] indexe une archive UPack, [[ui:assign]] fait de cet artefact le contenu actuel d’un chemin de fichier. L’ID de l’artefact s’y trouve aussi.
- [[ui:deletionTitle]] : [[ui:deletionInspect]] montre ce qui utilise encore l’artefact. Pour le supprimer, collez l’ID de l’artefact et sélectionnez [[ui:deletionSubmit]]. La suppression nécessite une clé de service autorisée à effectuer `artifact.delete` ; une connexion par mot de passe, un jeton personnel et la clé de récupération ne permettent pas de supprimer.

## Transferts {#transfers}

### Téléversement {#upload}

Dans [[ui:upload]], déposez un fichier ou choisissez-le. Vous pouvez aussi le déposer sur toute autre page de la console : il va dans le dépôt choisi et cette page s’ouvre d’elle-même. Le téléversement commence aussitôt : la console calcule le SHA-256 du fichier, puis l’envoie par parties. Un fichier UPack est enregistré automatiquement comme paquet. Les fichiers terminés figurent dans la liste en dessous ; sélectionnez un nom pour ouvrir le fichier. Vous pouvez choisir plusieurs fichiers à la fois : ils sont téléversés l’un après l’autre. Si vous ne pouvez que lire le dépôt, la page l’indique et ne propose pas de téléversement. Un fichier ajouté pendant la pause d’un autre part en premier ; celui en pause attend [[ui:uploadContinue]].

[[ui:pause]] interrompt le transfert et conserve les parties déjà téléversées, [[ui:uploadContinue]] envoie le reste. Pour reprendre plus tard, conservez l’[[ui:uploadId]] : saisissez-le sous [[ui:resumeTitle]], puis choisissez le même fichier. Le navigateur vous avertit avant que vous quittiez la page pendant un téléversement. Voir [Transferts](../use/transfers).

### Téléchargements {#downloads}

[[ui:downloads]] est une file des fichiers que vous téléchargez depuis la console. La console vérifie le SHA-256 de chaque fichier avant d’enregistrer le fichier final.

- [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]] et [[ui:downloadsClearFinished]] pilotent l’ensemble de la file.
- [[ui:downloadSettings]] définit [[ui:downloadConcurrency]] (de 1 à 8), [[ui:downloadInterval]] et [[ui:downloadWait]]. Au même endroit, [[ui:downloadsHold]] fait attendre les nouveaux téléchargements avant que la file ne contienne quoi que ce soit.
- Après un rechargement de la page, reconnectez-vous et ouvrez cette page : la file revient d’elle-même. Reprenez ensuite chaque fichier et choisissez où l’enregistrer.

Les gros téléchargements nécessitent Chrome ou Edge sur une adresse sécurisée (HTTPS ou l’ordinateur local). Les données temporaires restent dans le stockage privé du navigateur.

## Dépôts, accès et serveur {#resources}

### Utilisateurs et accès {#users-and-access}

Les administrateurs gèrent les personnes dans [[ui:administration]]. [[ui:createUser]] demande un nom, un mot de passe et l’accès : lecture ou écriture pour un dépôt, un groupe, ou des droits d’administrateur. Cela suffit pour que la personne commence à travailler. [[ui:accessManage]], sur la ligne d’une personne ou d’un groupe, ouvre une seule fenêtre qui réunit tout ce qui s’y rapporte : groupes ou membres, accès aux dépôts, nouveau mot de passe, [[ui:disableUser]].

Un dépôt ne se crée pas séparément : il existe dès qu’un groupe ou une politique de service le nomme. Voir [Comptes et accès](../use/accounts).

### Dépôts {#repositories}

[[ui:repositories]] affiche les dépôts que vous pouvez voir, avec [[ui:repositoryRights]]. Le nom d’un dépôt ouvre ses fichiers. Chaque ligne propose [[ui:repositoryStorage]] (quota, nettoyage automatique et nettoyage physique, sous la liste ; nécessite une clé de service avec les actions `storage.read` ou `storage.manage`) et, pour les administrateurs, [[ui:repositoryAccess]]. Un dépôt en miroir affiche le badge [[ui:mirrorBadge]]. Voir [Dépôts](../use/repositories) et [Stockage](../operate/storage).

### Clés de service {#service-access}

La page [[ui:services]] réunit les comptes des outils et des systèmes de CI. Pour voir cette page, connectez-vous avec la clé de récupération ou avec une clé d’opérateur. Sélectionnez [[ui:serviceCreate]], saisissez un nom, puis choisissez le dépôt et ses autorisations : [[ui:bindingRead]] et [[ui:bindingPublish]] remplissent des jeux types.

Le nouveau compte s’ouvre avec le formulaire de sa première clé. Sélectionnez [[ui:keyIssue]]. Le secret n’est affiché qu’une seule fois : copiez-le, confirmez [[ui:keySaved]] et sélectionnez [[ui:keyActivate]]. Une clé qui n’est pas activée expire au bout de 15 minutes. Utilisez [[ui:keyRotate]] pour remplacer une clé et [[ui:keyRevoke]] pour la révoquer. [[ui:delegations]] permet au propriétaire de donner à un opérateur des droits d’administration limités.

### Mises à jour {#updates}

La page [[ui:updates]] indique d’abord si une nouvelle version est prête. Sélectionnez [[ui:updateCheck]] ou [[ui:updateInstall]]. Sous [[ui:updateSettings]], activez [[ui:updateAutomatic]] et choisissez [[ui:updateHour]]. Voir [Mises à jour](../install/updates).

### Sauvegardes {#backups}

La page [[ui:backups]] indique d’abord si les sauvegardes sont saines, puis affiche la dernière sauvegarde, la prochaine exécution, l’agent de sauvegarde et le stockage des sauvegardes. Chaque avertissement indique l’étape suivante ; [[ui:backupScheduleOn]] active le plan quotidien en un clic. Sélectionnez [[ui:backupRun]] pour lancer une sauvegarde. [[ui:backupPoints]] liste les points de restauration ; vous pouvez vérifier chaque octet d’un point ou l’épingler. [[ui:backupPlan]] définit l’heure quotidienne, le fuseau horaire et le nombre de points à conserver. La restauration est une commande à exécuter sur le serveur. Voir [Sauvegardes](../operate/backups).

### Premiers pas et référence de l’API {#getting-started-and-api-reference}

[[ui:navStart]] présente ce qu’il faut faire en premier sur un nouveau serveur. [[ui:help]] liste des exemples de commandes. En dessous figurent, par groupes, les opérations d’API que votre compte ou votre clé actuel peut appeler ; [[ui:helpLoad]] les relit.

## Commentaires {#feedback}

Une fois connecté, [[ui:reportOpen]] envoie un message à ProAnima Studio par l’intermédiaire du hub. Vous pouvez ajouter jusqu’à 6 images et une adresse e-mail pour recevoir une réponse. Les administrateurs peuvent joindre le journal du serveur. Sélectionnez [[ui:reportShow]] pour voir exactement ce qui est envoyé.

## Apparence et langue {#appearance-and-language}

[[ui:theme]] propose trois options : [[ui:system]], [[ui:light]] et [[ui:dark]]. [[ui:language]] commence par [[ui:languageSystem]], le choix par défaut : la console suit les langues du navigateur et se rabat sur l’anglais. Viennent ensuite toutes les langues de la console, chacune sous son propre nom : Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी et العربية. La page change aussitôt, sans rechargement et sans perdre ce que vous avez saisi ; en arabe, elle se lit de droite à gauche. [[ui:helpDocs]] dans [[ui:help]] ouvre cette documentation dans la langue de la console. Le navigateur n’enregistre que le thème et la langue, rien sur votre compte ni sur vos dépôts.

La page [[ui:settingsConsole]] s’ouvre avec Ctrl+, ou Cmd+, et range ces réglages dans le même ordre que les autres produits ProAnima : [[ui:settingsGeneral]] (langue), [[ui:settingsAppearance]] (thème), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]] et [[ui:settingsAbout]]. Une modification s’applique aussitôt. Les administrateurs y voient aussi des liens vers les pages de la licence, des mises à jour et des statistiques. [[ui:settingsReset]] rend à la langue et au thème de ce navigateur leurs valeurs par défaut. [[ui:settingsAbout]] montre la version aux administrateurs et renvoie vers le site du produit, les notes de version, les licences tierces, les informations juridiques et la confidentialité ; [[ui:aboutCopy]] copie ce dont un message de retour a besoin.

## Visites guidées {#guided-tours}

Après la première connexion, une courte visite parcourt les parties principales de la fenêtre : les sections, la liste des dépôts, la recherche rapide, les paramètres et le menu de votre compte. Chaque écran clé (artefacts, paquets, détails d’un artefact, envoi, téléchargements, utilisateurs et accès, sites, sauvegardes, modules et paramètres) montre sa propre visite la première fois que vous l’ouvrez. [[ui:tourSkip]] est toujours visible ; [[ui:tourSkip]], Échap et [[ui:tourDone]] terminent une visite, qui ne s’ouvre plus d’elle-même. [[ui:tourStart]] dans le menu de votre compte montre à tout moment la visite de l’écran affiché. Dans [[ui:settingsConsole]] › [[ui:settingsGeneral]], désactivez [[ui:settingsTours]] ou choisissez [[ui:tourRestart]] ; [[ui:settingsReset]] réactive aussi les visites. Le navigateur ne garde que la liste des visites terminées.

## Arkvory Pro {#arkvory-pro}

[[ui:proOpen]] dans [[ui:modules]] et dans [[ui:settingsConsole]] › [[ui:settingsAccount]] montre ce qu’ajoutent les modules payants : déduplication et transferts delta ; sans licence, les données restent lisibles. La console ne vend pas Pro : la même fenêtre permet d’écrire à ProAnima Studio, et [[ui:licenceHaveKey]] montre la commande qui active une clé sur le serveur. Voir [Licences](../operate/licenses).

## Pages associées {#related-pages}

- [Démarrage rapide](./quick-start)
- [Concepts](./concepts)
- [Comptes et accès](../use/accounts)
- [Dépannage](../operate/troubleshooting)
