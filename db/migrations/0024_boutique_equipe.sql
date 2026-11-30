-- Boutique : équipe du vendeur (gérant, préparateur, gestionnaire de stock), fournisseurs, prix d'achat déclarés,
-- mouvements de stock tracés. Aucun prix ni fournisseur n'est créé par la plateforme : tout est saisi par le vendeur.
CREATE TABLE IF NOT EXISTS shop_staff (
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('manager','preparer','stock')),
  added_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (seller_id, user_id),
  CHECK (seller_id <> user_id)
);
CREATE INDEX IF NOT EXISTS shop_staff_user ON shop_staff(user_id);

CREATE TABLE IF NOT EXISTS shop_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  contact TEXT, phone TEXT, email TEXT, address TEXT, note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_suppliers_seller ON shop_suppliers(seller_id);

-- Prix d'achat relevé chez un fournisseur (saisi, daté, avec sa source : devis, facture…).
CREATE TABLE IF NOT EXISTS shop_supplier_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES shop_suppliers(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  unit_cost_xof BIGINT NOT NULL CHECK (unit_cost_xof >= 0),
  min_qty INT CHECK (min_qty IS NULL OR min_qty > 0),
  lead_days INT CHECK (lead_days IS NULL OR lead_days >= 0),
  source TEXT NOT NULL CHECK (char_length(source) BETWEEN 2 AND 200),
  noted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  noted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_supplier_prices_listing ON shop_supplier_prices(listing_id, noted_at DESC);

-- Journal des mouvements de stock (réception fournisseur, inventaire, casse…) ; les ventes restent tracées par les commandes.
CREATE TABLE IF NOT EXISTS shop_stock_moves (
  id BIGSERIAL PRIMARY KEY,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  delta INT NOT NULL CHECK (delta <> 0),
  kind TEXT NOT NULL CHECK (kind IN ('receipt','inventory','loss','correction')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 2 AND 300),
  supplier_id UUID REFERENCES shop_suppliers(id) ON DELETE SET NULL,
  by_user UUID REFERENCES users(id) ON DELETE SET NULL,
  quantity_after INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_stock_moves_listing ON shop_stock_moves(listing_id, created_at DESC);
