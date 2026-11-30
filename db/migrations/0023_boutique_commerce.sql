-- Boutique : codes promotionnels par vendeur, collections, remboursement déclaré (hors plateforme : aucun encaissement).
CREATE TABLE IF NOT EXISTS shop_discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9_-]{3,24}$'),
  kind TEXT NOT NULL CHECK (kind IN ('percent','amount')),
  value BIGINT NOT NULL CHECK (value > 0),
  min_total_xof BIGINT NOT NULL DEFAULT 0 CHECK (min_total_xof >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  max_uses INT CHECK (max_uses IS NULL OR max_uses > 0),
  uses INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kind <> 'percent' OR value <= 90),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_discounts_code ON shop_discounts(seller_id, code);

ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS discount_code TEXT;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS discount_xof BIGINT NOT NULL DEFAULT 0;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS refund_xof BIGINT;
ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_status_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_status_check CHECK (status IN ('placed','confirmed','shipped','delivered','cancelled','refused','return_requested','returned','return_refused','refunded'));

CREATE TABLE IF NOT EXISTS shop_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
  description TEXT,
  items JSONB NOT NULL DEFAULT '[]',
  published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_collections_seller ON shop_collections(seller_id);
