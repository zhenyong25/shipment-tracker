# RAF shipment tracker

Tracks freight forwarding jobs from quotation to billing. Built with Vue 3, Pinia, Vue Router, TypeScript and Vite.

- Upload a booking confirmation, BL, arrival notice, commercial invoice, packing list or Form E (PDF) to fill in the job sheet
- Drop PDFs, or an email saved as `.eml`, on any page
- Add all the documents of a shipment at once; each one is matched to its job and compared with it
- Upload a shipping line or haulier invoice (PDF) to fill in the costing sheet
- Enter scanned invoices by hand, against the same charge codes
- Start the day with one list of what needs someone, and do most of it with one click
- Give a customer a link to follow a job, without a login
- Make the notice of arrival, shipping instruction and customer invoice as PDFs
- See who owes what and for how long, enter payments, and get a warning before a new job for a customer over their limit
- Save carrier rates, quote from them, send the quotation as a PDF, and turn it into a job
- Enter the cargo once: volume, chargeable weight and prices per unit work themselves out
- Prepare the customs declaration: HS codes, estimated duty and tax, and a warning while a permit is missing
- Follow ships and flights at the carrier, so that a new ETA reaches the job by itself (needs a ShipsGo account)
- Count down the free time of each import container
- Find a job from any page by its container, BL or job number (press `/`)
- See imports and exports on a 3D globe, with the progress of each one beside it
- See revenue, cost, profit and margin per month, customer, carrier and lane, what is ready to bill, and which suppliers to pay
- Follow the export and import steps, the document checklist and the profit of each job

PDFs are read in the browser, and kept in the file storage once they are saved to a job. Supported so far: Sinokor bookings and invoices,
CMA CGM / CNC waybills, arrival notices and invoices, Superb Logistics haulage invoices, JinkoSolar commercial invoices
and packing lists, and Chinese Form E. Scans have no text to read.

**Jobs are saved in the browser you use until you connect a shared database.** Until then, other people and
devices don't see them, and clearing the browser's site data deletes them. See "Shared database and login".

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
- `src/lib/history.ts`: puts the history into words. `private.changes` in `supabase/schema.sql` works out the differences.
- `src/lib/outgoing.ts`: what goes on the documents we send. `outgoingPdf.ts` lays them out.
- `src/lib/today.ts`: what shows up on the Today page, and when
- `src/lib/freeTime.ts`: the countdown to demurrage and detention
- `src/lib/cargo.ts`: volume, chargeable weight, and what a price can be per
- `src/lib/customs.ts`: the customs declaration, its duty and tax, and what is still missing
- `src/lib/quotes.ts`: quotations and carrier rates, and how a quotation becomes a job
- `src/lib/customers.ts`: what customers owe, by age, and their credit limits
- `src/lib/records.ts`: where quotations, rates and customers are kept, beside the jobs
- `src/lib/live.ts`: what the carrier's news changes on a job. `worker/index.ts` is the part on Cloudflare that asks ShipsGo.
- `src/lib/money.ts`: profit across jobs, and what is still to bill or pay
- `src/lib/documents.ts`: reads bookings and invoices, and matches charges to codes. Add other carriers here.
- `src/lib/shippingDocs.ts`: reads BLs, arrival notices, trade documents and Form E, and matches them to jobs
- `src/lib/ports.ts`: the ports and airports the globe knows. Add missing ones here.
- `src/lib/voyage.ts`, `src/lib/seaRoute.ts`, `src/lib/globe.ts`: the estimated position, the sea route and the 3D drawing
- `src/stores/jobs.ts`: the Pinia store. All changes go through it.
- `src/lib/storage.ts`: jobs kept in the browser
- `src/lib/database.ts`: jobs kept in the shared database
- `src/lib/files.ts`: the PDFs that belong to jobs
- `supabase/schema.sql`: the database's tables and access rules

## Shared database and login

Uses [Supabase](https://supabase.com). Once, for the project:

1. Create a project. Choose the Southeast Asia (Singapore) region.
2. In the SQL Editor, paste all of `supabase/schema.sql` and run it. Do this again whenever that file changes.
3. In the Authentication settings, turn off "Allow new users to sign up".
4. Put the project URL and the publishable key (`sb_publishable_…`) in `src/config.ts`.
   Never put the secret key or the database password in this repository.

For each person:

1. In Authentication, under Users, add a user with their email and a first password, and confirm the email automatically.
2. In the SQL Editor, put them on the staff list, with their own email and name:

       insert into public.staff (user_id, name)
       select id, 'Their name' from auth.users where email = 'person@example.com';

They can change the password on the Account page. To remove someone, delete their user in Authentication.
If someone forgets their password, delete their user and add it again. Their jobs stay.

How it works:

- Only people on the staff list can see or change anything. All of them can see and change every job.
- Other people's changes appear within about 30 seconds. If two people change the same job, both changes are kept;
  if they change the same box, the last one wins.
- A job can be followed without a login only after someone makes a tracking link for it. The function `public.track` decides what such a link shows:
  the route, dates, containers, progress and chosen documents, and the letterhead without the bank details. If you change it, change `src/lib/tracking.ts` too.
- Uploaded PDFs are kept in the private storage bucket `documents`, up to 20 MB each. Only staff who are signed in can open them, except documents shared through a tracking link, for 60 days.
  Deleting a job doesn't delete its PDFs, so the project owner can still find them in the Supabase dashboard.
- The database writes down who added, changed or deleted something in the table `history`, with the old and new values. The app shows it on each job and on the History page.
  Staff can read it but not change it. Signing in, and viewing or downloading a PDF, are not written down.
- Deleted jobs are kept in the table `private.deleted_jobs`, which only the project owner can see.
- The free plan has no automatic backups. Use a paid plan before relying on this for real work.

## Deploy with Cloudflare

In the Cloudflare dashboard, create a Workers project from this GitHub repository, with:

- Project name: `shipment-tracker` (must match `name` in `wrangler.jsonc`)
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Production branch: `main`

After that, merging to `main` publishes the app.

The sign-in and account pages show the version, which is the start of the GitHub commit that is live.

## Live tracking

Uses [ShipsGo](https://shipsgo.com), for sea and air. Following a new shipment uses one of the account's credits.

1. Open a ShipsGo account with API access, and copy the API token (the "user token").
2. In the Cloudflare dashboard, open the `shipment-tracker` Worker, then Settings, then Variables and Secrets.
3. Add a variable of the type **Secret** with the name `SHIPSGO_TOKEN` and the token as its value, and deploy.
   Never put the token in this repository, or in the Supabase settings.

Then open a sea or air job and choose "Follow shipment" on its job sheet. ShipsGo gets the BL, booking, container or air waybill number, and nothing else about the job.
Followed jobs are checked every 6 hours while someone has the app open. It only works on the published app, not with `npm run dev`.

## SST

SST is only charged once the company's SST registration number is under Letterhead, on the page of a customer invoice. The first rate of each charge comes from the tax codes on the costing sheets. Have your tax agent check the rates once.

## E-invoices (LHDN MyInvois)

**Start with LHDN's test system.** Nothing sent there has a legal meaning. The app uses it until you switch it.

1. Sign in to the [MyInvois test portal](https://preprod.myinvois.hasil.gov.my) for the company, open the taxpayer profile and register an ERP. Copy the client ID and client secret.
2. In the Cloudflare dashboard, open the `shipment-tracker` Worker, then Settings, then Variables and Secrets.
3. Add two variables of the type **Secret**: `MYINVOIS_CLIENT_ID` and `MYINVOIS_CLIENT_SECRET`, and deploy. Never put them in this repository.
4. In the app, open a job with a customer invoice, then Costing, then E-invoice. Fill in your own tax details there, and the customer's on the customer's page. Then send a test.

When the tests are valid and your tax agent has looked at them: register an ERP in the [real portal](https://myinvois.hasil.gov.my) too, replace both secrets with the ones from there, and add a third secret `MYINVOIS_MODE` with the value `live`. To go back to testing, remove it and put the test keys back.

What it doesn't do: credit notes, debit notes, refund notes, self-billed and monthly consolidated e-invoices, tax exemptions, and invoices in another currency. Use the MyInvois portal for those.
Invoices are sent as version 1.0, which has no digital signature. LHDN has said that version 1.1, which needs a digital certificate, will replace it at a later date.

## Logo

The logo is `src/assets/brand/logo.png`. It shows in the header and on the sign-in page. To change it, replace that file (`logo.svg` and `logo.webp` work too, but keep only one). The browser tab uses `public/favicon.png`.

## Credits

- Shipping lanes: [searoute-js](https://www.npmjs.com/package/searoute-js) (MIT), from the marine network of Oak Ridge National Laboratory and Eurostat
- Earth pictures (day, night lights, terrain): NASA Visible Earth, public domain, taken from [three-globe](https://www.npmjs.com/package/three-globe) (MIT)
- Flags: [country-flag-icons](https://www.npmjs.com/package/country-flag-icons) (MIT)
- Icons: [Lucide](https://lucide.dev) (ISC)
- Coastlines: [world-atlas](https://github.com/topojson/world-atlas) (ISC), from Natural Earth
- 3D: [three.js](https://threejs.org) (MIT). Font: [Figtree](https://github.com/erikdkennedy/figtree) (OFL)

Positions on the globe are estimates from each job's ETD and ETA. Live tracking changes those dates, but doesn't give the position at sea. Not for navigation.
