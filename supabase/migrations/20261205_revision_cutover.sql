-- Apply only after the new client has been deployed and a revision save was verified.
-- Older clients can still read and retain edits locally, but can no longer overwrite rows.
revoke insert, update, delete on public.kornu_readings from authenticated;

-- Captured files are immutable. Old clients must not overwrite existing file bytes.
drop policy if exists "Kornu readers update their own images" on storage.objects;
