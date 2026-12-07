<?php
/**
 * Ulubione – API JSON (init / save).
 * Dostęp chroni uwierzytelnianie WebGUI Unraid; zapis dodatkowo wymaga tokenu CSRF.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/lib.php';

function upRespond(array $payload, int $code = 200): void {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$varIni = @parse_ini_file('/var/local/emhttp/var.ini');
$systemCsrf = (string)($varIni['csrf_token'] ?? '');

$configDir   = '/boot/config/plugins/ulubione';
$configFile  = "$configDir/favorites.json";
$legacyFiles = [
    '/boot/config/plugins/ulubione.pluginy/favorites.json',
    '/boot/config/plugins/plugin.favorites/favorites.json'
];

if (!is_dir($configDir)) {
    @mkdir($configDir, 0755, true);
}

$action = $_REQUEST['action'] ?? 'init';

if ($action === 'init') {
    $config = upLoadConfig($configFile, $legacyFiles);
    $plugins = upScanInstalledPlugins();
    upRespond([
        'ok'         => true,
        'csrf_token' => $systemCsrf,
        'plugins'    => $plugins,
        'config'     => $config,
        'stats'      => [
            'total'   => count($plugins),
            'system'  => count(array_filter($plugins, fn($p) => $p['system'])),
            'noPage'  => count(array_filter($plugins, fn($p) => !$p['hasPage']))
        ]
    ]);
}

if ($action === 'save' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    // Rdzeń Unraid (local_prepend.php, auto_prepend_file) weryfikuje csrf_token każdego POST
    // (hash_equals) i kończy żądanie błędem 403, a po sukcesie USUWA token z $_POST.
    // Gdy ten mechanizm działa (istnieje csrf_terminate), żądanie jest już zweryfikowane i nie
    // porównujemy tokenu drugi raz – to właśnie drugie porównanie odrzucało prawidłowe zapisy.
    // Poza Unraid (np. testy) sprawdzamy token sami: nagłówek, pole up_csrf lub csrf_token.
    $coreChecked = function_exists('csrf_terminate');
    if (!$coreChecked) {
        $given = [
            'header' => (string)($_SERVER['HTTP_X_ULUBIONE_CSRF'] ?? ''),
            'up_csrf' => (string)($_POST['up_csrf'] ?? ''),
            'csrf_token' => (string)($_POST['csrf_token'] ?? ''),
        ];
        $csrfOk = false;
        foreach ($given as $t) {
            if ($t !== '' && $systemCsrf !== '' && hash_equals($systemCsrf, $t)) { $csrfOk = true; break; }
        }
        if ($systemCsrf !== '' && !$csrfOk) {
            $diag = sprintf('serwer=%s, nagłówek=%s, up_csrf=%s, csrf_token=%s',
                $systemCsrf === '' ? 'brak' : 'ok',
                $given['header'] === '' ? 'brak' : 'jest',
                $given['up_csrf'] === '' ? 'brak' : 'jest',
                $given['csrf_token'] === '' ? 'brak' : 'jest');
            @exec('logger -t ulubione ' . escapeshellarg('CSRF odrzucony: ' . $diag));
            upRespond(['ok' => false, 'error' => "Nieprawidłowy token CSRF – odśwież stronę (Ctrl+Shift+R). Diagnostyka: $diag"], 403);
        }
    }

    $rawInput = $_POST['payload'] ?? file_get_contents('php://input');
    if (strlen((string)$rawInput) > 1024 * 1024) {
        upRespond(['ok' => false, 'error' => 'Zbyt duże żądanie.'], 413);
    }
    $payload = json_decode((string)$rawInput, true);
    if (!is_array($payload)) {
        upRespond(['ok' => false, 'error' => 'Nieprawidłowy format danych JSON.'], 400);
    }

    $current = upLoadConfig($configFile, $legacyFiles);

    if (isset($payload['favorites']) && is_array($payload['favorites'])) {
        $current['favorites'] = upSanitizeFavorites($payload['favorites']);
    }

    if (isset($payload['settings']) && is_array($payload['settings'])) {
        $s = $payload['settings'];
        $allowedPositions = ['before-server-panel', 'custom', 'header-left', 'main-nav', 'float-bottom-right', 'float-bottom-left', 'hidden'];
        if (!empty($s['buttonPosition']) && in_array($s['buttonPosition'], $allowedPositions, true)) {
            $current['settings']['buttonPosition'] = $s['buttonPosition'];
        }
        if (isset($s['customCoords']) && is_array($s['customCoords'])) {
            $xPct = max(0.5, min(96.0, (float)($s['customCoords']['xPercent'] ?? 64.0)));
            $yPx  = max(4, min(10000, (int)($s['customCoords']['yPx'] ?? 34)));
            $current['settings']['customCoords'] = ['xPercent' => round($xPct, 2), 'yPx' => $yPx];
        }
        if (isset($s['shortcutObj']) && is_array($s['shortcutObj'])) {
            $sc = $s['shortcutObj'];
            $current['settings']['shortcutObj'] = [
                'meta'  => !empty($sc['meta']),
                'alt'   => !empty($sc['alt']),
                'ctrl'  => !empty($sc['ctrl']),
                'shift' => !empty($sc['shift']),
                'code'  => preg_replace('/[^a-zA-Z0-9]/', '', (string)($sc['code'] ?? 'KeyK')) ?: 'KeyK',
                'label' => mb_substr(trim((string)($sc['label'] ?? '⌘ + K')), 0, 32) ?: '⌘ + K'
            ];
        }
        if (isset($s['openInNewTab'])) {
            $current['settings']['openInNewTab'] = (bool)$s['openInNewTab'];
        }
        if (isset($s['showSystem'])) {
            $current['settings']['showSystem'] = (bool)$s['showSystem'];
        }
        if (isset($s['viewMode']) && in_array($s['viewMode'], ['grid', 'list'], true)) {
            $current['settings']['viewMode'] = $s['viewMode'];
        }
    }

    if (upSaveConfig($configFile, $current)) {
        upRespond(['ok' => true, 'config' => $current]);
    }
    upRespond(['ok' => false, 'error' => 'Błąd zapisu pliku favorites.json na pendrive.'], 500);
}

upRespond(['ok' => false, 'error' => 'Nieznana akcja.'], 400);
