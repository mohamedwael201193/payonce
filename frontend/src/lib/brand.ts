// One canonical spelling of our demo supplier in anything we display. Signed records keep what they were signed with.
export const BRAND_NAME = 'PayOnce Labs'
export const brandName = (s: string): string => s.replace(/\bpay[\s-]?once\s+labs\b/gi, BRAND_NAME)
