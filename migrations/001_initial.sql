-- Run once in the Supabase SQL editor for this project.
-- Application access is through the backend's privileged PostgreSQL connection.
BEGIN;
CREATE TABLE IF NOT EXISTS public.mood_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  name TEXT,
  avatar TEXT
);
CREATE TABLE IF NOT EXISTS public.mood_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.mood_users(id),
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  mood INTEGER NOT NULL CHECK (mood BETWEEN -2 AND 2),
  feelings TEXT NOT NULL,
  journal_entry TEXT NOT NULL,
  sleep_hours DOUBLE PRECISION NOT NULL CHECK (sleep_hours IN (1, 3.5, 5.5, 7.5, 9)),
  UNIQUE(user_id, date)
);
-- These tables are accessed only by the backend; do not expose account data via the Data API.
ALTER TABLE public.mood_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mood_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mood_users, public.mood_entries FROM anon, authenticated;
COMMIT;
