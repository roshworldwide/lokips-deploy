export interface Country {
  code: string;
  name: string;
  flag: string;
  dialCode: string;
  length: number | [number, number];
}

export const COUNTRIES: Country[] = [
  { code: 'IN', name: 'India',          flag: '🇮🇳', dialCode: '+91',  length: 10 },
  { code: 'US', name: 'United States',  flag: '🇺🇸', dialCode: '+1',   length: 10 },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', dialCode: '+44',  length: [10, 11] },
  { code: 'CA', name: 'Canada',         flag: '🇨🇦', dialCode: '+1',   length: 10 },
  { code: 'AU', name: 'Australia',      flag: '🇦🇺', dialCode: '+61',  length: 9 },
  { code: 'AE', name: 'UAE',            flag: '🇦🇪', dialCode: '+971', length: 9 },
  { code: 'SG', name: 'Singapore',      flag: '🇸🇬', dialCode: '+65',  length: 8 },
  { code: 'MY', name: 'Malaysia',       flag: '🇲🇾', dialCode: '+60',  length: [9, 10] },
  { code: 'ID', name: 'Indonesia',      flag: '🇮🇩', dialCode: '+62',  length: [10, 12] },
  { code: 'PH', name: 'Philippines',    flag: '🇵🇭', dialCode: '+63',  length: 10 },
  { code: 'JP', name: 'Japan',          flag: '🇯🇵', dialCode: '+81',  length: [10, 11] },
  { code: 'KR', name: 'South Korea',    flag: '🇰🇷', dialCode: '+82',  length: [9, 10] },
  { code: 'CN', name: 'China',          flag: '🇨🇳', dialCode: '+86',  length: 11 },
  { code: 'DE', name: 'Germany',        flag: '🇩🇪', dialCode: '+49',  length: [10, 11] },
  { code: 'FR', name: 'France',         flag: '🇫🇷', dialCode: '+33',  length: 9 },
  { code: 'ES', name: 'Spain',          flag: '🇪🇸', dialCode: '+34',  length: 9 },
  { code: 'IT', name: 'Italy',          flag: '🇮🇹', dialCode: '+39',  length: [9, 10] },
  { code: 'NL', name: 'Netherlands',    flag: '🇳🇱', dialCode: '+31',  length: 9 },
  { code: 'BR', name: 'Brazil',         flag: '🇧🇷', dialCode: '+55',  length: [10, 11] },
  { code: 'MX', name: 'Mexico',         flag: '🇲🇽', dialCode: '+52',  length: 10 },
  { code: 'AR', name: 'Argentina',      flag: '🇦🇷', dialCode: '+54',  length: 10 },
  { code: 'ZA', name: 'South Africa',   flag: '🇿🇦', dialCode: '+27',  length: 9 },
  { code: 'NG', name: 'Nigeria',        flag: '🇳🇬', dialCode: '+234', length: 10 },
  { code: 'KE', name: 'Kenya',          flag: '🇰🇪', dialCode: '+254', length: 9 },
  { code: 'NZ', name: 'New Zealand',    flag: '🇳🇿', dialCode: '+64',  length: [8, 10] },
];

export const DEFAULT_COUNTRY: Country = COUNTRIES[0];

export function isValidLengthFor(country: Country, digits: string): boolean {
  if (Array.isArray(country.length)) {
    const [min, max] = country.length;
    return digits.length >= min && digits.length <= max;
  }
  return digits.length === country.length;
}

export function lengthHint(country: Country): string {
  if (Array.isArray(country.length)) {
    const [min, max] = country.length;
    return `${min}–${max} digits`;
  }
  return `${country.length} digits`;
}
