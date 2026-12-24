#!/bin/sh
# Fails when a server string has no finished Spanish translation.
set -eu
po=locale/es/LC_MESSAGES/django.po
before=$(mktemp)
grep '^msgid\|^msgctxt\|^msgid_plural\|^"' "$po" >"$before"
cp "$po" "$before.po"
python manage.py makemessages -l es --no-obsolete >/dev/null
missing=$(msgattrib --untranslated --no-obsolete "$po"; msgattrib --only-fuzzy --no-obsolete "$po")
cp "$before.po" "$po"
rm -f "$before" "$before.po"
if [ -n "$missing" ]; then
    echo "$missing"
    echo "Untranslated server strings above. Run 'make messages' and translate them." >&2
    exit 1
fi
msgfmt --check -o /dev/null "$po"
