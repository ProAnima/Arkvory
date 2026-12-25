---
title: Die Webkonsole
---

# Die Webkonsole

Die Webkonsole ist die Browseroberfläche von Arkvory. Sie ist Teil des Servers, Sie installieren sie also nicht separat. Öffnen Sie `/console/` unter Ihrer Serveradresse, zum Beispiel `http://127.0.0.1:8080/console/` auf dem Server selbst oder `https://arkvory.example/console/`, nachdem Sie [HTTPS](../install/https) eingerichtet haben.

Die Konsole verwendet dieselbe HTTP-API wie der [Kommandozeilen-Client](../protocols/cli) und das [SDK](../protocols/sdk). Der Server prüft jede Anfrage. Ist eine Schaltfläche ausgeblendet, bedeutet das nur, dass Ihr Konto oder Ihr Schlüssel diesen Vorgang nicht verwenden kann.

## Aufbau {#layout}

Die Seitenleiste listet die Bereiche auf. Hat ein Bereich mehrere Seiten, erscheinen sie als Tabs unter dem Titel. Auf einem schmalen Bildschirm öffnen Sie die Bereiche mit der Schaltfläche [[ui:navigationMenu]].

| Bereich              | Seiten                                                                         |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

Die Seiten mit Dateien arbeiten mit einem Repository. Wählen Sie es in der Liste [[ui:repository]] neben den Tabs: Die geöffnete Seite zeigt dann das andere Repository. Die Schaltfläche [[ui:uploadFile]] befindet sich oben auf diesen Seiten.

[[ui:paletteOpen]] oder Strg+K (Cmd+K auf einem Mac) öffnet eine Seite, startet eine Aktion oder findet eine Datei nach ihrem Namen.

Ihr Name unten in der Seitenleiste öffnet ein Menü: [[ui:accountOpen]], [[ui:settingsConsole]], die Darstellung, die Sprache, [[ui:tourStart]], [[ui:reportOpen]] und [[ui:signOut]]. Auf einem Telefon befindet sich dieses Menü in der oberen Leiste.

Jede Seite hat eine eigene Adresse, zum Beispiel `#/catalog`, `#/packages` oder `#/backups`. Ein geöffnetes Artefakt hat die Adresse `#/artifact/<repository>/<id>`. Sie können diese Adressen als Lesezeichen speichern und an andere weitergeben. Die Adresse enthält nie ein Passwort, einen Schlüssel oder einen Suchtext. Öffnen Sie einen Link, bevor Sie angemeldet sind, öffnet die Konsole ihn nach der Anmeldung.

Sie sehen nur die Seiten, die Ihr Konto oder Ihr Schlüssel verwenden kann:

| Seite                                                                               | Wer sie sieht                                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | Administratoren                                                                |
| [[ui:backups]]                                                                      | Administratoren und der Wiederherstellungsschlüssel                            |
| [[ui:services]]                                                                     | Der Wiederherstellungsschlüssel und Operator-Schlüssel mit delegierten Rechten |
| [[ui:cluster]]                                                                      | Administratoren eines [Clusters](../operate/cluster)                           |

Ein Punkt neben [[ui:sectionServer]] bedeutet, dass dort etwas Ihre Aufmerksamkeit braucht, zum Beispiel eine neue Version.

## Anmelden {#signing-in}

Vor der Anmeldung zeigt die Konsole nur die Anmeldekarte. Die beiden Seiten des Bereichs [[ui:sectionHelp]] sind auch ohne Konto zugänglich.

1. Füllen Sie die Felder [[ui:accountName]] und [[ui:password]] aus.
2. Wählen Sie [[ui:signIn]]. Eine Sitzung dauert 12 Stunden.
3. Die Konsole öffnet die Dateien des ersten Repositorys, das Sie lesen dürfen.

Um sich statt mit einem Passwort mit einem Schlüssel zu verbinden, öffnen Sie [[ui:keySignIn]], fügen Sie den Schlüssel ein und wählen Sie [[ui:connect]]. Der Schlüssel bleibt im Speicher dieses Browser-Tabs. Die Konsole speichert ihn nie.

Die Schaltfläche [[ui:signUp]] erscheint nur, wenn der Administrator die Selbstregistrierung erlaubt. [[ui:signOut]] im Menü Ihres Kontos beendet die Sitzung.

Um Ihr Passwort zu ändern oder ein persönliches Zugriffstoken zu erstellen, öffnen Sie im selben Menü [[ui:accountOpen]]. Ein persönliches Zugriffstoken ist ein Schlüssel für Ihre eigenen Tools. Siehe [Konten und Zugriff](../use/accounts).

### Der erste Besitzer {#the-first-owner}

Eine neue Installation hat keine Konten. Der grafische Windows-Installer `Arkvory-Setup-x64.exe` stellt den Einrichtungscode selbst aus und öffnet die Konsole damit, Sie beginnen also bei Schritt 3. Beim PowerShell-Skript für Windows, unter Linux oder mit Docker führen Sie alle Schritte aus:

1. Führen Sie auf dem Server `arkvory owner-code` als Administrator aus. Der Befehl gibt einen einmaligen Einrichtungscode und eine Konsolenadresse aus, die ihn bereits enthält.
2. Öffnen Sie die Adresse, oder öffnen Sie [[ui:navStart]], erweitern Sie [[ui:welcomeOwner]] und geben Sie den Code in [[ui:welcomeSetupCode]] ein.
3. Geben Sie einen Namen und ein Passwort mit mindestens 10 Zeichen ein und wählen Sie dann [[ui:welcomeCreate]]. Die Konsole meldet Sie an.

Ein Code gilt 24 Stunden und nur einmal; ein neuer Code ersetzt den vorherigen. Das Formular funktioniert nur, solange es keine Konten gibt. Den Wiederherstellungsschlüssel geben Sie nie im Browser ein. Der Besitzer ist ein Administrator. Außerdem erhält der Besitzer über die Gruppe `arkvory-owners` Schreibzugriff auf das Repository `releases`.

## Dateien {#library}

### Alle Dateien {#artifacts}

Die Seite [[ui:catalog]] listet die veröffentlichten Dateien des Repositorys auf. Suchen Sie nach dem Namen oder nach einem Metadatenwert. Unter [[ui:filters]] geben Sie zusätzlich ein Label sowie einen exakten Schlüssel mit Wert an. Jede Zeile zeigt Name, Größe, Veröffentlichungszeit, Stufen und Labels. Wählen Sie den Namen, um die Details einer Datei zu sehen, oder [[ui:download]], um sie zu speichern. [[ui:more]] zeigt die nächste Seite.

### Pakete {#packages}

Die Seite [[ui:packages]] listet registrierte UPack-Versionen auf. Geben Sie den genauen [[ui:packageName]] ein, oder öffnen Sie [[ui:filters]], um [[ui:packageGroup]], [[ui:sortBy]] und [[ui:groupBy]] festzulegen. Die Liste ändert sich sofort. Die Stufenspalte zeigt, wohin jede Version hochgestuft wurde. Siehe [Pakete](../use/packages).

### Dateiverlauf {#file-history}

Ein Dateipfad wie `builds/game/1.4/GameSetup.exe` kann viele Male auf neuen Inhalt verweisen. Jede Änderung ist eine neue Version. Wählen Sie in [[ui:history]] eine Datei aus der Liste, oder geben Sie ihren Pfad ein und wählen Sie [[ui:historyLoad]]. Sie sehen jede Version mit Autor und Zeit. Sie können jede Version öffnen, um ihren ursprünglichen Inhalt herunterzuladen. Das Wiederherstellen einer alten Version erzeugt eine neue Version; es wird nichts gelöscht. Siehe [Dateien und Pfade](../use/files).

### Artefaktdetails {#artifact-details}

Die Seite einer Datei beginnt mit ihrem Namen, mit [[ui:download]] und mit [[ui:downloadLink]]: Damit erstellen Sie einen Link, der eine Stunde lang ohne Schlüssel funktioniert. Darunter finden Sie:

- **Übersicht**: [[ui:summarySize]], [[ui:summaryCreated]] und [[ui:summaryHash]] mit der Schaltfläche [[ui:copyHash]].
- [[ui:stagesTitle]]: [[ui:stageAdd]] markiert das Artefakt mit einer Stufe, etwa `qa` oder `release`. [[ui:promoteTitle]] veröffentlicht es in einem anderen Repository. Siehe [Hochstufung](../use/promotion).
- **Eigenschaften**: [[ui:labels]], [[ui:collections]] und [[ui:metadataFields]]. Wählen Sie [[ui:save]], um sie zu speichern. Die Datei selbst ändert sich nicht.
- [[ui:attachmentsTitle]]: [[ui:attachmentAdd]] verknüpft ein Manifest, ein SBOM, eine Signatur, einen Bericht oder eine andere Datei mit diesem Build. [[ui:attachmentHistory]] zeigt frühere Stände.
- [[ui:settingsAdvanced]]: [[ui:register]] indiziert ein UPack-Archiv, [[ui:assign]] macht dieses Artefakt zum aktuellen Inhalt eines Dateipfads. Auch die Artefakt-ID finden Sie hier.
- [[ui:deletionTitle]]: [[ui:deletionInspect]] zeigt, was das Artefakt noch verwendet. Zum Löschen fügen Sie die Artefakt-ID ein und wählen [[ui:deletionSubmit]]. Das Löschen erfordert einen Dienstschlüssel mit der Aktion `artifact.delete`; eine Anmeldung mit Passwort, ein persönliches Token und der Wiederherstellungsschlüssel können nicht löschen.

## Übertragungen {#transfers}

### Upload {#upload}

Ziehen Sie in [[ui:upload]] eine Datei hinein oder wählen Sie sie aus. Sie können eine Datei auch auf jede andere Seite der Konsole ziehen: Sie geht in das gewählte Repository, und diese Seite öffnet sich von selbst. Der Upload beginnt sofort: Die Konsole berechnet den SHA-256-Wert der Datei und sendet sie dann in Teilen. Eine UPack-Datei wird automatisch als Paket registriert. Die fertigen Dateien stehen in der Liste darunter; wählen Sie einen Namen, um die Datei zu öffnen. Sie können mehrere Dateien auf einmal auswählen: Sie werden nacheinander hochgeladen. Wenn Sie das Repository nur lesen dürfen, sagt die Seite das und bietet keinen Upload an. Eine Datei, die Sie während der Pause einer anderen hinzufügen, geht zuerst; die angehaltene wartet auf [[ui:uploadContinue]].

Mit [[ui:pause]] halten Sie die Übertragung an; die bereits hochgeladenen Teile bleiben erhalten. [[ui:uploadContinue]] sendet den Rest. Um später fortzufahren, bewahren Sie die [[ui:uploadId]] auf: Geben Sie sie unter [[ui:resumeTitle]] ein und wählen Sie dann dieselbe Datei. Der Browser warnt Sie, bevor Sie die Seite während eines Uploads verlassen. Siehe [Übertragungen](../use/transfers).

### Downloads {#downloads}

[[ui:downloads]] ist eine Warteschlange der Dateien, die Sie aus der Konsole herunterladen. Die Konsole prüft den SHA-256-Wert jeder Datei, bevor sie die endgültige Datei speichert.

- [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]] und [[ui:downloadsClearFinished]] steuern die gesamte Warteschlange.
- [[ui:downloadSettings]] legt [[ui:downloadConcurrency]] (1 bis 8), [[ui:downloadInterval]] und [[ui:downloadWait]] fest. Ebenfalls dort lässt [[ui:downloadsHold]] neue Downloads warten, bevor etwas in der Warteschlange steht.
- Melden Sie sich nach dem Neuladen der Seite erneut an und öffnen Sie diese Seite: Die Warteschlange kommt von selbst zurück. Setzen Sie dann jede Datei fort und wählen Sie, wo sie gespeichert werden soll.

Große Downloads erfordern Chrome oder Edge auf einer sicheren Adresse (HTTPS oder der lokale Rechner). Temporäre Daten bleiben im privaten Speicher des Browsers.

## Repositorys, Zugriff und Server {#resources}

### Benutzer und Zugriff {#users-and-access}

Administratoren verwalten Personen unter [[ui:administration]]. [[ui:createUser]] fragt nach einem Namen, einem Passwort und dem Zugriff: Lesen oder Schreiben für ein Repository, eine Gruppe oder Administratorrechte. Das genügt, damit die Person mit der Arbeit beginnen kann. [[ui:accessManage]] in der Zeile einer Person oder Gruppe öffnet ein einziges Fenster mit allem, was dazugehört: Gruppen oder Mitglieder, Zugriff auf Repositorys, ein neues Passwort, [[ui:disableUser]].

Ein Repository wird nicht in einem eigenen Schritt erstellt: Es existiert, sobald eine Gruppe oder eine Dienstrichtlinie seinen Namen nennt. Siehe [Konten und Zugriff](../use/accounts).

### Repositorys {#repositories}

[[ui:repositories]] zeigt die Repositorys, die Sie sehen können, mit [[ui:repositoryRights]]. Der Name eines Repositorys öffnet seine Dateien. Jede Zeile bietet [[ui:repositoryStorage]] (Kontingent, automatische Bereinigung und physische Bereinigung, unter der Liste; erfordert einen Dienstschlüssel mit den Aktionen `storage.read` oder `storage.manage`) und für Administratoren [[ui:repositoryAccess]]. Ein gespiegeltes Repository zeigt das Badge [[ui:mirrorBadge]]. Siehe [Repositorys](../use/repositories) und [Speicher](../operate/storage).

### Dienstschlüssel {#service-access}

Die Seite [[ui:services]] enthält die Konten von Tools und CI-Systemen. Um diese Seite zu sehen, verbinden Sie sich mit dem Wiederherstellungsschlüssel oder mit einem Operator-Schlüssel. Wählen Sie [[ui:serviceCreate]], geben Sie einen Namen ein und legen Sie das Repository und die Berechtigungen dafür fest: [[ui:bindingRead]] und [[ui:bindingPublish]] füllen typische Sätze aus.

Das neue Konto öffnet sich mit dem Formular für seinen ersten Schlüssel. Wählen Sie [[ui:keyIssue]]. Das Geheimnis wird nur einmal angezeigt: Kopieren Sie es, bestätigen Sie [[ui:keySaved]] und wählen Sie [[ui:keyActivate]]. Ein Schlüssel, der nicht aktiviert wird, läuft nach 15 Minuten ab. Mit [[ui:keyRotate]] ersetzen Sie einen Schlüssel, mit [[ui:keyRevoke]] widerrufen Sie ihn. Mit [[ui:delegations]] kann der Besitzer einem Operator eingeschränkte Verwaltungsrechte geben.

### Updates {#updates}

Die Seite [[ui:updates]] sagt zuerst, ob eine neue Version bereitsteht. Wählen Sie [[ui:updateCheck]] oder [[ui:updateInstall]]. Aktivieren Sie unter [[ui:updateSettings]] die Option [[ui:updateAutomatic]] und legen Sie die [[ui:updateHour]] fest. Siehe [Updates](../install/updates).

### Backups {#backups}

Die Seite [[ui:backups]] sagt zuerst, ob die Backups in Ordnung sind, und zeigt dann das letzte Backup, den nächsten Lauf, den Backup-Agent und den Backup-Speicher. Jede Warnung nennt den nächsten Schritt; [[ui:backupScheduleOn]] schaltet den täglichen Zeitplan mit einem Klick ein. Wählen Sie [[ui:backupRun]], um ein Backup zu starten. [[ui:backupPoints]] listet Wiederherstellungspunkte auf; Sie können jedes Byte eines Punkts prüfen oder ihn anheften. [[ui:backupPlan]] legt die tägliche Uhrzeit, die Zeitzone und die Anzahl der aufzubewahrenden Punkte fest. Die Wiederherstellung erfolgt über einen Befehl auf dem Server. Siehe [Backups](../operate/backups).

### Erste Schritte und API-Referenz {#getting-started-and-api-reference}

[[ui:navStart]] zeigt die ersten Schritte für einen neuen Server. [[ui:help]] listet Beispielbefehle auf. Darunter stehen in Gruppen die API-Vorgänge, die Ihr aktuelles Konto oder Ihr Schlüssel aufrufen kann; [[ui:helpLoad]] liest sie erneut.

## Feedback {#feedback}

Nach der Anmeldung sendet [[ui:reportOpen]] eine Nachricht über den Hub an ProAnima Studio. Sie können bis zu 6 Bilder und eine E-Mail-Adresse für die Antwort hinzufügen. Administratoren können das Serverprotokoll anhängen. Wählen Sie [[ui:reportShow]], um genau zu sehen, was gesendet wird.

## Darstellung und Sprache {#appearance-and-language}

[[ui:theme]] bietet drei Optionen: [[ui:system]], [[ui:light]] und [[ui:dark]]. [[ui:language]] beginnt mit [[ui:languageSystem]], der Voreinstellung: Die Konsole richtet sich nach den Sprachen des Browsers und greift sonst auf Englisch zurück. Danach folgt jede Sprache der Konsole unter ihrem eigenen Namen: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी und العربية. Die Seite wechselt sofort, ohne Neuladen und ohne dass Ihre Eingaben verloren gehen; auf Arabisch wird sie von rechts nach links gelesen. [[ui:helpDocs]] unter [[ui:help]] öffnet diese Dokumentation in der Sprache der Konsole. Der Browser speichert nur das Design und die Sprache, nichts über Ihr Konto oder Ihre Repositorys.

Die Seite [[ui:settingsConsole]] öffnet sich mit Strg+, oder Cmd+, und ordnet diese Einstellungen wie die anderen ProAnima-Produkte: [[ui:settingsGeneral]] (Sprache), [[ui:settingsAppearance]] (Design), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]] und [[ui:settingsAbout]]. Eine Änderung gilt sofort. Administratoren sehen dort außerdem Links zu den Seiten für Lizenz, Updates und Statistiken. [[ui:settingsReset]] setzt Sprache und Design dieses Browsers auf die Standardwerte zurück. [[ui:settingsAbout]] zeigt Administratoren die Version und verlinkt die Produktwebsite, die Versionshinweise, die Lizenzen von Drittanbietern, die rechtlichen Hinweise und den Datenschutz; [[ui:aboutCopy]] kopiert, was eine Rückmeldung braucht.

## Geführte Touren {#guided-tours}

Nach der ersten Anmeldung führt eine kurze Tour durch die wichtigsten Teile des Fensters: die Bereiche, die Liste der Repositorys, die Schnellsuche, die Einstellungen und das Menü Ihres Kontos. Jeder wichtige Bildschirm (Artefakte, Pakete, Artefaktdetails, Hochladen, Downloads, Benutzer und Zugriff, Standorte, Sicherungen, Module und Einstellungen) zeigt beim ersten Öffnen seine eigene Tour. [[ui:tourSkip]] ist immer sichtbar; [[ui:tourSkip]], Escape und [[ui:tourDone]] beenden eine Tour, und sie öffnet sich nicht mehr von selbst. [[ui:tourStart]] im Menü Ihres Kontos zeigt jederzeit die Tour des aktuellen Bildschirms. Unter [[ui:settingsConsole]] › [[ui:settingsGeneral]] schalten Sie [[ui:settingsTours]] aus oder wählen [[ui:tourRestart]]; [[ui:settingsReset]] schaltet die Touren ebenfalls wieder ein. Der Browser speichert nur, welche Touren Sie abgeschlossen haben.

## Arkvory Pro {#arkvory-pro}

[[ui:proOpen]] unter [[ui:modules]] und unter [[ui:settingsConsole]] › [[ui:settingsAccount]] zeigt, was die kostenpflichtigen Module hinzufügen: Deduplizierung und Delta-Übertragungen; ohne Lizenz bleiben die Daten lesbar. Die Konsole verkauft Pro nicht: Aus demselben Fenster schreiben Sie an ProAnima Studio, und [[ui:licenceHaveKey]] zeigt den Befehl, der einen Schlüssel auf dem Server aktiviert. Siehe [Lizenzen](../operate/licenses).

## Verwandte Seiten {#related-pages}

- [Schnellstart](./quick-start)
- [Konzepte](./concepts)
- [Konten und Zugriff](../use/accounts)
- [Fehlerbehebung](../operate/troubleshooting)
