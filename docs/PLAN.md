Plan — Casa Dashboard

Decisión: app propia y liviana (Bun + TypeScript + React + SQLite) en vez de
adaptar el fork de The Burrow (~130 mil líneas atadas a su estética, roles de
niños/padres y textos en inglés). Se reutilizan ideas: tareas recurrentes con
monedas, cuentas regresivas, pantalla de pared 1920×1080, mockup-first.

Decisiones de la entrevista
- Hosting: provisional en la máquina Linux de la casa. Pantalla: aún no
  definida (diseñar para navegador; escala a cualquier tamaño).
- Módulos: calendario (+ cumpleaños), tareas con recompensas, compras + cena,
  fotos, notas, música, tarjetas de inglés, clima. Sin mapa ni Home Assistant.
- Calendario: Google Calendar familiar.
- Fotos: álbum compartido por enlace de Google Photos (no oficial) → carpeta
  local. Respaldo: Picker API oficial.
- Música: sin parlantes inteligentes; YouTube embebido en el equipo.
- Idioma: español. Clima: Open-Meteo, °C.
- Hogar: 2 adultos, bebé en camino (agregar desde la app más adelante).
- Tareas: gamificadas entre adultos; canjes los aprueba la otra persona.
- Tarjetas: palabras y frases en inglés.
- Diseño: cálido y hogareño, terracota + oliva + crema, Nunito, ramitas
  ilustradas, calendario protagonista, modo noche automático.

Fases
 1. [hecho] Base: servidor, SQLite, pared de inicio (reloj, clima real,
    semana, cuentas regresivas, tareas, cena, nota, música), tablero de
    tareas, nueva tarea, premios y canjes, nuevo evento, feriados PY, modo
    noche, pruebas.
 2. [hecho] Calendario: vista mes con agenda del día, editar/borrar eventos,
    eventos de varios días (viajes), sincronización con Google Calendar en
    ambos sentidos (OAuth + PKCE, cada 5 min). Guía: docs/GOOGLE.md.
    Elegido por la familia: dirección secreta iCal (solo lectura, no vence),
    porque publicar la app OAuth exige verificación de Google y en modo
    prueba el permiso vence cada 7 días. OAuth queda como opción avanzada.
 3. [hecho] Compras y menú semanal en la pared (/pared/compras): lista por
    sección, cenas de 7 días con ingredientes que pasan a la lista, platos
    recientes. Versión celular (/celular): elegir persona, inicio, agenda de
    3 semanas, mis tareas, compras/menú, premios y aprobaciones.
 4. Fotos: sincronizar álbum compartido de Google Photos a var/fotos;
    tarjeta "un día como hoy" y diario de fotos como protector de pantalla.
 5. Inglés: mazos con repetición espaciada (ts-fsrs), tarjeta del día,
    pronunciación con la voz del navegador.
 6. Pulido: PIN opcional, agregar personas desde la app (bebé), editar
    tareas/premios, respaldo/exportación de la base, servicio systemd.

Estado al 2026-12-04 (para retomar)
- Hechas las fases 1, 2 y 3. Próxima: fase 4 (fotos del álbum compartido de
  Google Photos → var/fotos; tarjeta "un día como hoy" y diario de fotos
  como protector de pantalla).
- Calendario conectado por dirección secreta iCal (calendario "Familia").
  La conexión OAuth existe pero no se usa (Google exige verificación).
- Datos reales solo en la máquina: data/familia.local.json, .env (clima San
  Lorenzo + credenciales OAuth sin usar), var/casa.sqlite. Nada de eso va a git.
- Arrancar el servidor (todavía no hay servicio automático, fase 6):
    cd ~/Projects/casa-dashboard && bun run dev      # desarrollo
    cd ~/Projects/casa-dashboard && bun run start    # uso diario
  Pared: http://192.168.100.214:7790/pared · Celular: http://192.168.100.214:7790
- Verificar antes de cada commit: bun test && bun run check.
- Pendientes chicos: playlists de YouTube (pasar links), revisar en un iPhone
  real, posibles feriados duplicados si el calendario de Google los incluye.
- Pruebas en el navegador: usar una base aparte (CASA_DB=... CASA_PUERTO=7791)
  para no tocar los datos de la familia.
