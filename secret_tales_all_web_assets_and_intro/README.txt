SECRET TALES – WEB ASSETS

Dateien:
- intro_loadscreen.webp   = erstes Lade-/Introbild
- title_menu.webp         = Secret Tales Titel-/Hauptmenübild
- healthbar.webp          = Healthbar im kalten Blau-Grau-Look
- inventory.webp          = Inventar im kalten Blau-Grau-Look
- secret_tales_intro_demo.html = direkt öffnbarer Ablauf-Demo
- secret_tales_intro.js   = Sequenz-Script zur Integration

Ablauf:
1. Weißer Bildschirm für 2,5 Sekunden.
2. Ladebild erscheint weich und bleibt 3,5 Sekunden sichtbar.
3. Ladebild blendet aus, danach erscheint das Titel-/Menübild.
4. Währenddessen kann die Musikdatei vorgeladen werden.

Musik:
In secret_tales_intro.js bzw. secret_tales_intro_demo.html MUSIC_SOURCE auf den Pfad deiner Musikdatei setzen.
Beispiel: "audio/menu-theme.mp3"

Browser-Hinweis:
Browser können automatische Audiowiedergabe blockieren. Das Script versucht den Start am Menü
und startet die Musik ersatzweise beim ersten Klick/Touch oder Tastendruck.

Integration:
Das Script sendet beim Erscheinen des Menüs das Event "secretTales:menuReady".
Dein Spiel kann darauf reagieren und sein echtes interaktives Menü initialisieren.
Die Demo zeigt das Titelbild als Menü-Hintergrund; sie ersetzt nicht dein vorhandenes Menüsystem.
