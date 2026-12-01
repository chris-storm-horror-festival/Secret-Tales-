# Secret of Bergheim – GitHub Pages

## Veröffentlichung
1. ZIP entpacken. Im Ordner `Secret-of-Bergheim` liegen `package.json` und `.github`.
2. GitHub Desktop öffnen und **File → Add Local Repository** wählen.
3. Den Ordner `Secret-of-Bergheim` auswählen. Falls nötig **create a repository here** anklicken.
4. Commit erstellen und **Publish repository** wählen. Das Repository muss öffentlich sein, wenn GitHub Pages im kostenlosen Tarif genutzt wird.
5. Auf GitHub **Settings → Pages** öffnen und als Quelle **GitHub Actions** auswählen.
6. Unter **Actions** den Workflow „Deploy Secret of Bergheim to GitHub Pages“ abwarten.
7. Das Spiel ist anschließend unter `https://DEIN-USERNAME.github.io/REPOSITORY-NAME/` erreichbar.

## Enthalten
- Vollständiges Spielprojekt und GitHub-Pages-Workflow
- Katzenelnbogen V3 mit allen importierten Häusern, Objekten und Meshes
- Kiko als neuer Spielercharakter
- Zwei Map-Dateiteile, die der Browser beim Laden automatisch wieder zu einer GLB-Datei zusammensetzt

## Optimierung und Kollision
- Die 16 großen PNG-Farb-/Materialtexturen wurden bei unveränderter Auflösung mit JPEG-Qualität 92 bzw. 95 neu kodiert. Die 4096er Normal-Map bleibt unverändert als PNG.
- Es wurden keine Gebäude, Objekte, Meshes oder Nodes aus der V3-Karte entfernt.
- Die Map-Datei wurde von rund 241,4 MiB auf rund 149,1 MiB reduziert. Die Texturen behalten ihre ursprüngliche Pixelauflösung; JPEG ist jedoch eine verlustbehaftete Kompression.
- Explizite Kollisionsgruppen werden berücksichtigt; begehbare Straßen, Böden und Treppen werden nicht als Wände blockiert. Gebäude und feste Objekte erhalten Kollisionsflächen.
- Die Kollisionen sind geometrische Bounding-Box-/Footprint-Näherungen. Sie sollten im Spiel getestet werden, insbesondere an schrägen Gebäuden, engen Durchgängen und Treppen.

## Hinweis
Die beiden Map-Teile gehören zusammen und dürfen nicht einzeln umbenannt werden. GitHub Pages veröffentlicht sie als normale statische Dateien; der Spielcode fügt sie beim Laden zusammen.
