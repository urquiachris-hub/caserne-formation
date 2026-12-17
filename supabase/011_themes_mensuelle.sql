-- Migration 011 — Manœuvre mensuelle : un thème par domaine (INC / TOP / SAP)
alter table sessions_formation add column if not exists themes jsonb;
