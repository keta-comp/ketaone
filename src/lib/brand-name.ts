/**
 * Ommaviy bron sarlavhasi `businesses.name`dan, AI bilimlari esa
 * `business_settings.business_name`dan olinadi — ikkalasi bitta nomda turadi.
 */
export const BRAND_NAME_MAX = 80;

export function cleanBrandName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}