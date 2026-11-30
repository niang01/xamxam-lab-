-- Boutique : fiche produit complète (gestion « type Shopify »), galerie ordonnée avec image principale, vidéos et
-- fiches techniques PDF stockées par la plateforme, variantes, produits liés et accessoires compatibles.
-- Les annonces de la marketplace existantes restent valables (shop_status NULL = règles d'origine).
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS shop_status TEXT;
ALTER TABLE market_listings DROP CONSTRAINT IF EXISTS market_listings_shop_status_check;
ALTER TABLE market_listings ADD CONSTRAINT market_listings_shop_status_check CHECK (shop_status IS NULL OR shop_status IN ('draft','published','unavailable','archived'));
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS short_description TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS subcategory TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS manufacturer TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS brand TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS promo_price_xof BIGINT;
ALTER TABLE market_listings DROP CONSTRAINT IF EXISTS market_listings_promo_check;
ALTER TABLE market_listings ADD CONSTRAINT market_listings_promo_check CHECK (promo_price_xof IS NULL OR (promo_price_xof >= 0 AND price_xof IS NOT NULL AND promo_price_xof < price_xof));
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]';
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS related JSONB NOT NULL DEFAULT '[]';
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS accessories JSONB NOT NULL DEFAULT '[]';
CREATE UNIQUE INDEX IF NOT EXISTS market_listings_seller_sku ON market_listings(seller_id, sku) WHERE sku IS NOT NULL;

ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0;
ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS is_main BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS width INT;
ALTER TABLE listing_images ADD COLUMN IF NOT EXISTS height INT;
CREATE UNIQUE INDEX IF NOT EXISTS listing_images_one_main ON listing_images(listing_id) WHERE is_main;

CREATE TABLE IF NOT EXISTS listing_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('video','datasheet')),
  mime TEXT NOT NULL CHECK (mime IN ('video/mp4','video/webm','application/pdf')),
  name TEXT NOT NULL,
  size INT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listing_files_listing ON listing_files(listing_id, kind);

-- Variante choisie au panier et à la commande ('' = article sans variante).
ALTER TABLE shop_cart_items ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT '';
ALTER TABLE shop_cart_items DROP CONSTRAINT IF EXISTS shop_cart_items_pkey;
ALTER TABLE shop_cart_items ADD PRIMARY KEY (user_id, listing_id, variant);
ALTER TABLE shop_order_items ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT '';
