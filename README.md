# Nachtwache

Ein asymmetrisches Browserspiel für vier Jäger an einem iPad und ein oder zwei Geister an eigenen Handys.

## Spielen

### Auf iPad und iPhone testen

[Spielserver auf Render starten](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fferdinandfloehl-coder%2FGame-2). Melde dich dafür bei Render an und erstelle den Dienst im kostenlosen Tarif. Sobald er läuft, öffne seine `onrender.com`-Adresse in Safari auf dem iPad. Erstelle dort einen Raum und scanne den QR-Code mit der Kamera am iPhone. Tippe am iPad auf **Runde starten**, sobald der Geist verbunden ist.

### Auf dem Home-Bildschirm speichern

Öffne in Safari die Spieladresse `/` auf dem iPad oder `/geist` auf dem Geister-Handy. Wähle **Teilen → Zum Home-Bildschirm** und aktiviere **Als Web-App öffnen**, falls Safari die Option zeigt. Über das Symbol öffnet sich die jeweilige Ansicht ohne Safari-Leiste. Bei der nächsten Runde im selben Raum bleibst du verbunden. Für einen neuen Raum wählst du auf dem Geister-Handy **Raum wechseln** und gibst den neuen Raumcode ein.

### Im eigenen WLAN hosten

Auf einem Computer im selben WLAN Node.js 20 oder neuer installieren und im Projektordner starten:

```sh
npm ci
npm start
```

Am iPad im Querformat `http://<LAN-IP-des-Computers>:3000` öffnen und einen Raum erstellen. In der Lobby ein oder zwei Geister auswählen. Die Handys treten über den QR-Code oder unter `/geist` mit dem Raumcode bei. Alle Geräte verwenden denselben Server. Bei einer unterbrochenen Verbindung pausiert die Runde, bis die fehlenden Geräte wieder verbunden sind.

Die Jäger bewegen sich mit ihren farbigen Joysticks. Die Lichttaste leuchtet, solange sie gehalten wird und der Akku reicht. Nahe Geister lösen ein Blinksignal und den Warnton der jeweiligen Spielerfarbe aus. Aufgesammelte Batterien laden 45 Prozentpunkte nach. Wer einen ausgeschalteten Jäger lange genug anleuchtet, hilft ihm wieder auf. Die Anstrahlzeit beträgt zu Beginn 1,1 Sekunden.

Auf dem Geister-Handy im Querformat liegt der Joystick links, die Karte in der Mitte und **Packen** und **Dash** rechts. Ein Geist sieht das ganze Feld, bleibt für Jäger im Dunkeln verborgen und kann Jäger aus kurzer Distanz packen. Licht macht Geister sichtbar, verlangsamt sie und schwächt sie. Die Jäger gewinnen, wenn sie alle Geister vertreiben oder bis zum Rundenende durchhalten. Die Geister gewinnen, wenn alle Jäger ausgeschaltet sind.

## Warntöne und Boxen

Jede Farbe hat einen eigenen Piepton. Sobald der nächste Geist im äußeren Warnradius ist, wiederholt sich der Ton. Je näher der Geist kommt, desto kürzer werden die Pausen. Warnungen für mehrere Jäger können gleichzeitig ertönen. Das iPad spielt die Warnungen für alle Farben ohne verbundenen Tonempfänger. **Ton testen** spielt den grünen Piepton einzeln über die aktuelle Audioausgabe des iPads und zeigt bei einem Fehler den Browsercode an.

Für getrennte Bluetooth-Boxen braucht jede Box eine eigene Audioquelle, etwa ein Handy. Safari auf dem iPad kann vier Boxen nicht einzeln als Audioausgänge ansteuern.

1. Das Empfangsgerät in den Systemeinstellungen mit der gewünschten Box verbinden.
2. In der iPad-Lobby **Boxen verbinden** öffnen und die Spielerfarbe wählen.
3. Den QR-Code mit dem Empfangsgerät scannen und **Ton aktivieren** antippen. Alternativ die Empfangsseite unter `/box` aufrufen und Raumcode, Farbe und Koppelcode eingeben.
4. Mit **Testton** die Audioausgabe prüfen und die Empfangsseite während der Runde im Vordergrund lassen.

Du kannst auch den Tonempfänger unter `/box` als eigenes Symbol zum Home-Bildschirm hinzufügen. Beim Start für einen neuen Raum gibst du die aktuellen Koppeldaten ein.

Für einen Toncheck am iPad **Ton aktivieren**, dann **Test ohne Geister-Handy** und **Test starten** wählen. Ein automatischer Geist nähert sich Grün und löst beide Warnstufen aus. Wenn Grün einen verbundenen Tonempfänger hat, hörst du den Warnton dort.

## Tempo und Diagnose

Öffne in der iPad-Lobby **Spieleinstellungen**, um Lauf- und Schwenktempo, Lichtkegel, Akkuverbrauch, Wiederbelebungszeit, Rundendauer und Gewitter einzustellen. Unter **Geister-Leben** stellst du die Startlebenspunkte für einen Geist oder pro Geist bei zwei Geistern ein. Unter **Geist – Radien und Packreichweite** findest du die Regler für beide Warnkreise und die Reichweite beim Packen. Mit **Für die nächste Runde übernehmen** gelten die Werte für den ganzen Raum.

Die Jäger sehen die gesamte Karte und ihre Batterien. Lichtkegel und Gewitterblitze machen Geister vorübergehend sichtbar. Beim Dash wird der Geist ebenfalls kurz sichtbar. Die Lichttaste zeigt den aktuellen Akkustand. Der Geister-Bildschirm zeigt den äußeren Warnkreis gestrichelt und den inneren Alarmkreis durchgezogen. Die betroffene Armatur leuchtet am größeren Abstand sanft und blinkt am kleineren Abstand kräftig. Der Geist sieht „In Griffweite“, sobald er zupacken kann. Ausgeschaltete Figuren bleiben sichtbar liegen. Jäger können mit Licht wieder aufstehen, Geister scheiden für den Rest der Runde aus.

**Diagnose** zeigt während der Runde Bildrate, Bildabstände, WebSocket-Rundlaufzeit, eingehende Spielzustände und den Servertakt. Bei Rucklern den Bericht kopieren oder als JSON laden. Er enthält Messwerte und Verbindungsereignisse der letzten Runde, aber keine Einladungslinks oder Anmeldedaten.

## Karte, Figuren und Ton

- **Kollision.** [map.json](map.json) verwendet `Waende.png` als Pixelmaske. Weiß blockiert Bewegung und Licht. Der Außenbereich wird beim Laden gesperrt. 40 Kartenpixel entsprechen einem Spielfeld. `doorways` enthält die Türöffnungen als Pixelrechtecke. `doorwayPadding` verbreitert sie beidseitig auf der Karte und in der Kollisionsmaske. Startpunkte und Bereiche für die iPad-Steuerungen stehen in derselben Datei. Nach einer Änderung den Server neu starten.
- **Oberfläche.** `Map.png` und `Waende.png` liegen deckungsgleich mit 1536 × 1040 Pixeln vor. Die Pfade zur Karte, zu den Figuren und zum Lichtkegel stehen in [config.js](public/assets/config.js).
- **Figuren.** Die 2x-Sprites werden zentriert und als 68 × 68 Kartenpixel gezeichnet. Der Lichtkegel beginnt an der Lampe und endet an der ersten Wand.
- **Warntöne.** Die WAV-Dateien liegen in `public/assets/`. Ihre Pfade stehen in `warningSounds` in der Reihenfolge Grün, Gelb, Blau und Rot.

## Tests

`npm test` prüft die Spielregeln einschließlich Kollision, Sichtbarkeit, Licht, Rettung und Batterien. Der Server simuliert mit 60 Schritten pro Sekunde und sendet ungefähr 20 Zustände pro Sekunde per WebSocket. Die Browser zeichnen Zwischenpositionen zwischen den Zuständen.
