-- Classes virtuelles planifiées : séances d'un cours (FAD) avec salle de visioconférence ouverte pendant la séance.
CREATE TABLE IF NOT EXISTS course_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  starts_at TIMESTAMPTZ NOT NULL,
  duration_min INT NOT NULL CHECK (duration_min BETWEEN 15 AND 300),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS course_sessions_course ON course_sessions(course_id, starts_at);
-- Salles de visioconférence : soit un projet, soit une séance de cours.
ALTER TABLE rtc_peers ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE rtc_peers ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES course_sessions(id) ON DELETE CASCADE;
ALTER TABLE rtc_peers ADD CONSTRAINT rtc_peers_one_room CHECK ((project_id IS NULL) <> (session_id IS NULL));
ALTER TABLE rtc_signals ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE rtc_signals ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES course_sessions(id) ON DELETE CASCADE;
ALTER TABLE rtc_signals ADD CONSTRAINT rtc_signals_one_room CHECK ((project_id IS NULL) <> (session_id IS NULL));
CREATE INDEX IF NOT EXISTS rtc_peers_session ON rtc_peers(session_id, last_seen);
