# Nishi AI V2 — API Key setup

## The file you asked for

Open **`config/api-key.js`** in the GitHub repository. Replace the text
`PASTE_YOUR_NEW_GEMINI_API_KEY_HERE` with your NEW Gemini API key, keeping the
quotation marks. Save/commit the file, then deploy the repository.

Example format:

```js
export const GEMINI_API_KEY = "AQ.Ab8RN6LTxrEi3lqn6rEW4Xc3DZqCFa8H4vJg7y3SKO6Dpi36nw";
```

The server reads the key from this file automatically. If the Railway
`GEMINI_API_KEY` environment variable is set, that environment variable takes
priority over the file.

## Important security warning

This method deliberately puts the key in a source file committed to GitHub.
Anyone who can view the repository can copy the key, even if you trust the
people you share the repository with. A public repository exposes it to
anyone. API usage may incur charges or consume your quota. The safer option is
to use Railway → Variables → `GEMINI_API_KEY` instead. Never use a key that
has already been exposed; revoke it and create a replacement.

## Required hosting variables

The app also requires these server-side settings in Railway → Variables:

- `SESSION_SECRET` — a random secret of at least 32 characters.
- `ADMIN_USERNAME` — your admin login name (optional; defaults to `admin`).
- `ADMIN_PASSWORD` — a unique password of at least 12 characters.

Other optional settings include `GEMINI_MODEL`, `DATABASE_PATH`, and
`MAX_UPLOAD_MB`. The app uses Node.js 20 or newer.
