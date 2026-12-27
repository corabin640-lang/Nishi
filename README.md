# Nishi AI V2 — Premium Bengali AI Assistant

## API key file

To use the GitHub copy-paste workflow, open **`config/api-key.js`** and replace
`PASTE_YOUR_NEW_GEMINI_API_KEY_HERE` with your NEW Gemini API key (keep the
quotation marks). The server loads it automatically. A Railway environment
variable named `GEMINI_API_KEY`, if present, takes priority.

**Security:** Committing a real API key to GitHub makes it visible to anyone
who can access the repository. Public repositories expose it to everyone.
Using Railway → Variables is safer. Revoke any key that has been exposed.

## Deploy on Railway

1. Push this folder to a GitHub repository.
2. Create a Railway project and deploy from that repository.
3. In Railway → Variables, set `SESSION_SECRET` to a random value of at least
   32 characters and set `ADMIN_PASSWORD` to a unique password of at least
   12 characters. `ADMIN_USERNAME` is optional and defaults to `admin`.
4. Add a persistent Railway Volume and set `DATABASE_PATH` to a path on that
   volume, for example `/data/nishi.sqlite`.
5. Deploy using Node.js 20 or newer. Start command: `npm start`.

## Features

- Bengali-first AI chat powered by Google Gemini
- Google Search grounding
- Admin-only login
- Persistent chat history and user-managed memories
- Image/PDF analysis
- Browser voice input and optional speech output
- Responsive premium dark interface

## Local setup

Run `npm install`, configure the settings above, then run `npm start`.
