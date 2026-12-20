/**
 * Slice 91 (Task 2): notice a city in another time zone on a window or a plan, and use its time.
 *
 * Found on the device only, from a built-in list of cities: nothing is sent anywhere. Stored times
 * stay as the device's own wall clock ("YYYY-MM-DDTHH:MM"), so reminders, alerts, overlaps and
 * scores keep working unchanged; a window or plan with a `tz` shows and edits its times in that
 * city's clock and converts on save. Pure (uses only Intl), so it is tested without a browser.
 */

export interface CityZone { city: string; zone: string }
/** What a window or plan keeps: the city's zone, or that the owner said no for this item. */
export interface ItemZone { city: string; zone: string }

/** [city, IANA zone, other names]. Names that are also common words (Nice, Reading, Mobile …) are left out on purpose. */
const CITIES: ReadonlyArray<readonly [string, string, ...string[]]> = [
  ["London", "Europe/London"], ["Manchester", "Europe/London"], ["Edinburgh", "Europe/London"], ["Dublin", "Europe/Dublin"],
  ["Lisbon", "Europe/Lisbon", "Lisboa"], ["Porto", "Europe/Lisbon"], ["Madrid", "Europe/Madrid"], ["Barcelona", "Europe/Madrid"], ["Seville", "Europe/Madrid", "Sevilla"],
  ["Paris", "Europe/Paris"], ["Lyon", "Europe/Paris"], ["Marseille", "Europe/Paris"], ["Brussels", "Europe/Brussels"], ["Amsterdam", "Europe/Amsterdam"], ["Rotterdam", "Europe/Amsterdam"],
  ["Berlin", "Europe/Berlin"], ["Munich", "Europe/Berlin", "München"], ["Hamburg", "Europe/Berlin"], ["Frankfurt", "Europe/Berlin"], ["Cologne", "Europe/Berlin", "Köln"],
  ["Zurich", "Europe/Zurich", "Zürich"], ["Geneva", "Europe/Zurich"], ["Vienna", "Europe/Vienna", "Wien"], ["Prague", "Europe/Prague", "Praha"], ["Budapest", "Europe/Budapest"],
  ["Warsaw", "Europe/Warsaw"], ["Krakow", "Europe/Warsaw", "Kraków"], ["Copenhagen", "Europe/Copenhagen"], ["Stockholm", "Europe/Stockholm"], ["Oslo", "Europe/Oslo"], ["Helsinki", "Europe/Helsinki"],
  ["Rome", "Europe/Rome", "Roma"], ["Milan", "Europe/Rome", "Milano"], ["Venice", "Europe/Rome", "Venezia"], ["Naples", "Europe/Rome", "Napoli"],
  ["Athens", "Europe/Athens"], ["Istanbul", "Europe/Istanbul"], ["Ankara", "Europe/Istanbul"], ["Bucharest", "Europe/Bucharest"], ["Sofia", "Europe/Sofia"], ["Belgrade", "Europe/Belgrade"],
  ["Zagreb", "Europe/Zagreb"], ["Dubrovnik", "Europe/Zagreb"], ["Ljubljana", "Europe/Ljubljana"], ["Tallinn", "Europe/Tallinn"], ["Riga", "Europe/Riga"], ["Vilnius", "Europe/Vilnius"],
  ["Kyiv", "Europe/Kyiv", "Kiev"], ["Moscow", "Europe/Moscow"], ["Reykjavik", "Atlantic/Reykjavik"], ["Valletta", "Europe/Malta"],
  ["Cairo", "Africa/Cairo"], ["Casablanca", "Africa/Casablanca"], ["Marrakesh", "Africa/Casablanca", "Marrakech"], ["Lagos", "Africa/Lagos"], ["Nairobi", "Africa/Nairobi"],
  ["Johannesburg", "Africa/Johannesburg"], ["Cape Town", "Africa/Johannesburg"], ["Accra", "Africa/Accra"], ["Addis Ababa", "Africa/Addis_Ababa"],
  ["Dubai", "Asia/Dubai"], ["Abu Dhabi", "Asia/Dubai"], ["Doha", "Asia/Qatar"], ["Riyadh", "Asia/Riyadh"], ["Tel Aviv", "Asia/Jerusalem"], ["Jerusalem", "Asia/Jerusalem"],
  ["Tehran", "Asia/Tehran"], ["Baku", "Asia/Baku"], ["Tbilisi", "Asia/Tbilisi"], ["Yerevan", "Asia/Yerevan"], ["Tashkent", "Asia/Tashkent"], ["Almaty", "Asia/Almaty"],
  ["Karachi", "Asia/Karachi"], ["Lahore", "Asia/Karachi"], ["Delhi", "Asia/Kolkata", "New Delhi"], ["Mumbai", "Asia/Kolkata", "Bombay"], ["Bangalore", "Asia/Kolkata", "Bengaluru"], ["Kolkata", "Asia/Kolkata"],
  ["Kathmandu", "Asia/Kathmandu"], ["Dhaka", "Asia/Dhaka"], ["Colombo", "Asia/Colombo"], ["Bangkok", "Asia/Bangkok"], ["Hanoi", "Asia/Bangkok"], ["Ho Chi Minh City", "Asia/Ho_Chi_Minh", "Saigon"],
  ["Kuala Lumpur", "Asia/Kuala_Lumpur"], ["Singapore", "Asia/Singapore"], ["Jakarta", "Asia/Jakarta"], ["Bali", "Asia/Makassar", "Denpasar"], ["Manila", "Asia/Manila"],
  ["Hong Kong", "Asia/Hong_Kong"], ["Shanghai", "Asia/Shanghai"], ["Beijing", "Asia/Shanghai"], ["Shenzhen", "Asia/Shanghai"], ["Taipei", "Asia/Taipei"],
  ["Seoul", "Asia/Seoul"], ["Busan", "Asia/Seoul"], ["Tokyo", "Asia/Tokyo"], ["Osaka", "Asia/Tokyo"], ["Kyoto", "Asia/Tokyo"],
  ["Sydney", "Australia/Sydney"], ["Melbourne", "Australia/Melbourne"], ["Brisbane", "Australia/Brisbane"], ["Perth", "Australia/Perth"], ["Adelaide", "Australia/Adelaide"],
  ["Auckland", "Pacific/Auckland"], ["Wellington", "Pacific/Auckland"], ["Honolulu", "Pacific/Honolulu"],
  ["New York", "America/New_York", "NYC", "Manhattan", "Brooklyn"], ["Boston", "America/New_York"], ["Washington DC", "America/New_York", "Washington, DC"], ["Philadelphia", "America/New_York"],
  ["Miami", "America/New_York"], ["Atlanta", "America/New_York"], ["Toronto", "America/Toronto"], ["Montreal", "America/Toronto", "Montréal"], ["Ottawa", "America/Toronto"],
  ["Chicago", "America/Chicago"], ["Houston", "America/Chicago"], ["Dallas", "America/Chicago"], ["Austin", "America/Chicago"], ["New Orleans", "America/Chicago"],
  ["Mexico City", "America/Mexico_City", "CDMX"], ["Denver", "America/Denver"], ["Phoenix", "America/Phoenix"], ["Calgary", "America/Edmonton"],
  ["Los Angeles", "America/Los_Angeles", "LA"], ["San Francisco", "America/Los_Angeles", "SF"], ["San Diego", "America/Los_Angeles"], ["Las Vegas", "America/Los_Angeles"],
  ["Seattle", "America/Los_Angeles"], ["Portland", "America/Los_Angeles"], ["Vancouver", "America/Vancouver"], ["Anchorage", "America/Anchorage"],
  ["Bogota", "America/Bogota", "Bogotá"], ["Lima", "America/Lima"], ["Santiago", "America/Santiago"], ["Buenos Aires", "America/Argentina/Buenos_Aires"],
  ["São Paulo", "America/Sao_Paulo", "Sao Paulo"], ["Rio de Janeiro", "America/Sao_Paulo", "Rio"], ["Havana", "America/Havana"], ["Panama City", "America/Panama"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAMES: Array<{ re: RegExp; city: string; zone: string; len: number }> = CITIES.flatMap(([city, zone, ...more]) =>
  [city, ...more].map((n) => ({
    // Short all-capital names (LA, SF, NYC) only match in capitals, so "la" or "sf" in a sentence is not a city.
    re: new RegExp(`(^|[^\\p{L}\\p{N}])${esc(n)}(?=$|[^\\p{L}\\p{N}])`, n.length <= 3 && n === n.toUpperCase() ? "u" : "iu"),
    city, zone, len: n.length,
  }))).sort((a, b) => b.len - a.len);

/** The first city named in any of the texts (longest name wins, so "New York" beats "York"). */
export function findCity(...texts: Array<string | undefined>): CityZone | null {
  for (const t of texts) {
    if (!t) continue;
    let best: { at: number; city: string; zone: string } | null = null;
    for (const n of NAMES) {
      const m = n.re.exec(t);
      if (m && (!best || m.index < best.at)) best = { at: m.index, city: n.city, zone: n.zone };
    }
    if (best) return { city: best.city, zone: best.zone };
  }
  return null;
}

/** The zone this device runs in (UTC when it cannot be read). */
export function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}

const wallMs = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13) || 0, +s.slice(14, 16) || 0);
/** Minutes the zone is ahead of UTC at the instant `utcMs`. */
export function offsetMin(zone: string, utcMs: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour! % 24, +p.minute!);
  return Math.round((asUtc - Math.floor(utcMs / 60000) * 60000) / 60000);
}
const pad = (n: number) => String(n).padStart(2, "0");
const stampOf = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
/** The instant (UTC ms) of a wall-clock stamp in a zone. */
export function instantOf(stamp: string, zone: string): number {
  const w = wallMs(stamp);
  const first = w - offsetMin(zone, w) * 60000;
  return w - offsetMin(zone, first) * 60000;
}
/** A wall-clock stamp read in `from` as the same moment's wall clock in `to`. */
export function convertStamp(stamp: string, from: string, to: string): string {
  if (from === to) return stamp;
  return stampOf(instantOf(stamp, from) + offsetMin(to, instantOf(stamp, from)) * 60000);
}
/** How many minutes `zone` is ahead of `home` at that stamp (home's wall clock). Negative: behind. */
export function aheadMin(zone: string, home: string, stamp: string): number {
  const at = instantOf(stamp, home);
  return offsetMin(zone, at) - offsetMin(home, at);
}
/** "6 h ahead", "5 h 30 min behind", "the same time". */
export function aheadText(min: number): string {
  if (min === 0) return "the same time";
  const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
  return `${h ? `${h} h` : ""}${h && m ? " " : ""}${m ? `${m} min` : ""} ${min > 0 ? "ahead" : "behind"}`;
}

/** What NORTH suggests for one window or plan: a city whose clock differs from home, not yet answered. */
export interface ZoneSuggestion extends CityZone { ahead: number; text: string }
export function suggestZone(item: { tz?: ItemZone; tzNo?: string[] }, texts: Array<string | undefined>, home: string, at: string): ZoneSuggestion | null {
  if (item.tz) return null;
  const c = findCity(...texts);
  if (!c || item.tzNo?.includes(c.city)) return null;
  const ahead = aheadMin(c.zone, home, at);
  if (ahead === 0) return null;
  return { ...c, ahead, text: `${c.city} is ${aheadText(ahead)} of you.` };
}

/** "Rome 09:00–11:00 · your 03:00–05:00" for a window or plan kept in a city's time. */
export function zoneLine(tz: ItemZone, home: string, start: string, end?: string): string {
  const t = (s: string) => convertStamp(s, home, tz.zone).slice(11, 16);
  const h = (s: string) => s.slice(11, 16);
  return `${tz.city} ${t(start)}${end ? `–${t(end)}` : ""} · your ${h(start)}${end ? `–${h(end)}` : ""}`;
}
