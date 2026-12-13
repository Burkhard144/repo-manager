# Repo Manager

Android-App aus einer HTML-Datei, angelegt mit dem **Repo Manager**.

- Die Web-App liegt in `app/src/main/assets/www/index.html` (weitere Dateien im selben Ordner).
- Jedes Hochladen auf `main` baut über GitHub Actions eine signierte APK und veröffentlicht sie unter **Releases**.
- Installieren: APK aus der neuesten Version laden, antippen, „Installieren“ bzw. „Aktualisieren“.
- Der Signatur-Schlüssel wird beim ersten Build angelegt und in `app/keystore/` gespeichert – nicht löschen, sonst lassen sich Updates nicht mehr installieren.
