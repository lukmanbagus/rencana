export interface TimezoneOption {
  id: string;
  offset: string;
  offsetMinutes: number;
  region: string;
  city: string;
  searchText: string;
}

const FALLBACK_TIMEZONES = [
  'UTC',
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Toronto',
  'America/Mexico_City',
  'America/Bogota',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Atlantic/Reykjavik',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Lisbon',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Zurich',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Europe/Athens',
  'Europe/Helsinki',
  'Europe/Istanbul',
  'Europe/Moscow',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
  'Asia/Ho_Chi_Minh',
  'Asia/Singapore',
  'Asia/Kuala_Lumpur',
  'Asia/Manila',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Taipei',
  'Asia/Seoul',
  'Asia/Tokyo',
  'Australia/Perth',
  'Australia/Adelaide',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Pacific/Auckland',
];

function computeUtcOffset(timeZone: string, refDate: Date): { offset: string; offsetMinutes: number } {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC') {
    return { offset: 'UTC+00:00', offsetMinutes: 0 };
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(refDate);
    const raw = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    if (raw === 'GMT' || raw === 'UTC') {
      return { offset: 'UTC+00:00', offsetMinutes: 0 };
    }
    const match = raw.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (match) {
      const sign = match[1] === '-' ? -1 : 1;
      const hrs = Number(match[2]);
      const mins = Number(match[3] || 0);
      const total = sign * (hrs * 60 + mins);
      const hh = String(hrs).padStart(2, '0');
      const mm = String(mins).padStart(2, '0');
      return { offset: `UTC${match[1]}${hh}:${mm}`, offsetMinutes: total };
    }
  } catch {
    // ignore unsupported timezone formatting
  }
  return { offset: 'UTC+00:00', offsetMinutes: 0 };
}

let cachedTimezones: TimezoneOption[] | null = null;

export function getGlobalTimezones(): TimezoneOption[] {
  if (cachedTimezones) return cachedTimezones;

  let rawIds: string[];
  try {
    const intlAny = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
    rawIds =
      typeof intlAny.supportedValuesOf === 'function' ? intlAny.supportedValuesOf('timeZone') : FALLBACK_TIMEZONES;
  } catch {
    rawIds = FALLBACK_TIMEZONES;
  }

  const unique = new Set<string>(['UTC', ...rawIds]);
  const refDate = new Date();

  const options: TimezoneOption[] = Array.from(unique).map((id) => {
    const { offset, offsetMinutes } = computeUtcOffset(id, refDate);
    const slashIdx = id.indexOf('/');
    const region = slashIdx === -1 ? 'UTC' : id.slice(0, slashIdx);
    const city = (slashIdx === -1 ? id : id.slice(slashIdx + 1)).replaceAll('_', ' ');
    return {
      id,
      offset,
      offsetMinutes,
      region,
      city,
      searchText: `${id} ${city} ${region} ${offset}`.toLowerCase(),
    };
  });

  options.sort((a, b) => {
    if (a.id === 'UTC') return -1;
    if (b.id === 'UTC') return 1;
    if (a.offsetMinutes !== b.offsetMinutes) return a.offsetMinutes - b.offsetMinutes;
    return a.id.localeCompare(b.id);
  });

  cachedTimezones = options;
  return options;
}

export function detectLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
