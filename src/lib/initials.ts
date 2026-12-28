/** Up to two letters for a person: "Test Person" is TP, and "test@example.com" is T. */
export const initials = (name: string) =>
  name.split('@')[0]!.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
