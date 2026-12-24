# Nachtwache

Ein asymmetrisches Browserspiel für vier Jäger an einem iPad und ein oder zwei Geister an eigenen Handys.

## Spielen

### Auf iPad und iPhone testen

[Spielserver auf Render starten](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fferdinandfloehl-coder%2FGame-2). Melde dich dafür bei Render an und erstelle den Dienst im kostenlosen Tarif. Sobald er läuft, öffne seine `onrender.com`-Adresse in Safari auf dem iPad. Erstelle dort einen Raum und scanne den QR-Code mit der Kamera am iPhone. Tippe am iPad auf **Runde starten**, sobald der Geist verbunden ist.

### Im eigenen WLAN hosten

Auf einem Computer im selben WLAN Node.js 20 oder neuer installieren und im Projektordner starten:

```sh
npm ci
npm start
```

Am iPad im Querformat `http://<LAN-IP-des-Computers>:3000` öffnen und einen Raum erstellen. In der Lobby ein oder zwei Geister auswählen. Die Handys treten über den QR-Code oder unter `/geist` mit dem Raumcode bei. Alle Geräte verwenden denselben Server. Bei einer unterbrochenen Verbindung pausiert die Runde, bis die fehlenden Geräte wieder verbunden sind.

Die Jäger bewegen sich mit ihren farbigen Joysticks. Die Lichttaste leuchtet, solange sie gehalten wird und der Akku reicht. Nahe Geister lösen ein Blinksignal an der betreffenden Armatur und einen Warnton am iPad aus. Aufgesammelte Batterien laden 45 Prozentpunkte nach. Wer einen ausgeschalteten Jäger etwa eine Sekunde anleuchtet, hilft ihm wieder auf.

Ein Geist sieht das ganze Feld, bleibt für Jäger im Dunkeln verborgen und kann Jäger aus kurzer Distanz mit „Greifen“ ausschalten. Licht macht Geister sichtbar, verlangsamt sie und schwächt sie. Die Jäger gewinnen, wenn sie alle Geister vertreiben oder bis zum Rundenende durchhalten. Die Geister gewinnen, wenn alle Jäger ausgeschaltet sind.

## Haptik am iPhone

Für einen Test mit iPad und einem einzigen iPhone **Test ohne Geister-Handy** wählen, die Haptik für Grün koppeln und **Test starten**. Ein automatischer Geist nähert sich Grün und löst beide Warnstufen aus.


Die separate Expo-Begleit-App unter [companion](companion/) empfängt die zwei Warnstufen pro Spielerfarbe. Eine laufende Runde braucht bis zu vier Begleitgeräte nur dann, wenn ihr für alle Jäger Vibration möchtet. Die Geister treten weiterhin unter `/geist` bei.

1. In der Haptik-App auf dem iPhone **Kräftig** oder **Kurze Impulse** auswählen und **Warnung** und **Alarm** testen. **Kräftig** nutzt die längere Systemvibration.
2. In der iPad-Lobby **Vibration koppeln** öffnen und die Spielerfarbe wählen.
3. Den Koppel-QR mit der Kamera des iPhones scannen und **In Expo Go öffnen** wählen. Über die geöffnete Haptik-App kannst du den Code auch direkt scannen oder Raumcode, Farbe und Koppelcode eingeben. Sobald die Farbe verbunden ist, lass die Haptik-App während der Runde geöffnet.

Öffne auf dem iPhone `/haptik-app` am Spielserver und starte die App mit Expo Go. Dieser Test benötigt kein Apple-Entwicklerkonto. Die eigene installierbare App braucht einen von Apple signierten Build. Im Projektordner `companion/` kann mit `npm ci` und `npm run verify:ios` das iOS-Bundle überprüft werden. `npm run package:preview` aktualisiert das versionsgebundene JavaScript-Paket für `/haptik-app`. In iOS kann der Stromsparmodus die Haptik unterdrücken.

## Tempo und Diagnose

Öffne in der iPad-Lobby **Spieleinstellungen**, um Lauf- und Schwenktempo, Reichweite und Breite des Lichtkegels, Akkuverbrauch, Rundendauer, Blitzintervall und Blitzdauer sowie Geister-Sprint, Griffweite und Warnkreise einzustellen. Mit **Für die nächste Runde übernehmen** gelten die Werte für den ganzen Raum.

Die Jäger sehen die gesamte Karte und ihre Batterien. Lichtkegel und Gewitterblitze machen Geister vorübergehend sichtbar. Beim Sprint wird der Geist ebenfalls kurz sichtbar. Die Lichttaste zeigt den aktuellen Akkustand. Der Geister-Bildschirm zeigt den äußeren Warnkreis gestrichelt und den inneren Alarmkreis durchgezogen. Die betroffene Armatur leuchtet am größeren Abstand sanft und blinkt am kleineren Abstand kräftig. Das iPad spielt dazu zwei unterschiedlich deutliche Tonsignale. Der Geist kann sprinten und sieht „In Griffweite“, sobald er zupacken kann.

**Diagnose** zeigt während der Runde Bildrate, Bildabstände, WebSocket-Rundlaufzeit, eingehende Spielzustände und den Servertakt. Bei Rucklern den Bericht kopieren oder als JSON laden. Er enthält Messwerte und Verbindungsereignisse der letzten Runde, aber keine Einladungslinks oder Anmeldedaten.

## Karte, Figuren und Ton

- **Kollision.** [map.json](map.json) enthält die Größe der Spielwelt und ihre Wände. Die Testarena ist ein Kreuz mit ausgesparten Ecken. Mit `cornerCutouts` lassen sich die vier Ecken als gleich große Rechtecke ausschneiden. Ohne dieses Feld ist die Arena rechteckig. Für rechteckige Kollisionen wird jedes Hindernis als `{"x": 4, "y": 2, "w": 1, "h": 5}` eingetragen. Der Ursprung liegt links oben. Bewegung, Sicht, Taschenlampen, Startplätze und Batterie-Spawns nutzen dieselbe Karte. Nach einer Änderung den Server neu starten.
- **Oberfläche.** Für eigene Kartenoptik in einem zweiten Layer zeichnen, passgenau zur Kollisionskarte exportieren und die PNG- oder WebP-Datei in `public/assets/` ablegen. In [config.js](public/assets/config.js) die URL als `mapArt` eintragen. Das Kreuz ist aktuell 36 × 24 Feldeinheiten groß und passt beispielsweise zu einem 1440 × 960 px großen Export.
- **Figuren.** Bilddateien in `public/assets/` ablegen und die URLs für die vier Jäger und zwei Geister in [config.js](public/assets/config.js) eintragen. `null` zeigt die geometrischen Platzhalter.
- **Warnton.** Für einen eigenen Ton die Audiodatei in `public/assets/` ablegen und die URL als `warningSound` eintragen. Bis dahin verwendet das iPad zwei kurze Web-Audio-Töne.

## Tests

`npm test` prüft die Spielregeln einschließlich Kollision, Sichtbarkeit, Licht, Rettung und Batterien. Der Server simuliert mit 60 Schritten pro Sekunde und sendet ungefähr 20 Zustände pro Sekunde per WebSocket. Die Browser zeichnen Zwischenpositionen zwischen den Zuständen.
