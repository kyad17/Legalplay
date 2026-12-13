# LegalPlay · Prototipo local y en línea

Prototipo web 2D para probar el tablero, personajes, preguntas de opción múltiple y partidas entre dispositivos.

## Ejecutar en esta computadora

1. Instalar Node.js 22.9 o superior.
2. Abrir PowerShell dentro de esta carpeta.
3. Ejecutar `npm install` si es la primera vez.
4. Ejecutar `npm start`.
5. Abrir <http://localhost:3000>.

Si el puerto 3000 está ocupado, usar otro puerto:

```powershell
$env:PORT=3002
npm start
```

Luego abrir <http://localhost:3002>.

## Instalar como aplicación

LegalPlay incluye manifiesto, iconos y un service worker para instalarse como una aplicación web (PWA) desde un navegador compatible. En Android, abre la URL HTTPS en Chrome y usa **Instalar aplicación** o **Añadir a pantalla de inicio**. En iPhone, abre la URL en Safari y usa **Compartir → Añadir a pantalla de inicio**. Durante el desarrollo, `localhost` también permite probar la instalación; para otros dispositivos se necesita publicar por HTTPS. Las partidas, el login y la sincronización online necesitan conexión y el servidor activo.

La APK de prueba se empaqueta con Capacitor y carga la versión HTTPS de LegalPlay publicada en Render.

### APK de prueba para Android

El repositorio incluye un flujo de GitHub Actions que compila una APK de depuración al subir cambios Android a `main`. En GitHub, abre **Actions → Build Android APK**, entra al último proceso exitoso y descarga el artefacto **LegalPlay-APK**. Esta APK abre la versión HTTPS publicada en Render dentro de la app; necesita conexión a Internet y el servicio Render activo. Los cambios de la web se actualizan en Render sin reinstalarla. Es una compilación de prueba; una versión para distribuir en Google Play requiere firma de lanzamiento y una configuración de publicación.

## Probar online en la misma red Wi-Fi

1. Iniciar el servidor en la computadora anfitriona, por ejemplo en el puerto 3002.
2. Abrir `http://localhost:3002` en esa computadora.
3. Elegir modo, capacidad de 2 a 6 personas y personaje; crear una sala en línea.
4. En cada otro dispositivo conectado a la misma red, abrir `http://IP-DE-LA-COMPUTADORA:3002`.
5. Escribir alias, escoger otro personaje e ingresar el código de sala.
6. Cuando se complete la cantidad elegida, el anfitrión inicia la partida.

Para ver la IP local de la computadora anfitriona, ejecutar `ipconfig` en PowerShell y usar la dirección IPv4 de la conexión Wi-Fi. El juego actual crea salas temporales en memoria; cerrar el servidor termina esas salas.

## Incluye

- Seis personajes seleccionables: Sócrates, Montesquieu, Rousseau, Aristóteles, Kelsen y Maquiavelo.
- Tamaño de mesa configurable de 2 a 6 jugadores en partidas locales y en línea.
- Salas privadas por código, selección de personaje sin duplicados y marcador sincronizado.
- Dados y movimiento sincronizados; el reloj empieza al abrir la pregunta.
- Respuestas validadas por el servidor en partidas en línea.
- Banco de 60 preguntas, con 15 por categoría y cuatro opciones cada una.
- Resultados con clave, explicación y fundamento; ayudas 50/50, pista, tiempo extra, segundo intento, cambio de pregunta y doble puntaje.

## Pendiente

- El juego en línea es para pruebas en una red local; aún no está publicado en un servidor de Internet.
- Las cuentas requieren activar confirmación de correo en Supabase y colocar la clave pública del proyecto en `.env`.
- Ejecutar una vez `supabase/schema.sql` desde el SQL Editor del proyecto Supabase para crear perfiles, partidas y políticas RLS.
- El historial se conserva en el dispositivo para invitados y en la cuenta Supabase de quien inició sesión; el historial compartido entre participantes todavía no está consolidado.
- No hay recompensas.
- Las referencias jurídicas importadas necesitan revisión docente y verificación de vigencia antes de publicar.

## Archivos principales

- `cards.json`: banco que usa y valida el servidor.
- `public/question-bank.json`: banco de la práctica local en el navegador.
- `public/app.js` y `public/styles.css`: interfaz y juego.
- `server.js`: Express, Socket.IO, salas temporales y validación de partidas en línea.

## Preparar Supabase Auth y la base de datos

1. Copiar `.env.example` como `.env` y pegar en `SUPABASE_ANON_KEY` la clave pública **anon / publishable** del proyecto. No pegar la clave `service_role` ni `secret`.
2. En Supabase, abrir **SQL Editor**, ejecutar `supabase/schema.sql`.
3. En **Authentication → URL Configuration**, permitir las URL de retorno que uses, por ejemplo `http://localhost:3000/**` y `http://localhost:3002/**` para pruebas locales (y la URL de producción al publicar). La confirmación de correo y la recuperación de contraseña regresan a la app.
4. En **Authentication → Providers → Email**, activar **Confirm email**. Supabase enviará el enlace de verificación al registrarse; no hace falta que la aplicación almacene o envíe contraseñas.
5. Opcional: en **Authentication → Email Templates → Confirm signup**, personalizar asunto y contenido con `supabase/email-confirmation-template.html`. El asunto sugerido está escrito al inicio del archivo.
6. Reiniciar `npm start`. Ahora el login aparece antes de entrar al juego, al historial o a personajes; las cuentas nuevas deben confirmar el correo antes de iniciar sesión.

El nombre pedido al registrarse será el alias inicial. Desde **Cuenta → Tu alias de jugador** se puede guardar otro alias; si se borra, el juego vuelve a usar el nombre de la cuenta (o el nombre anterior a `@` del correo en cuentas antiguas). El acceso se realiza con el correo registrado y la contraseña. **Olvidé mi contraseña** envía un enlace al correo; para cambiar la clave, la URL de retorno debe estar permitida en Supabase.

El modo invitado permite jugar partidas locales sin cuenta; no habilita salas online ni guarda el historial. Iniciar sesión con Supabase habilita las salas online y el historial. La clave pública se expone en el navegador por diseño y el acceso a las filas se limita con políticas RLS.

Audio files used by the prototype are stored in `public/audio/`. Background music is Kevin MacLeod's “Hall of the Mountain King”; sound levels are controlled in the app's gear menu and saved in the current browser.
