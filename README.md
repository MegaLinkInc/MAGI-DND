# The Last Tavern (`MAGI-DND`)

RPG narrativo multijugador impulsado por IA bajo reglas de **D&D 5e**, con memoria persistente en PostgreSQL.

> **La historia pertenece a los jugadores, pero la memoria pertenece al sistema.**

## Stack

- **Frontend:** React 19 + TypeScript + Vite (SPA con hash routing y PWA), desplegado en GitHub Pages (`/MAGI-DND/`).
- **Backend:** Supabase Edge Functions (Deno + TypeScript).
- **Datos y tiempo real:** Supabase PostgreSQL, Auth, Realtime y RLS.
- **IA:** Abstracción `AIProvider` con adaptador inicial para **Gemini** (clave solo en backend).

## Desarrollo local

```bash
cp .env.example .env
npm install
npm run dev
```

Completa `VITE_SUPABASE_ANON_KEY` en `.env` con la clave pública (`anon` / publishable key) del proyecto Supabase `zfuurwypueuwffadqmuf`.

## Scripts

- `npm run dev` — servidor de desarrollo Vite.
- `npm run typecheck` — verificación estricta de TypeScript (`tsc --noEmit`).
- `npm test` — pruebas unitarias con Vitest.
- `npm run build` — compilación de producción en `dist/`.

## Secretos en Supabase (Backend)

Nunca coloques claves privadas en el frontend ni en el repositorio. Configúralas en Supabase Edge Functions con:

```bash
supabase secrets set GEMINI_API_KEY=<tu-clave>
supabase secrets set AI_PROVIDER=gemini
```

## Estado por fases

- [x] **Fase 1:** Fundación (Vite, React, TS estricto, tema dark fantasy, PWA, GitHub Actions para Pages, Vitest).
- [x] **Fase 2:** Supabase (cliente, Auth, migraciones D&D 5e, RLS, RPCs transaccionales).
- [x] **Fase 3:** Campaign Memory Engine (eventos, snapshots, reconstrucción, contexto acotado, secretos aislados).
- [x] **Fase 4:** Multijugador y Realtime (dashboard, códigos de invitación, presencia, chat en vivo).
- [x] **Fase 5:** Dungeon Master Orchestrator (`AIProvider` Gemini + `DiceService` criptográfico + `GameEngine` + Edge Functions).
- [x] **Fase 6:** Personajes D&D 5e, comportamiento en ausencia, historial de eventos y resúmenes persistentes.