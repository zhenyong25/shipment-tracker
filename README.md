# Shipment Tracker

Track shipments from booking to delivery. Built with Vue 3, Pinia, Vue Router, TypeScript and Vite.

**Shipments are saved in the browser you use.** Other people and devices don't see them, and clearing
the browser's site data deletes them. Sharing needs a database and a login, which aren't built yet.

## Run it

Needs Node.js 22 or later.

    npm install
    npm run dev      # start locally
    npm test         # run the tests
    npm run build    # type-check and build into dist/

## Where things are

- `src/lib/shipment.ts`: the stages and the rule for "delayed". Edit `STAGES` to match your process.
- `src/stores/shipments.ts`: the Pinia store. All changes go through it.
- `src/lib/storage.ts`: loading and saving. This is the part to replace when adding a database.

## Deploy with Cloudflare

In the Cloudflare dashboard, create a Workers project from this GitHub repository, with:

- Project name: `shipment-tracker` (must match `name` in `wrangler.jsonc`)
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Production branch: `main`

After that, merging to `main` publishes the app.
