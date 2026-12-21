/** Presentation identities. These never change the signed-in school or permissions. */
export const brands = {
  krypton: { name: 'Krypton', collection: 'A better school day.', description: 'Forest green and warm ivory. A welcoming place to grow.', color: '#28654e', rgb: '40 101 78', highlight: '#deedaf' },
  aster: { name: 'Aster', collection: 'A wider perspective.', description: 'Electric blue. Clarity for ambitious communities.', color: '#2463ce', rgb: '36 99 206', highlight: '#9edcff' },
  verdant: { name: 'Verdant', collection: 'Room to grow.', description: 'Emerald energy. Learning with a fresh perspective.', color: '#087b65', rgb: '8 123 101', highlight: '#93ead2' },
  sol: { name: 'Sol', collection: 'A brighter everyday.', description: 'Solar warmth. A confident, expressive workspace.', color: '#ad4f1c', rgb: '173 79 28', highlight: '#ffce93' },
} as const;

export type BrandId = keyof typeof brands;
export const brandIds = Object.keys(brands) as BrandId[];
export const brandPreferenceKey = 'krypton:visual-brand';
export function isBrandId(value: unknown): value is BrandId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(brands, value);
}
