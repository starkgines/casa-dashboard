# Conectar Google Calendar

El dashboard lee y escribe en **un** calendario de Google (por ejemplo, el
calendario familiar compartido). Se hace una sola vez y lleva ~10 minutos.

## 1. Crear el proyecto en Google Cloud

1. Entrá a <https://console.cloud.google.com/projectcreate> con la cuenta de
   Google dueña del calendario. Nombre: `casa-dashboard` → **Crear**.
2. Habilitá la API de Calendar:
   <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com>
   → **Habilitar**.

## 2. Pantalla de consentimiento (Google Auth Platform)

1. Andá a <https://console.cloud.google.com/auth/overview> → **Comenzar**.
2. Nombre de la app: `Casa Dashboard`. Correo de asistencia: el tuyo.
3. Público: **Externo**. Correo de contacto: el tuyo. Aceptá y **Crear**.
4. En **Público** (Audience) tocá **Publicar app** → **En producción**.

   > Importante: si la dejás en "Prueba" (Testing), Google vence el permiso
   > cada **7 días** y habría que reconectar. En producción no vence.
   > No hace falta verificación para uso personal: al conectar vas a ver
   > "Google no verificó esta app" → **Configuración avanzada** →
   > **Ir a Casa Dashboard**. Es tu propia app.

## 3. Crear las credenciales

1. Andá a **Clientes** (<https://console.cloud.google.com/auth/clients>) →
   **Crear cliente**.
2. Tipo de aplicación: **App de escritorio**. Nombre: `Casa Dashboard`.
3. Copiá el **ID de cliente** y el **Secreto del cliente**.

## 4. Ponerlas en esta máquina

Editá el archivo `.env` (en la carpeta del proyecto; no se sube a git) y agregá:

```
GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
```

Reiniciá el servidor.

## 5. Conectar desde el dashboard

1. Pantalla de pared → ⚙ **Ajustes** → **Conectar con Google**.
2. Elegí la cuenta, aceptá los permisos (ver y editar eventos; ver la lista
   de calendarios).
3. Google te manda a una dirección que empieza con
   `http://127.0.0.1:7790/api/google/volver?...`
   - Si estás en la misma máquina del servidor, se conecta sola.
   - Si estás en otra computadora (ej. la Mac), esa página **no abre**: es
     normal. Copiá la dirección completa de la barra y pegala en Ajustes →
     **Listo**.
4. Elegí el calendario. Listo: se sincroniza cada 5 minutos.

## Cómo funciona

- Se traen los eventos desde 60 días atrás hasta ~13 meses adelante.
- Lo que crean/editan/borran desde el dashboard va a Google al instante.
- Quién es el evento (Carlos/Andy/Todos), el tipo (cumple, viaje) y la cuenta
  regresiva se guardan en datos privados del evento en Google, así que no
  ensucian el título.
- Eventos que se repiten (ej. cumpleaños anuales): desde el dashboard se
  cambia el título/quién/tipo de toda la serie; la fecha se cambia en Google.
- Los eventos creados antes de conectar quedan como locales.
- Para desconectar: Ajustes → **Desconectar** (también revoca el permiso).
