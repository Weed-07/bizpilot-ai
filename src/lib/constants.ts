export const BUSINESS_CATEGORIES = [
  { value: "retail", label: "Retail" },
  { value: "wholesale", label: "Wholesale" },
  { value: "restaurant", label: "Restaurant & food" },
  { value: "pharmacy", label: "Pharmacy & health" },
  { value: "salon", label: "Beauty & salon" },
  { value: "services", label: "Professional services" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "agriculture", label: "Agriculture" },
  { value: "technology", label: "Technology" },
  { value: "other", label: "Other" },
] as const;

export const BUSINESS_SIZES = [
  { value: "solo", label: "Solo — just me" },
  { value: "micro", label: "Micro — 2 to 5 people" },
  { value: "small", label: "Small — 6 to 20 people" },
  { value: "medium", label: "Medium — 21 to 100 people" },
  { value: "large", label: "Large — 100+ people" },
] as const;

export type BusinessCategoryValue = (typeof BUSINESS_CATEGORIES)[number]["value"];
export type BusinessSizeValue = (typeof BUSINESS_SIZES)[number]["value"];

export const BUSINESS_CATEGORY_VALUES = BUSINESS_CATEGORIES.map((item) => item.value) as [
  BusinessCategoryValue,
  ...BusinessCategoryValue[],
];

export const BUSINESS_SIZE_VALUES = BUSINESS_SIZES.map((item) => item.value) as [
  BusinessSizeValue,
  ...BusinessSizeValue[],
];

export const CURRENCIES = [
  { code: "RWF", label: "RWF — Rwandan Franc" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "KES", label: "KES — Kenyan Shilling" },
  { code: "UGX", label: "UGX — Ugandan Shilling" },
  { code: "TZS", label: "TZS — Tanzanian Shilling" },
  { code: "NGN", label: "NGN — Nigerian Naira" },
  { code: "ZAR", label: "ZAR — South African Rand" },
  { code: "CDF", label: "CDF — Congolese Franc" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "INR", label: "INR — Indian Rupee" },
  { code: "AED", label: "AED — UAE Dirham" },
] as const;

export const CURRENCY_CODES = CURRENCIES.map((item) => item.code) as [string, ...string[]];

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "rw", label: "Kinyarwanda" },
  { code: "sw", label: "Kiswahili" },
  { code: "ar", label: "العربية" },
  { code: "pt", label: "Português" },
  { code: "es", label: "Español" },
] as const;

export const LANGUAGE_CODES = LANGUAGES.map((item) => item.code) as [string, ...string[]];

export type CountryOption = {
  code: string;
  name: string;
  defaultCurrency: string;
  defaultLanguage: string;
  defaultTimezone: string;
};

export const COUNTRIES: CountryOption[] = [
  { code: "RW", name: "Rwanda", defaultCurrency: "RWF", defaultLanguage: "rw", defaultTimezone: "Africa/Kigali" },
  { code: "BI", name: "Burundi", defaultCurrency: "USD", defaultLanguage: "fr", defaultTimezone: "Africa/Bujumbura" },
  { code: "CD", name: "DR Congo", defaultCurrency: "CDF", defaultLanguage: "fr", defaultTimezone: "Africa/Kinshasa" },
  { code: "KE", name: "Kenya", defaultCurrency: "KES", defaultLanguage: "sw", defaultTimezone: "Africa/Nairobi" },
  { code: "UG", name: "Uganda", defaultCurrency: "UGX", defaultLanguage: "en", defaultTimezone: "Africa/Kampala" },
  { code: "TZ", name: "Tanzania", defaultCurrency: "TZS", defaultLanguage: "sw", defaultTimezone: "Africa/Dar_es_Salaam" },
  { code: "NG", name: "Nigeria", defaultCurrency: "NGN", defaultLanguage: "en", defaultTimezone: "Africa/Lagos" },
  { code: "ZA", name: "South Africa", defaultCurrency: "ZAR", defaultLanguage: "en", defaultTimezone: "Africa/Johannesburg" },
  { code: "GH", name: "Ghana", defaultCurrency: "USD", defaultLanguage: "en", defaultTimezone: "Africa/Accra" },
  { code: "ET", name: "Ethiopia", defaultCurrency: "USD", defaultLanguage: "en", defaultTimezone: "Africa/Addis_Ababa" },
  { code: "SN", name: "Senegal", defaultCurrency: "USD", defaultLanguage: "fr", defaultTimezone: "Africa/Dakar" },
  { code: "EG", name: "Egypt", defaultCurrency: "USD", defaultLanguage: "ar", defaultTimezone: "Africa/Cairo" },
  { code: "MA", name: "Morocco", defaultCurrency: "USD", defaultLanguage: "ar", defaultTimezone: "Africa/Casablanca" },
  { code: "AE", name: "United Arab Emirates", defaultCurrency: "AED", defaultLanguage: "ar", defaultTimezone: "Asia/Dubai" },
  { code: "IN", name: "India", defaultCurrency: "INR", defaultLanguage: "en", defaultTimezone: "Asia/Kolkata" },
  { code: "GB", name: "United Kingdom", defaultCurrency: "GBP", defaultLanguage: "en", defaultTimezone: "Europe/London" },
  { code: "FR", name: "France", defaultCurrency: "EUR", defaultLanguage: "fr", defaultTimezone: "Europe/Paris" },
  { code: "DE", name: "Germany", defaultCurrency: "EUR", defaultLanguage: "en", defaultTimezone: "Europe/Berlin" },
  { code: "US", name: "United States", defaultCurrency: "USD", defaultLanguage: "en", defaultTimezone: "America/New_York" },
  { code: "CA", name: "Canada", defaultCurrency: "CAD", defaultLanguage: "en", defaultTimezone: "America/Toronto" },
  { code: "AU", name: "Australia", defaultCurrency: "AUD", defaultLanguage: "en", defaultTimezone: "Australia/Sydney" },
];

export const TIMEZONES = [
  "UTC",
  "Africa/Kigali",
  "Africa/Bujumbura",
  "Africa/Kinshasa",
  "Africa/Nairobi",
  "Africa/Kampala",
  "Africa/Dar_es_Salaam",
  "Africa/Lagos",
  "Africa/Johannesburg",
  "Africa/Accra",
  "Africa/Addis_Ababa",
  "Africa/Dakar",
  "Africa/Cairo",
  "Africa/Casablanca",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "Australia/Sydney",
];

export function getCountry(code: string) {
  return COUNTRIES.find((country) => country.code === code);
}

export const COUNTRY_CODES = COUNTRIES.map((item) => item.code) as [string, ...string[]];

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
