# STOCKLY — Inventario inteligente

Aplicación web de inventario con interfaz responsive, dashboard, catálogo, categorías, movimientos, reportes, exportación CSV y respaldo JSON.

## Ejecutar localmente

Es una aplicación estática: abre `index.html` o utiliza un servidor local (`python -m http.server 8000`). En modo demostración guarda cambios en `localStorage`.

## Conectar Cloudflare D1

1. Crea una base de datos D1 en Cloudflare.
2. Ejecuta el contenido de `schema.sql` en la consola SQL de D1.
3. En Cloudflare Pages > Settings > Functions > D1 database bindings, crea un binding con variable `DB` y selecciona esa base de datos.
4. En Pages > Settings > Variables and Secrets, configura `ACCESS_TEAM_DOMAIN` (por ejemplo, `mi-equipo.cloudflareaccess.com`) y `ACCESS_AUD` (el Application Audience Tag de tu aplicación Access).
5. Crea una aplicación Cloudflare Access para proteger la ruta `/api/*` de tu dominio y permite únicamente a los usuarios autorizados. El backend valida el JWT de Access antes de leer o modificar D1.
6. Despliega de nuevo el proyecto. La función `functions/api/data.js` sirve `/api/data`. Sin D1 y sin Access correctamente configurados, la interfaz se mantiene en modo demostración local. Esta primera versión está planteada para una instancia privada de un solo negocio.

## Publicar en Cloudflare Pages desde GitHub

- Framework preset: None
- Build command: (vacío)
- Build output directory: `/` (directorio raíz del proyecto)
- Root directory: `/` si `index.html`, `styles.css`, `app.js`, `schema.sql` y `functions/` están en la raíz del repositorio.

Cloudflare Pages Functions requiere que `functions/` esté en la raíz del proyecto publicado.

## Notas

- Si D1 no está configurada, la interfaz funciona en modo demostración con datos locales del navegador.
- No se deben introducir datos sensibles en el modo demostración.
- La API exige un JWT válido de Cloudflare Access. Configura `ACCESS_TEAM_DOMAIN` y `ACCESS_AUD` como secretos/variables de Pages y protege `/api/*`; no publiques datos reales sin esta configuración.
- El nombre y los productos iniciales son datos ficticios de muestra.
