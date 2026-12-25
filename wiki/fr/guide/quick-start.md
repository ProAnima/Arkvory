---
title: Démarrage rapide
---

# Démarrage rapide

Cette page montre le chemin le plus court pour passer de rien à un serveur Arkvory en marche avec un fichier téléversé. Choisissez une méthode d’installation à l’étape 1, puis suivez les autres étapes dans l’ordre.

Téléchargez les programmes d’installation uniquement depuis la [page des versions](https://github.com/ProAnima/Arkvory/releases) du projet, et comparez leur SHA-256 avec `native-win32.json` ou `native-linux.json` de la même version. Les programmes d’installation et les paquets ne sont pas signés avec un certificat d’éditeur.

## Étape 1. Installer le serveur {#step-1-install-the-server}

### Windows {#windows}

Il vous faut Windows 10 version 1809 ou ultérieure, ou Windows Server 2019 ou ultérieur, en x64, ainsi que des droits d’administrateur. Aucun accès à internet n’est nécessaire.

1. Exécutez `Arkvory-Setup-x64.exe`. Windows SmartScreen peut avertir d’un éditeur inconnu.
2. Cliquez sur **Installer** et confirmez l’invite d’administrateur. En installant, vous acceptez les conditions de licence.
3. Une fois l’installation terminée, cliquez sur **Lancer Arkvory**. La console s’ouvre sur le formulaire du propriétaire, avec un code d’installation à usage unique déjà rempli.
4. Saisissez un nom et un mot de passe d’au moins 10 caractères, puis sélectionnez [[ui:welcomeCreate]]. C’est le premier compte administrateur : vous pouvez donc ignorer l’étape 3 ci-dessous.

Le programme d’installation place le programme dans `C:\Program Files\Arkvory` et les données dans `C:\ProgramData\ProAnima\Arkvory`. Il crée quatre services Windows : `Arkvorydatabase`, `Arkvoryapi`, `Arkvoryworker` et `Arkvorybackup`. Ils s’exécutent sans utilisateur connecté. Voir [Windows](../install/windows).

### Linux {#linux}

Utilisez le paquet correspondant à votre distribution. Le gestionnaire de paquets installe aussi le serveur PostgreSQL (les versions 16 à 19 sont prises en charge).

```bash
# Debian, Ubuntu
sudo apt install ./Arkvory-amd64.deb

# Fedora, distributions compatibles RHEL
sudo dnf install ./Arkvory-x86_64.rpm
```

La racine d’installation est `/opt/proanima-arkvory`. Le paquet crée les services systemd `arkvory-database`, `arkvory-api`, `arkvory-worker` et `arkvory-backup`. Vérifiez-les :

```bash
systemctl status arkvory-api arkvory-worker arkvory-backup
```

Voir [Linux](../install/linux).

### Docker Compose {#docker-compose}

Il vous faut Docker avec Compose. Sous Windows, utilisez Docker Desktop avec des conteneurs Linux. Le script télécharge Node.js et la version publiée : il a donc besoin d’un accès à internet.

Téléchargez `install.sh` ou `install.ps1` depuis la version publiée et lisez-le avant de l’exécuter.

```bash
sudo bash ./install.sh --mode compose
```

Sous Windows, exécutez PowerShell avec le même utilisateur que Docker Desktop, sans droits d’administrateur :

```powershell
.\install.ps1 -Mode compose
```

La racine d’installation est `/opt/proanima-arkvory` sous Linux et `C:\ProgramData\ProAnima\Arkvory` sous Windows. La pile contient l’API, le processus de traitement, l’agent de sauvegarde et PostgreSQL 18. Voir [Docker](../install/docker).

## Étape 2. Ouvrir la console {#step-2-open-the-console}

Ouvrez `http://127.0.0.1:8080/console/` dans un navigateur sur le serveur.

Au départ, le serveur n’écoute que sur l’adresse locale `127.0.0.1`. Pour ouvrir la console depuis votre propre ordinateur, redirigez le port par SSH :

```bash
ssh -L 8080:127.0.0.1:8080 admin@arkvory.example
```

Ouvrez ensuite `http://127.0.0.1:8080/console/` sur votre ordinateur. Pour donner accès à d’autres machines, configurez d’abord [HTTPS](../install/https).

## Étape 3. Créer le propriétaire {#step-3-create-the-owner}

Ignorez cette étape si vous avez créé le propriétaire juste après `Arkvory-Setup-x64.exe`. Sinon, ouvrez **Arkvory** dans le menu Démarrer dans les 24 heures : le formulaire contient encore le code d’installation.

Pour une installation par script Windows PowerShell, sous Linux ou avec Docker, ou si ce code a expiré, créez le premier compte avec un **code d’installation** à usage unique. Obtenez-le sur le serveur en tant qu’administrateur :

```bash
sudo arkvory owner-code --root /opt/proanima-arkvory
```

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory
```

La commande affiche le code et une adresse de la console qui le contient déjà. Le code est valable 24 heures, une seule fois, et seulement tant que l’installation n’a aucun compte.

1. Ouvrez l’adresse affichée, ou ouvrez [[ui:navStart]] dans la console et développez [[ui:welcomeOwner]].
2. Saisissez le code dans [[ui:welcomeSetupCode]] si le champ est vide.
3. Saisissez le nom du propriétaire et un mot de passe d’au moins 10 caractères, puis sélectionnez [[ui:welcomeCreate]]. La console vous connecte en tant que propriétaire.

La commande lit la **clé de récupération** dans `config/bootstrap-token.txt`, dans la racine d’installation. Gardez ce fichier secret et ne le supprimez pas : les outils d’installation et de mise à jour l’utilisent, et vous ne saisissez jamais la clé dans le navigateur. Voir [Sécurité](../operate/security).

Le propriétaire est un administrateur et peut écrire dans le dépôt `releases`. Pour créer un autre dépôt, ouvrez [[ui:administration]] et sélectionnez [[ui:accessManage]] sur la ligne du groupe `arkvory-owners`. Sous [[ui:grants]], saisissez un nouveau nom, par exemple `builds`, choisissez [[ui:write]] et sélectionnez [[ui:saveGrant]]. Un nom de dépôt se compose de lettres latines minuscules, de chiffres, de `-` et de `_`, et compte 64 caractères au plus.

## Étape 4. Créer une clé pour vos outils {#step-4-create-a-key-for-your-tools}

Les scripts et le client en ligne de commande ont besoin d’une clé. Pour un premier essai, utilisez un jeton d’accès personnel :

1. Ouvrez le menu qui porte votre nom, en bas de la barre latérale, sélectionnez [[ui:accountOpen]] et allez à [[ui:personalAccessTokens]].
2. Renseignez le champ [[ui:tokenName]], réglez [[ui:tokenScope]] sur [[ui:tokenScopeReadWrite]] et sélectionnez [[ui:generateToken]].
3. Copiez le jeton. Il n’est affiché qu’une seule fois.
4. Enregistrez-le dans un fichier que vous seul pouvez lire, par exemple `~/.arkvory/key`.

Pour le CI/CD et les agents de déploiement, créez plutôt un compte de service avec sa propre clé. Voir [Comptes et accès](../use/accounts).

## Étape 5. Téléverser et télécharger avec curl {#step-5-upload-and-download-with-curl}

Un chemin de fichier dans un dépôt fonctionne comme un fichier sur un serveur web. `PUT` stocke une nouvelle version du chemin, et `GET` renvoie la version actuelle.

```bash
export ARKVORY_KEY="$(cat ~/.arkvory/key)"

# Téléversement
curl -T ./Setup.exe -H "Authorization: Bearer $ARKVORY_KEY" \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe

# Téléchargement
curl -fL -H "Authorization: Bearer $ARKVORY_KEY" -o Setup-copy.exe \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe
```

Le téléversement renvoie du JSON de ce type :

```json
{
  "path": "builds/game/1.0/Setup.exe",
  "revision": 1,
  "created": true,
  "artifact": { "id": "…", "size": "1048576", "sha256": "…" }
}
```

Si vous téléversez de nouveau les mêmes octets, la réponse est `200` avec `"created": false`, et aucune nouvelle version n’est créée. Un nouveau fichier reçoit le statut `201`.

Dans PowerShell :

```powershell
$headers = @{ Authorization = "Bearer $env:ARKVORY_KEY" }
$url = 'http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe'
Invoke-WebRequest -Method Put -InFile .\Setup.exe -Headers $headers -Uri $url
Invoke-WebRequest -Headers $headers -Uri $url -OutFile .\Setup-copy.exe
```

Une requête `PUT` doit se terminer en moins de 30 minutes. Pour de très gros fichiers ou des réseaux lents, utilisez le client en ligne de commande : il téléverse par parties et reprend après un échec. Voir [Fichiers bruts](../protocols/raw-files).

## Étape 6. Utiliser le client en ligne de commande {#step-6-use-the-command-line-client}

Installez `arkvoryctl` sur votre propre ordinateur : `Arkvory-CLI-Setup-x64.exe` sous Windows, `Arkvory-CLI-amd64.deb` ou `Arkvory-CLI-x86_64.rpm` sous Linux. Sur une machine de CI dotée de Node.js 24, `arkvoryctl.mjs` fonctionne aussi.

```bash
arkvoryctl profile add local --server http://127.0.0.1:8080 --token-file ~/.arkvory/key
arkvoryctl doctor
arkvoryctl put ./Setup.exe builds/game/1.0/Setup.exe
arkvoryctl get builds/game/1.0/Setup.exe ./Setup-copy.exe
```

Le profil utilise le dépôt `releases`, sauf si vous ajoutez `--repository`. Si un transfert s’interrompt, relancez la même commande : il reprend là où il s’est arrêté et vérifie le SHA-256 à la fin. Le client n’accepte HTTP simple que pour l’ordinateur local ; utilisez HTTPS pour un serveur distant. Voir [Client en ligne de commande](../protocols/cli).

## Pour continuer {#next-steps}

- [Concepts](./concepts) : dépôts, artefacts, étapes et clés.
- [HTTPS](../install/https) : ouvrir le serveur à d’autres machines en toute sécurité.
- [Sauvegardes](../operate/backups) : connecter un stockage des sauvegardes avant de stocker des données importantes.
- [Paquets](../use/packages) et [Promotion](../use/promotion) : des builds versionnés pour le déploiement.
- [La console web](./console) : visite de toutes les sections.
