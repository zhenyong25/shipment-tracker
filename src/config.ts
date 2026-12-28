/**
 * Where the shared database is. While these are empty, jobs are saved in the browser and there is no login.
 *
 * Both values are safe to publish: the access rules in supabase/schema.sql protect the data.
 * Never put the secret key (sb_secret_…) or the database password here.
 */
const URL = 'https://ccyjznbqfwepcwpkpljl.supabase.co'
const PUBLISHABLE_KEY = 'sb_publishable_ozn7oFHhKc_os0OpFfW7Pg_ZGIQ90eY'

// A .env.local file can point your own machine to another project.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? URL
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? PUBLISHABLE_KEY
/** The GitHub commit that this copy of the app was built from. Empty on your own machine. */
export const VERSION: string = import.meta.env.VITE_VERSION
export const isShared = !!SUPABASE_URL && !!SUPABASE_KEY
