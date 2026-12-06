# SECRET TALES – nativer Godot-Port (Teststand)

Dies ist ein separater nativer Port-Zweig. Die bisherige Browser-Version bleibt unverändert.

## Benötigt

- **Godot 4.7.2 Stable** (Renderer: Compatibility / OpenGL)
- Für die große Katzenelnbogen-V5-Karte ausreichend freier Arbeitsspeicher: Die komprimierte GLB-Datei ist rund 88 MB groß und wird beim Laden entpackt.

## Start

1. Godot 4.7.2 öffnen.
2. **Import** wählen und die Datei project.godot in diesem Ordner auswählen.
3. Projekt öffnen und mit F5 starten.
4. Für den ersten Test zuerst **EPILOG – TESTKARTE** laden.

Der Packaging-Workflow erzeugt aus deinen vorhandenen Mixamo-Quelldateien im Ordner Kiko v.5 New ein kombiniertes Modell kiko-v5.glb mit den vorgesehenen Animationen. Falls diese Datei noch nicht vorhanden ist, verwendet der Prototyp kiko-player.glb als sichtbaren Fallback.

## Teststeuerung

| Aktion | Tastatur | Gamepad |
|---|---|---|
| Bewegen | WASD / Pfeiltasten | Linker Stick |
| Laufen | Shift | – |
| Schleichen | Strg | – |
| Taschenlampe | F | X |
| Medikit benutzen | Q | A |
| Inventar | I | Y |
| Karte | M | – |
| Pause | Esc | Start |
| Kamera | Maus | – |

Nach dem Laden wird der Mauszeiger eingefangen. Esc öffnet die Pause; danach ist der Mauszeiger wieder sichtbar.

## Was in diesem Teststand enthalten ist

- Separater nativer Godot-4-Projektordner mit eigenem Startmenü und Kapitelauswahl
- GLB-Ladepfad für Epilog und gzip-komprimierte Katzenelnbogen-V5-Karte
- Automatische Collision-Generierung für benannte Straßen-/Bodenflächen und markierte Kollisionsmeshes
- Spieler-Controller mit Laufen, Sprinten, Schleichen, Third-Person-Kamera und Taschenlampe
- Kiko-V5-Animationsimport, sofern der Packaging-Workflow abgeschlossen wurde
- Gesundheit, ein Test-Medikit, Inventar- und Pausemenü
- Erster direkter Gegner-Verfolger für Kapitel 1
- Todesanimation-/Kamerasequenz mit anschließendem „DU BIST GESTORBEN“-Bildschirm
- Nebel, abgedunkelte Beleuchtung und PSX-orientiertes 4:3-Grundlayout

## Ehrlicher Funktionsumfang

Das ist ein **erster spielbarer Port-Prototyp**, noch keine vollständige 1:1-Portierung. Die Browser-Engine wurde nicht automatisch in Godot übersetzt. Die Kernsysteme werden in GDScript neu aufgebaut.

Noch nicht vollständig portiert oder verifiziert sind insbesondere:
- alle Rätsel, Story-Trigger, Notizen und Kapitelübergänge
- die komplette Gegner-KI, Navigationslogik und sämtliche Monster-Animationen
- alle fest geskripteten Kameraeinstellungen, Zwischensequenzen und Todesvarianten
- die vollständige Karten-/Inventaroberfläche und alle Soundzustände
- die endgültige Kollisionsqualität jeder einzelnen Treppe, Straße und Gebäudekante

Die automatisch aus Mesh-Namen erstellten Kollisionen sind ein Startpunkt und müssen im Spiel geprüft werden. Der erste Map-Test sollte am Epilog beginnen; anschließend Katzenelnbogen V5 laden und besonders Spawn, Fußhöhe, Treppen und Gebäudekanten kontrollieren.

## Dateien

- assets/maps/: Originale Epilog- und Katzenelnbogen-V5-Karten
- assets/characters/: Kiko-Fallback, Drowned-Gegner und generierter Kiko-V5-Build
- assets/ui/: vorhandene Secret-Tales-Grafiken
- assets/audio/: Originale Projekt-Sounds
- scripts/: neuer GDScript-Portcode
- scenes/main.tscn: Godot-Startszene

## Nächster sinnvoller Test

1. Epilog laden und prüfen: Kiko sichtbar, korrekt auf dem Boden, Kamera und Bewegung.
2. Katzenelnbogen V5 laden und Spawn/Kollisionen prüfen.
3. Taschenlampe, Medikit, Pause, Gegnerkontakt und Todessequenz prüfen.
4. Fehler mit Screenshot und genauer Map/Position melden; danach werden die betroffenen Godot-Systeme gezielt korrigiert.
