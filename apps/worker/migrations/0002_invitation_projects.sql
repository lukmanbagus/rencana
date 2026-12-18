-- Store selected project IDs on workspace invitations so invited members
-- receive scoped project access automatically upon accepting.
ALTER TABLE invitations ADD COLUMN project_ids TEXT NOT NULL DEFAULT '[]';
