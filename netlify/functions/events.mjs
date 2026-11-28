// Finds upcoming London events: Parallel Search finds pages, and each event's own
// structured data (schema.org JSON-LD) supplies the date, place and image.
// Nothing is made up: events without a date and a London location are dropped.
const SITES = ['lu.ma', 'luma.com', 'eventbrite.co.uk', 'eventbrite.com', 'meetup.com'];
const SEARCHES = [
  ['Upcoming in-person tech, AI and hackathon events in London', ['London tech events this week', 'London hackathon December 2026']],
  ['Upcoming in-person design, product and startup meetups in London', ['London design meetup', 'London startup networking event']],
  ['Upcoming in-person talks, workshops and community socials in London', ['London workshops and talks', 'London community social events']],
];

const allowed = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && SITES.some((s) => u.hostname === s || u.hostname.endsWith('.' + s));
  } catch { return false; }
};
const clean = (s, n) => String(s ?? '')
  .replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim().slice(0, n);
const inLondon = (lat, lng) => lat > 51.28 && lat < 51.70 && lng > -0.52 && lng < 0.34;

async function search(key, [objective, queries]) {
  const res = await fetch('https://api.parallel.ai/v1/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({
      objective, search_queries: queries, mode: 'fast',
      advanced_settings: { max_results: 10, source_policy: { include_domains: SITES } },
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error('Parallel ' + res.status);
  return (await res.json()).results || [];
}

function findEvents(node, out) {
  if (Array.isArray(node)) { node.forEach((n) => findEvents(n, out)); return; }
  if (!node || typeof node !== 'object') return;
  const types = [].concat(node['@type'] || []);
  if (types.some((t) => typeof t === 'string' && /Event$|^Festival$|^Hackathon$/.test(t)) && node.name && node.startDate) out.push(node);
  Object.values(node).forEach((v) => { if (v && typeof v === 'object') findEvents(v, out); });
}

async function readPage(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fomo-events/1.0)', accept: 'text/html' }, signal: AbortSignal.timeout(3500) });
    if (!res.ok || !allowed(res.url)) return [];
    const html = await res.text();
    const found = [];
    for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try { findEvents(JSON.parse(m[1]), found); } catch { /* skip bad JSON */ }
    }
    return found.map((e) => ({ raw: e, page: url }));
  } catch { return []; }
}

function category(title) {
  const rules = [['Hackathons', /hack/i], ['Workshops', /workshop|masterclass|bootcamp/i], ['Conferences', /conference|summit|expo/i],
    ['Seminars', /seminar|lecture/i], ['Talks', /talk|panel|fireside/i], ['Networking', /network|mixer|breakfast|brunch/i], ['Socials', /social|party|drinks|club/i]];
  return rules.find(([, r]) => r.test(title))?.[0] || 'Meetups';
}
const topic = (text) => [['AI', /\bAI\b|machine learning|LLM/i], ['Design', /design|\bUX\b/i], ['Tech', /tech|developer|code|data|software|hack/i],
  ['Startups', /founder|startup/i], ['Product', /product/i], ['Art', /\bart\b|gallery/i]].find(([, r]) => r.test(text))?.[0] || 'London';

function shape({ raw, page }) {
  if (/Cancelled|Postponed|MovedOnline/i.test(raw.eventStatus || '') || /OnlineEventAttendanceMode/i.test(raw.eventAttendanceMode || '')) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate);
  const start = new Date(raw.startDate);
  const now = Date.now();
  if (!(start.getTime() > now - 6 * 3600e3 && start.getTime() < now + 45 * 86400e3)) return null;
  const place = [].concat(raw.location || []).find((l) => l && (l.address || l.geo));
  if (!place) return null;
  const a = typeof place.address === 'string' ? { streetAddress: place.address } : place.address || {};
  const address = [place.name, a.streetAddress, a.addressLocality, a.postalCode].filter(Boolean).join(', ');
  const lat = Number(place.geo?.latitude), lng = Number(place.geo?.longitude);
  const hasGeo = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0;
  if (hasGeo ? !inLondon(lat, lng) : !/london/i.test(address)) return null;
  const url = allowed(raw.url) ? raw.url : page;
  const image = [].concat(raw.image || [])[0];
  const src = typeof image === 'string' ? image : image?.url;
  const title = clean(raw.name, 80);
  const about = clean(raw.description, 280);
  const offer = [].concat(raw.offers || [])[0];
  const price = offer && Number(offer.price ?? offer.lowPrice);
  return {
    id: url + '|' + start.toISOString(), url, title, about, dateOnly, start: start.toISOString(),
    type: category(title), tags: [topic(title + ' ' + about)],
    area: clean(place.name || a.addressLocality || 'London', 40),
    postcode: (address.match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i) || [])[0],
    lat: hasGeo ? lat : null, lng: hasGeo ? lng : null,
    image: /^https:\/\//.test(src || '') ? src : null,
    host: clean([].concat(raw.organizer || [])[0]?.name, 60),
    price: price === 0 ? 'Free' : price > 0 ? 'From £' + price : null,
  };
}

// Postcode lookup for listings without coordinates (marked as approximate).
async function locate(e) {
  if (e.lat !== null) return e;
  if (!e.postcode) return null;
  try {
    const res = await fetch('https://api.postcodes.io/postcodes/' + encodeURIComponent(e.postcode), { signal: AbortSignal.timeout(2000) });
    const r = (await res.json()).result;
    return r && inLondon(r.latitude, r.longitude) ? { ...e, lat: r.latitude, lng: r.longitude, approximate: true } : null;
  } catch { return null; }
}

const reply = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json',
    'cache-control': 'public, max-age=0, must-revalidate',
    ...(cache ? { 'netlify-cdn-cache-control': 'public, durable, max-age=3600, stale-while-revalidate=86400' } : {}),
  },
});

export default async () => {
  const key = process.env.PARALLEL_API_KEY;
  if (!key) return reply(503, { error: 'PARALLEL_API_KEY is not set', events: [] });
  const searched = await Promise.allSettled(SEARCHES.map((s) => search(key, s)));
  const errors = searched.filter((r) => r.status === 'rejected').map((r) => String(r.reason.message));
  const urls = [...new Set(searched.flatMap((r) => r.value || []).map((r) => r.url).filter(allowed))].slice(0, 24);
  const pages = (await Promise.all(urls.map(readPage))).flat();
  const seen = new Set();
  const shaped = pages.map(shape).filter((e) => {
    if (!e) return false;
    const k = e.title.toLowerCase() + e.start.slice(0, 10);
    return !seen.has(k) && seen.add(k);
  }).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 40);
  const events = (await Promise.all(shaped.map(locate))).filter(Boolean).map(({ postcode, ...e }) => e);
  return reply(events.length ? 200 : 502, { events, stats: { pagesFound: urls.length, listingsRead: pages.length, kept: events.length, errors } }, events.length > 0);
};
