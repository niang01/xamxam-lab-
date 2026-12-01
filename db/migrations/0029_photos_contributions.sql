-- Photos de composants proposées par les membres (prises par eux-mêmes ou sous licence libre, source citée).
-- Publiées uniquement après contrôle d'un administrateur (la photo doit montrer exactement cette référence).
CREATE TABLE IF NOT EXISTS component_photo_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_id UUID NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  data BYTEA NOT NULL,
  width INT, height INT,
  origin TEXT NOT NULL CHECK (origin IN ('own_photo','free_licence')),
  licence TEXT NOT NULL,
  author TEXT NOT NULL CHECK (char_length(author) BETWEEN 2 AND 120),
  source_url TEXT,
  caption TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS component_photo_submissions_comp ON component_photo_submissions (component_id, status);
CREATE INDEX IF NOT EXISTS component_photo_submissions_queue ON component_photo_submissions (status, created_at);
