# Mood Tracker API

API NestJS con Swagger, validación de solicitudes, contraseñas con bcrypt y tokens JWT. Guarda usuarios, perfiles y registros diarios en SQLite local mediante sql.js. Cada usuario accede únicamente a sus propios registros.

## Desarrollo

```bash
npm install
npm run build
npm start
```

La API escucha en `0.0.0.0:3000`; Swagger está en `http://localhost:3000/api` y OpenAPI JSON en `/api-json`. El frontend de desarrollo usa un proxy para evitar CORS. Para acceso directo desde otro origen, establece `FRONTEND_ORIGIN` con una lista de orígenes separados por comas. Opcionalmente configura `PORT` y `JWT_SECRET`. Sin `JWT_SECRET`, se genera una clave local persistente en `data/jwt-secret`. Respalda esa clave y `data/mood.sqlite` juntos; no los subas a Git.

La base de datos y la clave en disco están pensadas para desarrollo local y una sola instancia. Antes de producción se requieren HTTPS, una base de datos gestionada con migraciones y respaldo, gestión de secretos, una estrategia de sesiones adecuada, límites de solicitudes y endurecimiento de seguridad. No expongas Swagger públicamente sin evaluar el acceso.
