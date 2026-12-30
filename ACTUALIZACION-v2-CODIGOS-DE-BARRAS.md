# STOCKLY v2 — Escáner desde el celular

## Qué cambió

- Botón **Escanear** visible en móvil y **Escanear código** en el catálogo.
- Cámara trasera desde el navegador; también hay captura manual del código si la cámara no está disponible.
- Reconoce códigos ya vinculados y permite registrar entradas o salidas con cantidad y nota.
- Los movimientos actualizan el stock y el historial.
- Si el código es nuevo, permite vincularlo a un producto existente o crear un producto nuevo con el código precargado.
- Los códigos se guardan en el catálogo y se exportan en el CSV.
- Se añadió la columna `barcode` a D1 y una migración para bases existentes.

## Actualizar tu repositorio

1. Descarga y descomprime `STOCKLY-inventario-v2-camara.zip`.
2. Sustituye en la raíz de tu repositorio los archivos y carpetas del paquete (`index.html`, `app.js`, `styles.css`, `functions/`, `schema.sql`, `migrations/`, etc.).
3. Si tu base D1 ya existía antes de esta versión, haz primero un respaldo y ejecuta **una sola vez** el archivo `migrations/0002_product_barcode.sql` desde la consola SQL de esa base. No ejecutes esa migración si todavía no existe una base D1, o si la columna `barcode` ya está creada.
4. Sube los cambios a GitHub y deja que Cloudflare Pages genere un nuevo despliegue.
5. Abre el sitio desde el teléfono usando su dirección HTTPS y prueba con un producto de prueba.

## Prueba rápida

- En Productos, pulsa **Escanear código**.
- Autoriza la cámara y apunta al código de barras.
- Si STOCKLY ya conoce el código, elige Entrada o Salida y la cantidad.
- Si todavía no conoce el código, vincúlalo a un producto del catálogo o crea uno nuevo.

**Importante:** el lector obtiene el número del código; no consulta automáticamente una base mundial para descubrir nombre y precio. La primera vez hay que vincular el código a un producto. El acceso a la cámara necesita HTTPS y permiso del navegador; el lector se descarga desde un CDN y necesita conexión a Internet.
