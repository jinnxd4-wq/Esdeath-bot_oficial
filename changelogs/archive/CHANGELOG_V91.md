# Esdeath v2.6.91 — fusión de la línea de Jinn con los arreglos de Lucy

Base: el bot que entregó Jinn el 2026-12-05 (su v2.6.89 sobre la 88):
- `lib/crashGuard.js`: un ENOSPC o un error transitorio de red ya NO
  reinicia el proceso (antes cada ENOSPC = reinicio y subs mudos);
  limpieza de emergencia al instante y motivo en `data/last-crash.json`.
- `lib/tmpDir.js`: los temporales van a `<bot>/tmp` (volumen grande),
  no al /tmp pequeño del contenedor — esa era la raíz del ENOSPC con
  20 GB libres en el volumen.
- Pairing con perfil de navegador de escritorio mientras no está
  vinculado (pairingBrowser) + `chooseLinkMethod` corregido.
- Sonda activa en sub-bots cada ~5 min; sesión tras 3×401/403 se copia
  a `auth_info_subbots_perdidas/` antes de borrarse.
- Menú/listas: atajo nativo del fork primero, armado manual de
  respaldo, texto numerado al final. Álbum y packs nativos del fork
  con respaldo. `tapInfo()` desenvuelve toques con mensajes
  temporales. Nuevo comando owner `!probarbotones` (5 estilos).
- `tools/verify-baileys.js` contra la librería real instalada.
- diskGuard: lectura cada 2 min, poda de `auth_info_backup_*`.

Añadido en la fusión (2.6.91):
- El código de vinculación se pide al llegar el qr (no a los 3 s) y
  si el socket se cae durante el pairing, la reconexión manda un
  código NUEVO al chat que pidió `!code`; limpieza a los 5 min.
- diskGuard barre también `temp_stickers/` (>2 h; 30 min en crítico)
  y `.cache/` (>7 días; 24 h en crítico).

Tests: test:plus completo en verde (incluye crashGuard89, diskFull89
y pairing89) + test:ai; verify-baileys 47 ✔ (el ✖ de
proto.Message.ViewOnceMessage no afecta: el bot no usa ese tipo).
Arranque local OK. Sin probar contra WhatsApp real: los botones se
validan en vivo con `!probarbotones`.
