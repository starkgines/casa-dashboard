# Conectar Google Calendar

Hay dos formas. La recomendada es la primera.

## Opción 1 (recomendada): dirección secreta iCal — solo lectura

No necesita Google Cloud y no vence.

1. En la computadora, abrí <https://calendar.google.com> → ⚙ **Configuración**.
2. A la izquierda, en **Configuración de mis calendarios**, tocá el calendario
   familiar.
3. Bajá hasta **Integrar el calendario** y copiá la **Dirección secreta en
   formato iCal** (termina en `/basic.ics` y contiene `private-`).
4. En el dashboard: ⚙ **Ajustes** → pegala → **Conectar**.

Cómo funciona:

- Se actualiza cada 5 minutos (Google a veces tarda un poco más en publicar
  los cambios en esa dirección).
- Es de **solo lectura**: los eventos de Google se ven pero se cambian desde
  Google Calendar. Lo que se crea desde el dashboard queda guardado solo en
  el dashboard.
- Los cumpleaños y viajes se reconocen por el título ("Cumple de…",
  "Viaje…", "Vacaciones…") y tienen cuenta regresiva.
- La dirección es secreta y se guarda solo en la base local. Si se filtra,
  en Google tocá **Restablecer** y pegá la nueva.
- También sirve con iCloud u Outlook (cualquier dirección `.ics`/`webcal://`).

## Opción 2 (avanzada): conexión completa con OAuth — lectura y escritura

Requiere crear una app en Google Cloud. Google exige verificación (dominio,
política de privacidad) para publicarla; sin eso queda en modo **Prueba** y el
permiso **vence cada 7 días** (hay que reconectar desde Ajustes).

### 1. Crear el proyecto en Google Cloud

1. Entrá a <https://console.cloud.google.com/projectcreate> con la cuenta de
   Google dueña del calendario. Nombre: `casa-dashboard` → **Crear**.
2. Habilitá la API de Calendar:
   <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com>
   → **Habilitar**.

### 2. Pantalla de consentimiento (Google Auth Platform)

1. Andá a <https://console.cloud.google.com/auth/overview> → **Comenzar**.
2. Nombre de la app: `Casa Dashboard`. Correo de asistencia: el tuyo.
3. Público: **Externo**. Correo de contacto: el tuyo. Aceptá y **Crear**.
4. En **Público** (Audience) → **Usuarios de prueba** → agregá el correo de
   cada cuenta que vaya a conectar. Sin esto Google responde
   `Error 403: access_denied`.

### 3. Crear las credenciales

1. Andá a **Clientes** (<https://console.cloud.google.com/auth/clients>) →
   **Crear cliente**.
2. Tipo de aplicación: **App de escritorio**. Nombre: `Casa Dashboard`.
3. Copiá el **ID de cliente** y el **Secreto del cliente**.

### 4. Ponerlas en esta máquina

Editá el archivo `.env` (en la carpeta del proyecto; no se sube a git) y agregá:

```
GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
```

Reiniciá el servidor.

### 5. Conectar desde el dashboard

1. Pantalla de pared → ⚙ **Ajustes** → **Conexión completa con Google (avanzado)** → **Conectar con Google**.
2. Elegí la cuenta, aceptá los permisos (ver y editar eventos; ver la lista
   de calendarios).
3. Google te manda a una dirección que empieza con
   `http://127.0.0.1:7790/api/google/volver?...`
   - Si estás en la misma máquina del servidor, se conecta sola.
   - Si estás en otra computadora (ej. la Mac), esa página **no abre**: es
     normal. Copiá la dirección completa de la barra y pegala en Ajustes →
     **Listo**.
4. Elegí el calendario. Listo: se sincroniza cada 5 minutos.

### Cómo funciona

- Se traen los eventos desde 60 días atrás hasta ~13 meses adelante.
- Lo que crean/editan/borran desde el dashboard va a Google al instante.
- Quién es el evento (Carlos/Andy/Todos), el tipo (cumple, viaje) y la cuenta
  regresiva se guardan en datos privados del evento en Google, así que no
  ensucian el título.
- Eventos que se repiten (ej. cumpleaños anuales): desde el dashboard se
  cambia el título/quién/tipo de toda la serie; la fecha se cambia en Google.
- Los eventos creados antes de conectar quedan como locales.
- Para desconectar: Ajustes → **Desconectar** (también revoca el permiso).
