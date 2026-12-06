<?php
// Test skanera wtyczek na sztucznym drzewie katalogów Unraid.  Uruchom: php tests/test_scan.php
require __DIR__ . '/../usr/local/emhttp/plugins/ulubione/include/lib.php';

$fail = 0;
function check(bool $ok, string $msg): void {
    global $fail;
    echo ($ok ? "PASS " : "FAIL ") . $msg . "\n";
    if (!$ok) $fail++;
}

$tmp = sys_get_temp_dir() . '/ulubione-test-' . getmypid();
$em = "$tmp/emhttp/plugins"; $log = "$tmp/log"; $boot = "$tmp/boot";
foreach ([$em, $log, $boot] as $d) mkdir($d, 0755, true);

function plg(string $dir, string $name, string $extra = '', string $ver = '2026.01.01'): void {
    file_put_contents("$dir/$name.plg", <<<X
<?xml version='1.0' standalone='yes'?>
<!DOCTYPE PLUGIN [ <!ENTITY name "$name"> <!ENTITY version "$ver"> ]>
<PLUGIN name="&name;" author="Tester" version="&version;" $extra>
<FILE Name="/tmp/x"><INLINE>a &amp;&amp; b</INLINE></FILE>
</PLUGIN>
X);
}
function page(string $em, string $plugin, string $name, string $header): void {
    @mkdir("$em/$plugin", 0755, true);
    file_put_contents("$em/$plugin/$name.page", $header . "\n---\n<?php echo 1;?>\n");
}

// 1. zwykła wtyczka ze stroną w Settings/Utilities
plg($boot, 'plugA'); page($em, 'plugA', 'PlugA', "Menu=\"Utilities\"\nTitle=\"Plug A\"\nIcon=\"fa-bolt\"");
// 2. wtyczka z Type=xmenu i podstroną (parent pomijany tylko dla podstrony)
plg($log, 'plugB'); page($em, 'plugB', 'PlugB', "Menu=\"Settings\"\nTitle=\"Plug B\"\nType=\"xmenu\"");
page($em, 'plugB', 'PlugBSub', "Menu=\"PlugB:1\"\nTitle=\"Sub\"");
// 3. wtyczka bez strony, z launch
plg($boot, 'plugC', 'launch="Tools/Foo" icon="star"');
// 4. wtyczka bez strony i bez launch, z niebezpiecznym launch
plg($boot, 'plugD', 'launch="../../etc/passwd"');
// 5. własna zakładka (Tasks) + tylko Buttons (pominięta)
plg($boot, 'plugE'); page($em, 'plugE', 'PlugE', "Menu=\"Tasks:70\"\nTitle=\"Plug E\"\nType=\"xmenu\""); page($em, 'plugE', 'PlugEBtn', "Menu=\"Buttons\"\nTitle=\"btn\"");
// 6. komponent systemowy bez .plg
page($em, 'dynamix', 'Display', "Menu=\"Settings\"\nTitle=\"Display Settings\"");
// 7. ten sam plik .plg w obu katalogach (duplikat nie może dublować wpisów)
plg($log, 'plugA'); 
// 8. uszkodzony XML – fallback regex
file_put_contents("$boot/plugBroken.plg", "<?xml version='1.0'?>\n<!DOCTYPE PLUGIN [ <!ENTITY version \"9.9\"> ]>\n<PLUGIN name=\"plugBroken\" version=\"&version;\" author=\"X\">\n<oops>\n</PLUGIN>");

$all = upScanInstalledPlugins($em, [$log, $boot]);
$by = [];
foreach ($all as $p) $by[$p['id']] = $p;

check(isset($by['plugA/PlugA']) && $by['plugA/PlugA']['url'] === '/Settings/PlugA', 'plugA: URL /Settings/PlugA');
check(count(array_filter($all, fn($p) => $p['plugin'] === 'plugA')) === 1, 'plugA: brak duplikatów');
check(($by['plugA/PlugA']['version'] ?? '') === '2026.01.01' && $by['plugA/PlugA']['author'] === 'Tester', 'plugA: wersja i autor z encji XML');
check(($by['plugA/PlugA']['icon']['value'] ?? '') === 'fa-bolt', 'plugA: ikona z nagłówka .page');
check(isset($by['plugB/PlugB']) && !isset($by['plugB/PlugBSub']), 'plugB: xmenu widoczny, podstrona ukryta');
check(isset($by['plugC/-']) && $by['plugC/-']['url'] === '/Tools/Foo' && !$by['plugC/-']['hasPage'], 'plugC: wtyczka bez strony → launch');
check(($by['plugC/-']['icon']['value'] ?? '') === 'fa-star', 'plugC: ikona z atrybutu icon');
check(isset($by['plugD/-']) && $by['plugD/-']['url'] === '/Plugins', 'plugD: niebezpieczny launch → /Plugins');
check(isset($by['plugE/PlugE']) && $by['plugE/PlugE']['url'] === '/PlugE' && !isset($by['plugE/PlugEBtn']), 'plugE: Tasks → /PlugE, Buttons pominięty');
check(isset($by['dynamix/Display']) && $by['dynamix/Display']['system'] === true, 'dynamix: oznaczony jako system');
check(isset($by['plugBroken/-']) && $by['plugBroken/-']['version'] === '9.9', 'plugBroken: fallback regex z encją');
check(count(array_filter($all, fn($p) => !$p['system'])) === 6, 'liczba wtyczek (nie-systemowych) = 6, jest ' . count(array_filter($all, fn($p) => !$p['system'])));

// konfiguracja
$cfgFile = "$tmp/favorites.json";
$cfg = upLoadConfig($cfgFile);
check($cfg['settings']['showSystem'] === false && $cfg['favorites'] === [], 'config: wartości domyślne');
$favs = upSanitizeFavorites([['id' => 'a/b', 'alias' => ' X '], ['id' => 'a/b'], ['id' => ''], 'zly', ['id' => 'c/-', 'category' => '']]);
check(count($favs) === 2 && $favs[0]['alias'] === 'X' && $favs[1]['category'] === 'Ogólne', 'favorites: sanityzacja i deduplikacja');
$cfg['favorites'] = $favs;
check(upSaveConfig($cfgFile, $cfg) && upLoadConfig($cfgFile)['favorites'] === $favs, 'config: zapis i odczyt');

exec('rm -rf ' . escapeshellarg($tmp));
echo $fail ? "\n$fail test(ów) NIEUDANYCH\n" : "\nWszystkie testy OK\n";
exit($fail ? 1 : 0);
