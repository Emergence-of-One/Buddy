# Buddy Sensei

Buddy Sensei is an Aetherium gaming-coach dashboard with session telemetry, training tasks, Firebase-backed user data, and optional Gemini, Twitch, Discord, and Google Drive integrations.

## Run with AETH

Buddy Sensei is registered as an AETH fleet vessel on `127.0.0.1:3031`. From the AETH root, initialize the submodule and install its dependencies in this directory:

```powershell
git submodule update --init Buddy
Set-Location .\Buddy
npm install
npm run build
```

The fleet supervisor starts the production server when `dist/server.cjs` exists. If it has not been built, the supervisor uses the development server. Open Buddy Sensei from the AETH dashboard or at `http://127.0.0.1:3031/`; its health endpoint is `/api/health`.

## Configuration

The server reads configuration from its process environment; it does not load `.env` files. AETH sets `PORT`, `HOST`, and `APP_URL` for the local fleet instance. Optional integration credentials are listed in `.env.example`; provide them through the launching process environment when needed. Gemini-powered features require `GEMINI_API_KEY`, and other integrations require their respective credentials.

Google Fonts are not loaded; the UI uses local system-font fallbacks so the app has no external stylesheet dependency.
