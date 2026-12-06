<?php
// Sprawdza, że ulubione.plg po rozpakowaniu daje pliki identyczne ze źródłami (z wersją).
$root = dirname(__DIR__);
$plg = "$root/ulubione.plg";
$version = trim(file_get_contents("$root/VERSION"));
$xml = simplexml_load_file($plg, 'SimpleXMLElement', LIBXML_NOENT | LIBXML_NONET);
$fail = 0;
$n = 0;
foreach ($xml->FILE as $f) {
    $name = (string)$f['Name'];
    if ($name === '') continue;
    $n++;
    $rel = substr($name, strlen('/usr/local/emhttp/plugins/ulubione/'));
    $src = str_replace('@VERSION@', $version, file_get_contents("$root/usr/local/emhttp/plugins/ulubione/$rel"));
    $same = trim((string)$f->INLINE) === trim($src);
    echo ($same ? 'PASS ' : 'FAIL ') . $rel . "\n";
    $fail += $same ? 0 : 1;
}
$okVer = (string)$xml['version'] === $version;
echo ($okVer ? 'PASS ' : 'FAIL ') . "wersja w .plg = $version\n";
$fail += $okVer ? 0 : 1;
echo ($n === 6 ? 'PASS ' : 'FAIL ') . "liczba plików: $n\n";
$fail += $n === 6 ? 0 : 1;
exit($fail ? 1 : 0);
