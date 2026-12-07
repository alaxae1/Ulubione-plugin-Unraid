# Changelog

Wersjonowanie zgodne z konwencją Unraid (`RRRR.MM.DD`, rosnące datami), dzięki czemu
mechanizm *Check for Updates* poprawnie wykrywa nowe wydania.

## 2026.12.08

### Naprawione
- **Nadal „Nieprawidłowy token CSRF – odśwież stronę.”** – rdzeń Unraid (`local_prepend.php`) już weryfikuje `csrf_token`
  każdego POST (i zwraca własny błąd 403, gdy token jest zły), więc drugie porównanie w `api.php` było zbędne i
  odrzucało prawidłowe zapisy. Gdy działa mechanizm rdzenia, wtyczka polega na nim; własna weryfikacja
  zostaje tylko jako zabezpieczenie poza Unraid.
- Komunikat błędu zawiera diagnostykę (które pola z tokenem dotarły – bez ujawniania wartości) i jest logowany w syslogu
  (`logger -t ulubione`); toast pokazuje kod HTTP, a konsola przeglądarki pełną odpowiedź.

## 2026.12.07

### Naprawione
- **„Błąd zapisu: Nieprawidłowy token CSRF – odśwież stronę.”** – rdzeń Unraid sam weryfikuje `csrf_token`
  i usuwa go z `$_POST` przed uruchomieniem skryptu wtyczki, więc `api.php` widział pusty token i odrzucał każdy zapis.
  Token jest teraz wysyłany także w nagłówku `X-Ulubione-Csrf` i polu `up_csrf`, a serwer porównuje go (`hash_equals`)
  z `csrf_token` z `var.ini`.

## 2026.12.06

### Naprawione
- **Lista wtyczek pomijała część zainstalowanych wtyczek** – skaner opierał się wyłącznie na stronach `.page`.
  Teraz źródłem są pliki `.plg` (`/var/log/plugins`, `/boot/config/plugins`), więc widoczne są *wszystkie* wtyczki,
  także te bez interfejsu WWW (wpis prowadzi do atrybutu `launch` lub strony Plugins).
- Wtyczki, których główna strona ma `Type="xmenu"`, były całkowicie pomijane.
- Sztywna lista wykluczeń (`dynamix*`, `webGui`, …) ukrywała realne wtyczki – zastąpiona przełącznikiem
  „Pokaż strony systemowe Unraid”.
- Wersja i autor wtyczki są czytane z XML-a `.plg` (rozwijane encje), a nie wyrażeniem regularnym po surowym tekście.
- Poprawne adresy dla `Menu="Tasks"` (własna zakładka) i wielu wpisów w `Menu`.
- Błędny `pluginURL` (`TWOJ_LOGIN/ulubione`) – wskazuje teraz `alaxae1/Ulubione-plugin-Unraid`.
- Token CSRF osadzany w `UlubioneGlobal.page` przez `json_encode` (zamiast surowej interpolacji).
- Zapis konfiguracji weryfikuje token CSRF (`hash_equals`), limituje rozmiar żądania i długość pól, usuwa duplikaty ulubionych.
- Przełączenie widoku siatka/lista w oknie nie zapisuje już niezapisanych zmian z ekranu ustawień.
- Wybór pozycji „własna” zapamiętuje aktualne położenie przycisku zamiast skakać do starych współrzędnych.
- Przycisk „Nagraj” nie przerywa już nagrywania skrótu przez utratę fokusu.
- Strzałki ←/→ nie przejmują kursora w polu wyszukiwania.
- `MutationObserver` nagłówka jest ograniczony (debounce) – mniejsze zużycie CPU.
- Odinstalowanie wtyczki **nie usuwa już** `favorites.json` z pendrive.

### Dodane
- Zakładka **„Zainstalowane wtyczki”** w oknie szybkiego dostępu – pełna lista bez wpisywania frazy.
- Przełącznik „Pokaż strony systemowe Unraid” w ustawieniach.
- Kod źródłowy w repozytorium (`usr/local/emhttp/plugins/ulubione/…`) + generator `tools/build_plg.py`.
- Testy skanera (`tests/`) i workflow GitHub Actions (php -l, node --check, xmllint, test, zgodność `.plg`).
- Licencja MIT, `.gitignore`.

## 2026.12.05.8
- Zmieniono nazwę wtyczki na „Ulubione” (`ulubione.plg`).
- Automatyczna migracja konfiguracji z poprzednich nazw (`ulubione.pluginy` oraz `plugin.favorites`).
- Przygotowano do instalacji z GitHub (raw URL).
