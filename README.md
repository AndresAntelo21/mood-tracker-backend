# Mood Tracker API

API NestJS con Swagger, cuentas y registros diarios. En desarrollo local usa SQLite; con `DATABASE_URL` usa PostgreSQL, por ejemplo en Supabase.

## Desarrollo local

```bash
npm install
npm test
npm run build
npm start
```

La API escucha en `0.0.0.0:3000`; Swagger está en `http://localhost:3000/api`. Sin `DATABASE_URL`, los datos y la clave local quedan en `data/`, que Git ignora. Para usar PostgreSQL también en local, define `DATABASE_URL` y `JWT_SECRET` como variables de entorno. `JWT_SECRET` debe tener al menos 32 bytes.

## Supabase y Vercel

1. Crea un proyecto en Supabase y aplica `migrations/001_initial.sql` desde el SQL Editor. La migración crea tablas separadas y habilita RLS; estas tablas están destinadas al backend, no al acceso anónimo desde el navegador.
2. En el panel **Connect** de Supabase, copia la cadena de conexión del **Transaction pooler** y sustituye el marcador de contraseña. Codifica en URL los caracteres especiales de la contraseña.
3. En las variables de entorno del proyecto **backend** de Vercel, establece `DATABASE_URL` con esa cadena y `JWT_SECRET` con un valor aleatorio persistente de al menos 32 bytes. No compartas ni subas estos valores al repositorio. Si la conexión requiere una CA propia, configura opcionalmente `DATABASE_CA_CERT` con el certificado PEM. No desactives la verificación TLS en producción.
4. Vuelve a desplegar el backend y comprueba `/api-json` y el registro/inicio de sesión desde el frontend. La URL de producción del frontend ya está permitida por CORS. Para orígenes adicionales, usa `FRONTEND_ORIGIN` como lista separada por comas.

La base SQLite local no se migra automáticamente a Supabase. Los datos que ya existan en ella permanecen en la computadora hasta realizar una migración explícita. `npm test` comprueba ambos adaptadores; PostgreSQL se simula con pg-mem, por lo que también es necesario verificar la conexión y el esquema contra el proyecto real de Supabase.

Para producción aún deben revisarse, entre otros aspectos, la gestión de sesiones, los límites de solicitudes, los respaldos y el acceso a Swagger.
