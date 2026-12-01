-- Édition simultanée (CRDT Yjs) : mises à jour binaires (base64) d'un document partagé, rattaché à un projet.
-- Le serveur ne fusionne que des mises à jour Yjs valides ; compactage périodique (fusion des mises à jour).
CREATE TABLE IF NOT EXISTS collab_updates (
  id BIGSERIAL PRIMARY KEY,
  doc TEXT NOT NULL CHECK (char_length(doc) BETWEEN 3 AND 120),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS collab_updates_doc ON collab_updates(doc, id);
