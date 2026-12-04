# Casa Dashboard

Dashboard familiar **local-first** para una pantalla en la casa (y el celular):
calendario de la semana, tareas con recompensas, cena, notas, clima, música y
—muy pronto— fotos del álbum y tarjetas para aprender inglés.

Todo corre en una máquina de la casa, sin suscripciones ni nube. Los datos se
guardan en SQLite y los datos personales nunca se suben a git.

Inspirado en [The Burrow](https://github.com/theNetworkChuck/the-burrow) (MIT)
de NetworkChuck y en el Skylight Calendar.

## Qué hay hoy

- **Pantalla de pared** (`/pared`, 1920×1080 que se escala a cualquier pantalla)
  - Reloj, fecha y clima real (Open-Meteo, sin cuenta).
  - Semana grande con eventos por persona, cumpleaños y feriados de Paraguay
    (incluida Semana Santa).
  - Cuentas regresivas (cumpleaños, Navidad, eventos marcados).
  - Tareas de hoy con **Estrellitas**: por persona, “cualquiera de los dos” o
    **por turnos** (se alternan solas).
  - Tablero de tareas, racha de días completos y resumen semanal.
  - Tienda de premios: se canjea con Estrellitas y lo **aprueba la otra persona**.
  - Cena de hoy/mañana, nota pegada y música de YouTube en el mismo equipo.
  - Calendario por mes con agenda del día; editar y borrar eventos; viajes de
    varios días.
  - **Google Calendar**: por dirección secreta iCal (solo lectura, sin Google Cloud)
    o conexión completa OAuth (avanzado). Ver [docs/GOOGLE.md](docs/GOOGLE.md).
  - Modo noche automático (21:00–6:00).
  - Compras y menú semanal: ingredientes de la cena pasan a la lista.
- **Celular** (`/celular`, o `/` desde un teléfono): inicio, agenda, mis
  tareas, compras/menú y premios. Cada uno elige quién es una vez.

## Empezar

Requiere [Bun](https://bun.sh) 1.2+.

```bash
bun install
cp .env.example .env                                   # ajustar ciudad y red
cp data/familia.example.json data/familia.local.json   # tu familia (no se sube a git)
bun run dev                                            # http://localhost:7790/pared
```

- `data/familia.local.json`: nombres, colores (`terracota`, `oliva`, `mostaza`,
  `salvia`, `ciruela`, `cielo`), cumpleaños, tareas y premios iniciales, y
  playlists de YouTube. Las tareas y premios se cargan **solo la primera vez**;
  después se editan desde la app.
- Forzar tema para probar: `/pared?tema=noche` o `?tema=dia`.

## Seguridad

Pensado para la red de la casa. La API solo responde a IPs locales
(`127.0.0.1`, `10.x`, `172.16–31.x`, `192.168.x`). No lo expongas a Internet.

## Desarrollo

```bash
bun test        # pruebas
bun run check   # tipos (tsc)
```

Estructura:

```
server/        Bun.serve + API JSON + SQLite (bun:sqlite)
  modulos/     tareas, eventos (calendario/feriados), google, clima, casa (compras, cena, notas)
client/        React 19, sin framework de rutas
  pared/       pantallas de la pared
  estilos/     tokens.css (paleta y temas), base.css, pared.css
data/          familia.example.json (plantilla pública)
docs/PLAN.md   decisiones y próximos pasos
```

## Licencia

MIT. Ver [LICENSE](LICENSE).
