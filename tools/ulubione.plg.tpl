<?xml version='1.0' standalone='yes'?>
<!DOCTYPE PLUGIN [
  <!ENTITY name      "ulubione">
  <!ENTITY author    "alaxae1">
  <!ENTITY version   "@VERSION@">
  <!ENTITY launch    "Settings/Ulubione">
  <!ENTITY gitURL    "https://raw.githubusercontent.com/alaxae1/Ulubione-plugin-Unraid/main">
  <!ENTITY pluginURL "&gitURL;/ulubione.plg">
  <!ENTITY emhttp    "/usr/local/emhttp/plugins/&name;">
  <!ENTITY config    "/boot/config/plugins/&name;">
]>

<PLUGIN name="&name;" author="&author;" version="&version;" launch="&launch;" pluginURL="&pluginURL;" support="https://github.com/alaxae1/Ulubione-plugin-Unraid/issues" icon="star" min="6.10.0">

<CHANGES>
@CHANGES@
</CHANGES>

<FILE Run="/bin/bash">
<INLINE>
mkdir -p "&emhttp;/include"
mkdir -p "&emhttp;/assets"
mkdir -p "&config;"

# Migracja konfiguracji z poprzednich wersji wtyczki
if [ -f "/boot/config/plugins/ulubione.pluginy/favorites.json" ] &amp;&amp; [ ! -f "&config;/favorites.json" ]; then
  cp "/boot/config/plugins/ulubione.pluginy/favorites.json" "&config;/favorites.json"
elif [ -f "/boot/config/plugins/plugin.favorites/favorites.json" ] &amp;&amp; [ ! -f "&config;/favorites.json" ]; then
  cp "/boot/config/plugins/plugin.favorites/favorites.json" "&config;/favorites.json"
fi

# Czyszczenie starych katalogów i wpisów .plg (nazwy historyczne)
rm -rf "/usr/local/emhttp/plugins/ulubione.pluginy"
rm -f "/boot/config/plugins/ulubione.pluginy.plg"
rm -f "/var/log/plugins/ulubione.pluginy.plg"

rm -rf "/usr/local/emhttp/plugins/plugin.favorites"
rm -f "/boot/config/plugins/plugin.favorites.plg"
rm -f "/var/log/plugins/plugin.favorites.plg"
</INLINE>
</FILE>

@FILES@

<FILE Run="/bin/bash" Method="remove">
<INLINE>
rm -rf "&emhttp;"
# Konfiguracja (ulubione) w &config; jest ZACHOWANA – usuń ją ręcznie, jeśli nie jest już potrzebna.
echo "Wtyczka Ulubione została usunięta. Konfiguracja pozostała w &config;"
</INLINE>
</FILE>

</PLUGIN>
