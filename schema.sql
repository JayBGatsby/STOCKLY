CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sku TEXT,
  barcode TEXT,
  category_id TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
  min_stock INTEGER NOT NULL DEFAULT 0 CHECK(min_stock >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(category_id) REFERENCES categories(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku ON products(sku) WHERE sku IS NOT NULL AND sku <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode) WHERE barcode IS NOT NULL AND barcode <> '';
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY,
  product_id TEXT,
  type TEXT NOT NULL CHECK(type IN ('in','out')),
  qty INTEGER NOT NULL CHECK(qty > 0),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_movements_created ON movements(created_at DESC);

-- Datos iniciales de demostración: puedes eliminarlos después de iniciar sesión.
INSERT OR IGNORE INTO categories (id, name) VALUES
 ('cat-tech','Tecnología'), ('cat-audio','Audio'), ('cat-office','Oficina'), ('cat-access','Accesorios');
INSERT OR IGNORE INTO products (id,name,sku,category_id,price,stock,min_stock) VALUES
 ('p1','Audífonos Studio Pro','AUD-001','cat-audio',890,24,8),
 ('p2','Teclado mecánico RGB','TEC-014','cat-tech',1250,4,6),
 ('p3','Mouse inalámbrico','MOU-008','cat-tech',430,32,10),
 ('p4','Soporte ergonómico','SOP-021','cat-office',680,0,5),
 ('p5','Hub USB-C 7 en 1','HUB-007','cat-access',540,12,5),
 ('p6','Bocina portátil','BOC-003','cat-audio',720,3,6),
 ('p7','Webcam Full HD','WEB-002','cat-tech',990,17,5),
 ('p8','Organizador de cables','ORG-010','cat-access',95,48,12);
INSERT OR IGNORE INTO movements (id,product_id,type,qty,note,created_at) VALUES
 ('m1','p1','in',12,'Reposición de proveedor',datetime('now','-28 minutes')),
 ('m2','p2','out',2,'Venta en mostrador',datetime('now','-95 minutes')),
 ('m3','p5','in',8,'Compra de mercancía',datetime('now','-4 hours')),
 ('m4','p6','out',3,'Pedido #1042',datetime('now','-22 hours')),
 ('m5','p3','in',15,'Inventario inicial',datetime('now','-30 hours'));
