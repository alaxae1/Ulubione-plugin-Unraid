<?php
/**
 * Ulubione – funkcje pomocnicze (skanowanie wtyczek, konfiguracja).
 * Plik zawiera wyłącznie definicje funkcji (brak efektów ubocznych),
 * dzięki czemu można go testować poza Unraid.
 */

const UP_EMHTTP_PLUGINS = '/usr/local/emhttp/plugins';
const UP_PLG_DIRS       = ['/var/log/plugins', '/boot/config/plugins'];
const UP_TOP_TABS       = ['Main', 'Dashboard', 'Shares', 'Users', 'Settings', 'Plugins', 'Docker', 'VMs', 'Apps', 'Tools', 'Stats'];

function upDefaultConfig(): array {
    return [
        'settings' => [
            'buttonPosition' => 'before-server-panel',
            'customCoords'   => ['xPercent' => 64.0, 'yPx' => 34],
            'shortcutObj'    => [
                'meta' => true, 'alt' => false, 'ctrl' => false, 'shift' => false,
                'code' => 'KeyK', 'label' => '⌘ + K'
            ],
            'openInNewTab'   => false,
            'viewMode'       => 'grid',
            'showSystem'     => false
        ],
        'favorites' => []
    ];
}

function upLoadConfig(string $file, array $legacyFiles = []): array {
    if (!is_file($file)) {
        foreach ($legacyFiles as $legacy) {
            if (is_file($legacy)) {
                $file = $legacy;
                break;
            }
        }
    }
    if (!is_file($file)) {
        return upDefaultConfig();
    }
    $data = json_decode((string)@file_get_contents($file), true);
    if (!is_array($data)) {
        return upDefaultConfig();
    }
    $cfg = upDefaultConfig();
    if (isset($data['settings']) && is_array($data['settings'])) {
        $cfg['settings'] = array_replace_recursive($cfg['settings'], $data['settings']);
    }
    if (isset($data['favorites']) && is_array($data['favorites'])) {
        $cfg['favorites'] = array_values(array_filter($data['favorites'], 'is_array'));
    }
    if (($cfg['settings']['buttonPosition'] ?? '') === 'header-right') {
        $cfg['settings']['buttonPosition'] = 'before-server-panel';
    }
    return $cfg;
}

function upSaveConfig(string $file, array $data): bool {
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }
    $tmp = $file . '.tmp';
    if (@file_put_contents($tmp, $json, LOCK_EX) === false) {
        return false;
    }
    if (@rename($tmp, $file)) {
        return true;
    }
    // Fallback (np. system plików pendrive nie wspiera rename na istniejący plik)
    $ok = @file_put_contents($file, $json, LOCK_EX) !== false;
    @unlink($tmp);
    return $ok;
}

/** Waliduje i czyści listę ulubionych z żądania. */
function upSanitizeFavorites(array $favorites): array {
    $out = [];
    $seen = [];
    foreach ($favorites as $fav) {
        if (!is_array($fav) || empty($fav['id']) || !is_scalar($fav['id'])) {
            continue;
        }
        $id = mb_substr(trim((string)$fav['id']), 0, 200);
        if ($id === '' || isset($seen[$id])) {
            continue;
        }
        $seen[$id] = true;
        $cat = mb_substr(trim((string)($fav['category'] ?? '')), 0, 60);
        $out[] = [
            'id'       => $id,
            'alias'    => mb_substr(trim((string)($fav['alias'] ?? '')), 0, 80),
            'category' => $cat !== '' ? $cat : 'Ogólne'
        ];
        if (count($out) >= 500) {
            break;
        }
    }
    return $out;
}

/** Parsuje nagłówek pliku .page (część przed „---”). */
function upParsePageHeader(string $pagePath): array {
    $content = @file_get_contents($pagePath);
    if ($content === false) {
        return [];
    }
    $content = str_replace("\r\n", "\n", $content);
    $parts = preg_split('/^---\s*$/m', $content, 2);
    $meta = [];
    foreach (explode("\n", $parts[0] ?? '') as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === ';' || $line[0] === '#' || strpos($line, '=') === false) {
            continue;
        }
        [$k, $v] = explode('=', $line, 2);
        $meta[trim($k)] = trim($v, " \t\n\r\0\x0B\"'");
    }
    return $meta;
}

/** Odczytuje atrybuty znacznika <PLUGIN> z pliku .plg. */
function upParsePlg(string $plgPath): array {
    $attrs = [];
    $raw = @file_get_contents($plgPath, false, null, 0, 2 * 1024 * 1024);
    if ($raw === false || $raw === '') {
        return $attrs;
    }
    $prev = libxml_use_internal_errors(true);
    // LIBXML_NOENT rozwija encje zdefiniowane w DOCTYPE (np. &version;), LIBXML_NONET blokuje sieć.
    $xml = @simplexml_load_string($raw, 'SimpleXMLElement', LIBXML_NOENT | LIBXML_NONET | LIBXML_NOCDATA);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    if ($xml !== false && $xml !== null) {
        foreach ($xml->attributes() as $k => $v) {
            $attrs[strtolower((string)$k)] = trim((string)$v);
        }
        return $attrs;
    }
    // Fallback: regex po znaczniku <PLUGIN ...> (np. uszkodzony XML w innej części pliku)
    $entities = [];
    if (preg_match_all('/<!ENTITY\s+(\S+)\s+"([^"]*)"\s*>/', $raw, $em, PREG_SET_ORDER)) {
        foreach ($em as $e) {
            $entities['&' . $e[1] . ';'] = $e[2];
        }
    }
    if (preg_match('/<PLUGIN\b([^>]*)>/is', $raw, $m)
        && preg_match_all('/([\w-]+)\s*=\s*"([^"]*)"/', $m[1], $am, PREG_SET_ORDER)) {
        foreach ($am as $a) {
            $val = $a[2];
            for ($i = 0; $i < 3; $i++) { // encje mogą być zagnieżdżone
                $val = strtr($val, $entities);
            }
            $attrs[strtolower($a[1])] = trim(html_entity_decode($val, ENT_QUOTES | ENT_XML1, 'UTF-8'));
        }
    }
    return $attrs;
}

/** Ikona z atrybutu icon pliku .plg lub nagłówka .page. */
function upResolveIcon(string $icon, string $pluginName, string $pluginDir): ?array {
    $icon = trim($icon);
    if ($icon === '' || strpos($icon, '..') !== false) {
        return null;
    }
    if (preg_match('/^icon-[\w-]+$/', $icon)) {
        return ['type' => 'class', 'value' => $icon];
    }
    if (preg_match('/^fa-[\w-]+$/', $icon)) {
        return ['type' => 'class', 'value' => $icon];
    }
    if (preg_match('/^[a-z0-9_-]+$/i', $icon)) { // np. icon="star" w .plg
        return ['type' => 'class', 'value' => 'fa-' . strtolower($icon)];
    }
    if (preg_match('/\.(png|svg|jpe?g|gif|webp)$/i', $icon)) {
        $rel = ltrim($icon, '/');
        if (is_file("$pluginDir/$rel")) {
            return ['type' => 'img', 'value' => "/plugins/$pluginName/$rel"];
        }
        if (is_file("/usr/local/emhttp/$rel")) {
            return ['type' => 'img', 'value' => "/$rel"];
        }
    }
    return null;
}

function upFindPluginImage(string $pluginName, string $pluginDir): ?array {
    foreach (["$pluginName.png", "$pluginName.svg", 'icon.png', 'icon.svg', "images/$pluginName.png", "images/$pluginName.svg"] as $rel) {
        if (is_file("$pluginDir/$rel")) {
            return ['type' => 'img', 'value' => "/plugins/$pluginName/$rel"];
        }
    }
    $glob = glob("$pluginDir/*.{png,svg}", GLOB_BRACE) ?: [];
    if ($glob) {
        return ['type' => 'img', 'value' => "/plugins/$pluginName/" . basename($glob[0])];
    }
    return null;
}

function upResolvePageUrl(string $pageName, array $meta): string {
    $menu = trim($meta['Menu'] ?? '');
    if ($menu === '') {
        return "/$pageName";
    }
    // Menu może zawierać kilka wpisów rozdzielonych spacją – bierzemy pierwszy
    $parent = explode(':', preg_split('/\s+/', $menu)[0])[0];
    if ($parent === 'Tasks') {          // własna zakładka najwyższego poziomu
        return "/$pageName";
    }
    if (in_array($parent, UP_TOP_TABS, true)) {
        return "/$parent/$pageName";
    }
    return "/Settings/$pageName";       // m.in. Menu="Utilities" i podstrony
}

/** Zbiera widoczne strony (.page) z katalogu wtyczki. */
function upCollectPages(string $dir): array {
    $pages = [];
    $files = glob("$dir/*.page") ?: [];
    sort($files, SORT_NATURAL | SORT_FLAG_CASE);
    $names = array_map(fn($f) => basename($f, '.page'), $files);
    foreach ($files as $file) {
        $pageName = basename($file, '.page');
        if (!preg_match('/^[\w.\- ]+$/u', $pageName)) {
            continue;
        }
        $meta  = upParsePageHeader($file);
        $menu  = trim($meta['Menu'] ?? '');
        $title = trim(strip_tags($meta['Title'] ?? ''));
        if ($title === '' || preg_match('/^Buttons\b/i', $menu)) {
            continue;
        }
        // Podstrona (Menu="Rodzic:1") w tym samym katalogu – wejście jest przez stronę nadrzędną
        $parent = explode(':', preg_split('/\s+/', $menu)[0] ?? '')[0];
        if ($parent !== '' && $parent !== $pageName && in_array($parent, $names, true)) {
            continue;
        }
        $pages[] = ['name' => $pageName, 'meta' => $meta, 'title' => $title];
    }
    return $pages;
}

/**
 * Zwraca listę WSZYSTKICH zainstalowanych wtyczek:
 *  - każdy plik .plg z /var/log/plugins i /boot/config/plugins,
 *  - dodatkowo katalogi w emhttp/plugins bez pliku .plg (komponenty systemowe, oznaczone system=true).
 * Wtyczka z wieloma stronami daje wiele wpisów; wtyczka bez strony WWW – jeden wpis.
 */
function upScanInstalledPlugins(string $emhttp = UP_EMHTTP_PLUGINS, array $plgDirs = UP_PLG_DIRS): array {
    $plgFiles = []; // name => ścieżka
    foreach ($plgDirs as $d) {
        foreach (glob(rtrim($d, '/') . '/*.plg') ?: [] as $f) {
            $n = basename($f, '.plg');
            if (!isset($plgFiles[$n]) && is_file($f)) {
                $plgFiles[$n] = $f;
            }
        }
    }

    $plugins = [];
    $makeEntries = function (string $folder, array $info, bool $system) use ($emhttp, &$plugins): void {
        $dir   = "$emhttp/$folder";
        $pages = is_dir($dir) ? upCollectPages($dir) : [];
        $version = $info['version'] ?? '';
        $author  = $info['author'] ?? '';
        $plgIcon = isset($info['icon']) ? upResolveIcon($info['icon'], $folder, $dir) : null;
        $support = $info['support'] ?? '';
        if (!preg_match('#^https?://#i', $support)) {
            $support = '';
        }

        foreach ($pages as $p) {
            $icon = upResolveIcon($p['meta']['Icon'] ?? '', $folder, $dir)
                ?? upFindPluginImage($folder, $dir)
                ?? $plgIcon
                ?? ['type' => 'class', 'value' => 'fa-puzzle-piece'];
            $menu = preg_split('/\s+/', trim($p['meta']['Menu'] ?? ''))[0] ?? '';
            $plugins[] = [
                'id'      => "$folder/{$p['name']}",
                'plugin'  => $folder,
                'page'    => $p['name'],
                'title'   => $p['title'],
                'menu'    => explode(':', $menu)[0] ?: 'Plugins',
                'url'     => upResolvePageUrl($p['name'], $p['meta']),
                'icon'    => $icon,
                'version' => $version,
                'author'  => $author,
                'support' => $support,
                'hasPage' => true,
                'system'  => $system
            ];
        }

        if (!$pages && !$system) { // wtyczka bez strony WWW (np. sama biblioteka/skrypty)
            $launch = trim($info['launch'] ?? '', " /");
            $url = ($launch !== '' && preg_match('#^[\w./\-]+$#', $launch) && strpos($launch, '..') === false)
                ? "/$launch" : '/Plugins';
            $plugins[] = [
                'id'      => "$folder/-",
                'plugin'  => $folder,
                'page'    => '',
                'title'   => $folder,
                'menu'    => 'Plugins',
                'url'     => $url,
                'icon'    => $plgIcon ?? upFindPluginImage($folder, $dir) ?? ['type' => 'class', 'value' => 'fa-puzzle-piece'],
                'version' => $version,
                'author'  => $author,
                'support' => $support,
                'hasPage' => false,
                'system'  => false
            ];
        }
    };

    foreach ($plgFiles as $name => $file) {
        $info = upParsePlg($file);
        $folder = $info['name'] ?? $name;
        if ($folder === '' || !preg_match('/^[\w.\-]+$/', $folder)) {
            $folder = $name;
        }
        // Katalog bywa nazwany inaczej niż atrybut name – preferuj istniejący
        if (!is_dir("$emhttp/$folder") && is_dir("$emhttp/$name")) {
            $folder = $name;
        }
        $makeEntries($folder, $info, false);
    }

    // Katalogi bez pliku .plg – komponenty systemowe (dynamix, webGui, …)
    $claimed = array_unique(array_column($plugins, 'plugin'));
    foreach (glob("$emhttp/*", GLOB_ONLYDIR) ?: [] as $dir) {
        $folder = basename($dir);
        if (isset($plgFiles[$folder]) || in_array($folder, $claimed, true)) {
            continue;
        }
        $makeEntries($folder, [], true);
    }

    usort($plugins, fn($a, $b) => strcasecmp($a['title'], $b['title']) ?: strcmp($a['id'], $b['id']));
    return $plugins;
}
