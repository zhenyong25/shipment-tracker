# Shipment Tracker

Tracks freight forwarding jobs from quotation to billing. Built with Vue 3, Pinia, Vue Router, TypeScript and Vite.

- Upload a booking confirmation (PDF) to fill in the job sheet
- Upload a shipping line or haulier invoice (PDF) to fill in the costing sheet
- Enter scanned invoices by hand, against the same charge codes
- Follow the export and import steps, the document checklist and the profit of each job

PDFs are read in the browser and aren't sent anywhere. Supported so far: Sinokor bookings and invoices, and
Superb Logistics haulage invoices. Scans have no text to read.

**Jobs are saved in the browser you use.** Other people and devices don't see them, and clearing the
browser's site data deletes them. Sharing needs a database and a login, which aren't built yet.

**Never commit real bookings or invoices.** The tests use made-up documents.

## Run it

Needs Node.js 22 or later.

    npm install
    npm run dev      # start locally
    npm test         # run the tests
    npm run build    # type-check and build into dist/

## Where things are

- `src/lib/jobTypes.ts`: the job types, with their job sheet fields, steps and checklists
- `src/lib/charges.ts`: the charge codes of each costing sheet
- `src/lib/documents.ts`: reads bookings and invoices, and matches charges to codes. Add other carriers here.
- `src/stores/jobs.ts`: the Pinia store. All changes go through it.
- `src/lib/storage.ts`: loading and saving. This is the part to replace when adding a database.

## Deploy with Cloudflare

In the Cloudflare dashboard, create a Workers project from this GitHub repository, with:

- Project name: `shipment-tracker` (must match `name` in `wrangler.jsonc`)
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Production branch: `main`

After that, merging to `main` publishes the app.
