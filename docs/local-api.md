# Lokale MeetMe-API

## Lebenszyklus

FastAPI erzeugt die gemeinsame `ApiRuntime` beim Start über den Bootstrap.
Sie hält Job-Service, Upload-Speicher, Ergebnisverzeichnis und Thread-Pool.
Beim Herunterfahren wartet der Pool auf eingereihte Aufgaben. Beim Import
der App wird die Pipeline noch nicht erzeugt. Ollama-Prüfung und Whisper-Aufbau
finden beim Start statt; schlägt dieser Aufbau fehl, startet die API nicht.

## HTTP-Vertrag

| Methode und Pfad | Erfolg | Fehlerfälle |
| --- | --- | --- |
| `GET /api/health` | `200`, `{"status":"ok"}` | Keine fortlaufende Prüfung externer Dienste |
| `POST /api/jobs` | `202`, Job-Antwort | `400` leer, `413` zu groß, `415` Endung nicht unterstützt, `422` ungültige Anfrage, `500` interner Fehler |
| `GET /api/jobs/{job_id}` | `200`, Job-Antwort | `404` unbekannter Job, `422` ungültige UUID |
| `GET /api/jobs/{job_id}/result` | `200`, PDF-Download | `404` unbekannter Job oder fehlende Datei, `409` Job nicht erfolgreich abgeschlossen, `422` ungültige UUID |

`POST` erwartet `multipart/form-data` mit dem Dateifeld `audio`.
Die API erzeugt eine UUID und verwendet sie für Upload, Job und PDF-Ziel.
Der Client-Dateiname liefert nur die geprüfte Endung. Unterstützt werden
`.flac`, `.m4a`, `.mp3`, `.ogg`, `.wav` und `.webm`, unabhängig von Großschreibung.
Die Endungsprüfung bestätigt nicht, dass der Dateiinhalt decodierbares Audio ist.
Das prüft erst die Verarbeitung.

Eine Job-Antwort hat diese Struktur:

```json
{
  "job_id": "123e4567-e89b-42d3-a456-426614174000",
  "status": "queued",
  "stage": null,
  "error_message": null,
  "result_available": false
}
```

Zustände: `queued`, `running`, `completed`, `failed`.
Interne Ergebnisdateipfade werden nicht als eigenes Antwortfeld ausgegeben.
`result_available` bedeutet derzeit nur, dass im Job ein Ergebnisdateipfad
gespeichert ist. Ob die Datei noch existiert, prüft die Downloadroute erneut.
Verarbeitungsfehlermeldungen werden derzeit aus Exceptions übernommen und
können interne Details enthalten; ihre Bereinigung ist noch offen.

Der Download wird erst bei `completed` freigegeben und verwendet
`application/pdf` sowie den Downloadnamen `MeetMe-<job_id>.pdf`.
Die Datei bleibt für weitere Downloads erhalten.

## Speicherung und Grenzen

- Standardpfade relativ zum Arbeitsverzeichnis: `local-data/uploads` und
  `local-data/results`; konfigurierbar über `AppConfig`.
- Standardlimit pro Audiodatei: 512 MiB. Der Store kopiert in Chunks, lehnt
  größere Dateien vollständig ab und entfernt seine unvollständige Zieldatei.
- Dieses Limit gilt beim Kopieren aus `UploadFile.file`. Multipart-Daten können
  vorher bereits durch das Framework zwischengespeichert worden sein. Es ist
  daher kein frühes Limit für den gesamten HTTP-Request.
- Scheitert das Einreihen der Verarbeitung, markiert der Service den Job als
  `failed`; die Route entfernt den gespeicherten Upload und propagiert den Fehler.
- Jobzustände liegen nur im Arbeitsspeicher und gehen beim Prozessneustart
  verloren. Vorhandene Dateien rekonstruieren diese Zustände nicht automatisch.
- Ein Worker verarbeitet Jobs nacheinander. Der Pool begrenzt die Zahl
  wartender Jobs noch nicht. Für diese Ausbaustufe einen Serverprozess verwenden;
  mehrere Prozesse hätten getrennte Stores und Pools.
- Automatische Aufbewahrungsfristen und Bereinigung nach der Verarbeitung
  sind noch nicht implementiert.

## Tests

`tests/test_api_jobs.py` prüft Upload, Validierungsfehler, Aufräumen,
Statusabfrage und Download. Pipeline und externe Modelle sind dabei durch einen
gemockten Job-Service ersetzt; lokale Dateien entstehen im pytest-Testverzeichnis.
Der HTTP-Downloadtest prüft die übertragenen Bytes, nicht die PDF-Erzeugung.

## Frontend-Anbindung

`features/meetings/meetingJobClient.ts` definiert den Port `MeetingJobClient`
mit `submit(audio)` und `get(jobId)`. Die Feature-Schicht verwendet
`MeetingJob` mit camelCase-Feldnamen und kennt keine konkreten HTTP-Aufrufe.

`infrastructure/http/FetchMeetingJobClient.ts` implementiert diesen Port.
Die Basis-URL ist konfigurierbar und standardmäßig `/api`. Beim Upload wird
ein `FormData`-Feld `audio` mit Blob und Dateiname gesendet. Der Adapter setzt
keinen eigenen Content-Type; die Fetch-Implementierung erzeugt den passenden
Multipart-Header einschließlich Boundary. GET und POST teilen sich die private
Antwortbehandlung `readJobResponse`.

`meetingJobResponse.ts` prüft die Antwort als `unknown` und übersetzt die
API-Felder in das Feature-Modell. Geprüft werden Pflichtfelder, Feldtypen und
zulässige Status-/Stufenwerte. UUID-Format und schichtübergreifende
Zustandsinvarianten werden bisher nicht vollständig validiert.

Clientfehler unterscheiden `unreachable` (Fetch schlägt fehl), `request-failed`
(HTTP-Fehlerstatus) und `invalid-response` (ungültiges JSON oder Schema).
Ein gültig empfangener Job mit `status: failed` ist ein Verarbeitungsergebnis,
kein Fehler des HTTP-Aufrufs. Automatische Upload-Wiederholungen fehlen bewusst:
Eine verlorene Antwort beweist nicht, dass der Server keinen Job angenommen hat.

Client- und Parsertests ersetzen Fetch durch Mocks. Sie prüfen Request-Aufbau,
Mapping und Fehlerübersetzung; echte Browser-zu-Backend-Kommunikation wird
dadurch nicht geprüft. React-Anbindung, Polling und Ergebnisdownload im Frontend
sind die nächsten Schritte.
