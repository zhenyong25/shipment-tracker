export const BRAND = 'RAF'

/** The company logo. Save it as src/assets/brand/logo.svg (or .png, .webp) and it shows up everywhere. Until then the name is written out. */
const files = import.meta.glob<string>('../assets/brand/logo.{svg,png,webp}', { eager: true, query: '?url', import: 'default' })
export const logoUrl = Object.values(files)[0]
