const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 80;
async function verifyAccess(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const decode = part => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    const header = decode(parts[0]);
    const claims = decode(parts[1]);
    if (header.alg !== 'RS256' || !header.kid) return false;
    const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const issuer = `https://${team}`;
    if (claims.iss !== issuer || !(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(env.ACCESS_AUD)) return false;
    const now = Math.floor(Date.now() / 1000);
    if (!claims.exp || claims.exp <= now || (claims.nbf && claims.nbf > now + 60)) return false;
    const certResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300 } });
    if (!certResponse.ok) return false;
    const certs = await certResponse.json();
    const jwk = certs.keys?.find(key => key.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data);
  } catch { return false; }
}
export async function onRequest(context) {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'Falta configurar el binding D1 llamado DB.' }, 503);
  if (!(await verifyAccess(request, env))) return json({ error: 'Acceso no autorizado. Inicia sesión mediante Cloudflare Access.' }, 401);
  if (request.method === 'GET') {
    try {
      const [categories, products, movements] = await Promise.all([
        env.DB.prepare('SELECT id, name FROM categories ORDER BY name').all(),
        env.DB.prepare('SELECT id, name, sku, barcode, category_id AS categoryId, price, stock, min_stock AS minStock, created_at AS createdAt FROM products ORDER BY name').all(),
        env.DB.prepare('SELECT id, product_id AS productId, type, qty, note, created_at AS createdAt FROM movements ORDER BY created_at DESC LIMIT 500').all()
      ]);
      return json({ categories: categories.results, products: products.results, movements: movements.results, settings: { store: 'Mi negocio', admin: 'Administrador', theme: 'dark' } });
    } catch (e) { const msg=String(e?.message||''); return json({ error: msg.includes('no such column: barcode') ? 'La base D1 necesita la migración de códigos de barras. Ejecuta migrations/0002_product_barcode.sql una sola vez.' : 'No fue posible consultar la base de datos.' }, 500); }
  }
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Solicitud JSON inválida.' }, 400); }
  try {
    switch (body.action) {
      case 'upsertProduct': {
        const p = body.product;
        const barcode = typeof p?.barcode === 'string' ? p.barcode.trim().replace(/\s+/g, '').toUpperCase() : '';
        if (!p || !validId(p.id) || !p.name?.trim() || !validId(p.categoryId) || !Number.isFinite(+p.price) || +p.price < 0 || !Number.isInteger(+p.stock) || +p.stock < 0 || !Number.isInteger(+p.minStock) || +p.minStock < 0 || barcode.length > 64) return json({ error: 'Datos de producto inválidos.' }, 400);
        await env.DB.prepare(`INSERT INTO products (id,name,sku,barcode,category_id,price,stock,min_stock,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET name=excluded.name,sku=excluded.sku,barcode=excluded.barcode,category_id=excluded.category_id,price=excluded.price,stock=excluded.stock,min_stock=excluded.min_stock,updated_at=CURRENT_TIMESTAMP`).bind(p.id,p.name.trim(),p.sku||null,barcode||null,p.categoryId,+p.price,+p.stock,+p.minStock,p.createdAt||new Date().toISOString()).run();
        break;
      }
      case 'deleteProduct':
        if (!validId(body.id)) return json({ error: 'Identificador inválido.' }, 400);
        await env.DB.prepare('DELETE FROM products WHERE id=?').bind(body.id).run();
        break;
      case 'addCategory': {
        const c=body.category;if(!c||!validId(c.id)||!c.name?.trim())return json({error:'Categoría inválida.'},400);
        await env.DB.prepare('INSERT INTO categories (id,name) VALUES (?,?)').bind(c.id,c.name.trim()).run();break;
      }
      case 'deleteCategory':
        if (!validId(body.id)) return json({ error: 'Identificador inválido.' }, 400);
        await env.DB.prepare('DELETE FROM categories WHERE id=?').bind(body.id).run();break;
      case 'addMovement': {
        const m=body.movement;if(!m||!validId(m.id)||!validId(m.productId)||!['in','out'].includes(m.type)||!Number.isInteger(+m.qty)||+m.qty<1)return json({error:'Movimiento inválido.'},400);
        const p=await env.DB.prepare('SELECT stock FROM products WHERE id=?').bind(m.productId).first();if(!p)return json({error:'Producto no encontrado.'},404);
        const next=m.type==='in'?p.stock+m.qty:p.stock-m.qty;if(next<0)return json({error:'Existencias insuficientes.'},409);
        await env.DB.batch([
          env.DB.prepare('UPDATE products SET stock=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(next,m.productId),
          env.DB.prepare('INSERT INTO movements (id,product_id,type,qty,note,created_at) VALUES (?,?,?,?,?,?)').bind(m.id,m.productId,m.type,+m.qty,m.note||null,m.createdAt||new Date().toISOString())
        ]);break;
      }
      case 'saveSettings': break;
      default: return json({ error: 'Acción desconocida.' }, 400);
    }
    const [categories, products, movements] = await Promise.all([
      env.DB.prepare('SELECT id, name FROM categories ORDER BY name').all(),
      env.DB.prepare('SELECT id, name, sku, barcode, category_id AS categoryId, price, stock, min_stock AS minStock, created_at AS createdAt FROM products ORDER BY name').all(),
      env.DB.prepare('SELECT id, product_id AS productId, type, qty, note, created_at AS createdAt FROM movements ORDER BY created_at DESC LIMIT 500').all()
    ]);
    return json({ state: { categories: categories.results, products: products.results, movements: movements.results } });
  } catch (e) {
    const message = String(e?.message || 'Error interno');
    if (message.includes('no such column: barcode')) return json({ error: 'La base D1 necesita la migración de códigos de barras. Ejecuta migrations/0002_product_barcode.sql una sola vez.' }, 500);
    if (message.includes('UNIQUE')) return json({ error: 'Ya existe un producto con ese SKU/código de barras o una categoría con ese nombre.' }, 409);
    if (message.includes('FOREIGN KEY')) return json({ error: 'No se puede completar: hay productos o movimientos relacionados.' }, 409);
    return json({ error: 'No fue posible guardar los cambios.' }, 500);
  }
}
