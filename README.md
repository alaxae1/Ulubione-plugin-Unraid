# ⭐ Ulubione (Unraid Plugin)

Szybki, nowoczesny katalog ulubionych wtyczek dla **Unraid OS** w stylu **Dark Frosted Glass**, wywoływany skrótem klawiszowym (`⌘ + K` / `⌥ + P`) lub dyskretnym przyciskiem zakotwiczonym w górnym pasku interfejsu.

## ✨ Funkcje
- **Szybki dostęp z dowolnego miejsca w WebGUI** – skrót klawiszowy (z wbudowanym rejestratorem kombinacji dla macOS `⌘ Command` / `⌥ Option` oraz Windows/Linux) lub przycisk w nagłówku.
- **Elastyczne pozycjonowanie przycisku** – automatyczne kotwiczenie przed panelem serwera, własna pozycja przyklejona do strony (przeciąganie myszką) lub klasyczne pozycje w pasku.
- **Wszystkie zainstalowane wtyczki** – lista powstaje z plików `.plg` (`/var/log/plugins`, `/boot/config/plugins`) i stron `.page`, więc obejmuje także wtyczki bez interfejsu WWW. Zakładka *Zainstalowane wtyczki* w oknie pokazuje pełną listę; strony systemowe Unraid można włączyć przełącznikiem w ustawieniach.
- **Własne aliasy i kategorie** – grupuj wtyczki (np. *System*, *Sieć*, *Multimedia*) i nadawaj im własne nazwy.
- **Widok siatki i listy + błyskawiczne filtrowanie** – wyszukiwanie wśród ulubionych oraz wszystkich pozostałych zainstalowanych wtyczek.
- **Trwały zapis na pendrive** – konfiguracja przechowywana w `/boot/config/plugins/ulubione/favorites.json`.

---

## 🚀 Instalacja w Unraid (przez GitHub)

### Metoda 1: Przez zakładkę Plugins w WebGUI (zalecana)
1. Zaloguj się do panelu **Unraid**.
2. Przejdź do zakładki **Plugins** → **Install Plugin**.
3. Wklej bezpośredni adres *Raw* do pliku `ulubione.plg`:
   ```text
   https://raw.githubusercontent.com/alaxae1/Ulubione-plugin-Unraid/main/ulubione.plg
   ```
4. Kliknij **Install**, a po zakończeniu odśwież stronę (`Cmd + Shift + R` lub `Ctrl + Shift + R`).

### Metoda 2: Przez terminal / SSH
Uruchom w konsoli Unraid:
```bash
plugin install https://raw.githubusercontent.com/alaxae1/Ulubione-plugin-Unraid/main/ulubione.plg
```

---

## ⚙️ Konfiguracja
Po zainstalowaniu przejdź do:
**Settings → Utilities → Ulubione** (lub kliknij ikonę koła zębatego w oknie wyszukiwania).

---

## 📁 Struktura repozytorium
```text
├── ulubione.plg                                      # Plik instalacyjny Unraid (GENEROWANY – zawiera cały kod wtyczki)
├── VERSION                                           # Numer wersji wstawiany do ulubione.plg
├── CHANGELOG.md                                      # Historia zmian (trafia też do sekcji CHANGES w .plg)
├── README.md / LICENSE / .gitignore
├── tools/
│   ├── build_plg.py                                  # Generator ulubione.plg ze źródeł
│   └── ulubione.plg.tpl                              # Szablon pliku .plg
├── tests/                                            # Testy skanera wtyczek i zgodności .plg ze źródłami
├── .github/workflows/check.yml                       # CI: php -l, node --check, xmllint, testy
└── usr/local/emhttp/plugins/ulubione/                # Pliki źródłowe wtyczki
    ├── UlubioneGlobal.page
    ├── Ulubione.page
    ├── include/lib.php  include/api.php
    └── assets/ style.css  app.js
```

## 🛠️ Rozwój
Edytuj pliki w `usr/local/emhttp/plugins/ulubione/`, a następnie:
```bash
python3 tools/build_plg.py          # przebuduj ulubione.plg
php tests/test_scan.php && php tests/test_plg.php
xmllint --noout ulubione.plg
```
Nigdy nie edytuj `ulubione.plg` ręcznie – CI porównuje go ze źródłami.

## 🔐 Zapis i token CSRF
Rdzeń Unraid weryfikuje `csrf_token` w każdym POST i usuwa go z `$_POST` przed uruchomieniem skryptu wtyczki.
Dlatego Ulubione wysyła token dodatkowo w nagłówku `X-Ulubione-Csrf` i polu `up_csrf` (od wersji 2026.12.07);
`api.php` porównuje je z `csrf_token` z `/var/local/emhttp/var.ini` przez `hash_equals`.

## 🔄 Aktualizacja wtyczki
Wtyczka wspiera wbudowany mechanizm aktualizacji Unraid (**Plugins → Check for Updates**). Nowe wydanie wymaga:
1. podbicia numeru w pliku `VERSION` (format `RRRR.MM.DD`, rosnący – tego wymaga porównywanie wersji w Unraid),
2. dopisania sekcji w `CHANGELOG.md`,
3. `python3 tools/build_plg.py` i wypchnięcia `ulubione.plg` na gałąź `main`.

Aktualizacja nie usuwa konfiguracji. **Powrót do poprzedniej wersji:** zainstaluj starszy `ulubione.plg` (np. z historii gita) – plik `favorites.json` jest zgodny wstecz.
Odinstalowanie wtyczki zostawia `/boot/config/plugins/ulubione/` (ulubione); usuń katalog ręcznie, jeśli go nie potrzebujesz.
