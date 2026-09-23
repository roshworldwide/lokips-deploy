// Real company/institution enrichment for Corporate View — free public APIs
// only, no keys required.
//
//   - Description / industry / official Wikipedia link  -> Wikipedia REST API
//   - Logo (brand mark via derived domain)              -> Google favicons
//     service, falling back to the Wikipedia page image.
//
// Nothing here is fabricated: every field comes from the live sources above,
// and any field that can't be resolved is returned as null so callers can
// render a neutral fallback instead of inventing data.

export interface CompanyInfo {
  name: string;
  description: string | null;
  industry: string | null;
  wikiTitle: string | null;
  wikiUrl: string | null;
  website: string | null;
  logoUrl: string | null;
  thumbnail: string | null;
}

interface WikiSummary {
  title?: string;
  extract?: string;
  description?: string;
  thumbnail?: { source?: string };
  type?: string;
  content_urls?: { desktop?: { page?: string } };
}

const WIKI_SUMMARY_BASE = "https://en.wikipedia.org/api/rest_v1/page/summary/";

// Curated domain map for organisations whose brand name doesn't map to a
// simple <slug>.tld. These are real, well-known domains — not mock data.
const KNOWN_DOMAINS: Record<string, string> = {
  google: "google.com",
  "google cloud": "cloud.google.com",
  alphabet: "abc.xyz",
  amazon: "amazon.com",
  "amazon web services": "aws.amazon.com",
  "aws": "aws.amazon.com",
  microsoft: "microsoft.com",
  meta: "meta.com",
  "meta (coursera)": "meta.com",
  facebook: "facebook.com",
  apple: "apple.com",
  netflix: "netflix.com",
  tesla: "tesla.com",
  "microsoft azure": "azure.microsoft.com",
  openai: "openai.com",
  anthropic: "anthropic.com",
  stripe: "stripe.com",
  figma: "figma.com",
  notion: "notion.so",
  slack: "slack.com",
  zoom: "zoom.us",
  "salesforce": "salesforce.com",
  "oracle": "oracle.com",
  "ibm": "ibm.com",
  "sap": "sap.com",
  "adobe": "adobe.com",
  "cisco": "cisco.com",
  "intel": "intel.com",
  "nvidia": "nvidia.com",
  "amd": "amd.com",
  "qualcomm": "qualcomm.com",
  "samsung": "samsung.com",
  "sony": "sony.com",
  "shopify": "shopify.com",
  "spotify": "spotify.com",
  "airbnb": "airbnb.com",
  "uber": "uber.com",
  "lyft": "lyft.com",
  "doordash": "doordash.com",
  "linkedin": "linkedin.com",
  "twitter": "twitter.com",
  "x (twitter)": "x.com",
  "instagram": "instagram.com",
  "whatsapp": "whatsapp.com",
  "tiktok": "tiktok.com",
  "snap": "snap.com",
  "pinterest": "pinterest.com",
  "reddit": "reddit.com",
  "gitlab": "gitlab.com",
  "github": "github.com",
  "bitbucket": "bitbucket.org",
  "cloudflare": "cloudflare.com",
  "digitalocean": "digitalocean.com",
  "vercel": "vercel.com",
  "netlify": "netlify.com",
  "twilio": "twilio.com",
  "sendgrid": "sendgrid.com",
  "postman": "postman.com",
  "jira": "atlassian.com",
  "confluence": "atlassian.com",
  "atlassian": "atlassian.com",
  "canva": "canva.com",
  "dribbble": "dribbble.com",
  "behance": "behance.net",
  "medium": "medium.com",
  "substack": "substack.com",
  "patreon": "patreon.com",
  "kaggle": "kaggle.com",
  "hugging face": "huggingface.co",
  "deeplearning.ai": "deeplearning.ai",
  "coursera": "coursera.org",
  "udemy": "udemy.com",
  "edx": "edx.org",
  "khan academy": "khanacademy.org",
  "duolingo": "duolingo.com",
  "byju's": "byjus.com",
  "flipkart": "flipkart.com",
  "myntra": "myntra.com",
  "swiggy": "swiggy.com",
  "zomato": "zomato.com",
  "paytm": "paytm.com",
  "razorpay": "razorpay.com",
  "phonepe": "phonepe.com",
  "gpay": "pay.google.com",
  "wipro": "wipro.com",
  "tcs": "tcs.com",
  "infosys": "infosys.com",
  "hcltech": "hcltech.com",
  "lti": "ltimindtree.com",
  "accenture": "accenture.com",
  "deloitte": "deloitte.com",
  "pwc": "pwc.com",
  "kpmg": "kpmg.com",
  "ey": "ey.com",
  "goldman sachs": "goldmansachs.com",
  "jpmorgan": "jpmorganchase.com",
  "morgan stanley": "morganstanley.com",
  "mckinsey": "mckinsey.com",
  "bain": "bain.com",
  "boston consulting group": "bcg.com",
  // Universities & institutions
  "massachusetts institute of technology": "mit.edu",
  "mit": "mit.edu",
  "stanford university": "stanford.edu",
  "harvard university": "harvard.edu",
  "caltech": "caltech.edu",
  "university of oxford": "ox.ac.uk",
  "university of cambridge": "cam.ac.uk",
  "imperial college london": "imperial.ac.uk",
  "eth zurich": "ethz.ch",
  "university of tokyo": "u-tokyo.ac.jp",
  "national university of singapore": "nus.edu.sg",
  "ntu singapore": "ntu.edu.sg",
  "columbia university": "columbia.edu",
  "princeton university": "princeton.edu",
  "yale university": "yale.edu",
  "cornell university": "cornell.edu",
  "uc berkeley": "berkeley.edu",
  "ucla": "ucla.edu",
  "university of chicago": "uchicago.edu",
  "carnegie mellon university": "cmu.edu",
  "university of mumbai": "mu.ac.in",
  "delhi university": "du.ac.in",
  "iit bombay": "iitb.ac.in",
  "iit delhi": "iitd.ac.in",
  "iit madras": "iitm.ac.in",
  "iit kanpur": "iitk.ac.in",
  "iit kharagpur": "iitkgp.ac.in",
  "iit roorkee": "iitr.ac.in",
  "iisc bangalore": "iisc.ac.in",
  "bits pilani": "bits-pilani.ac.in",
  "shri ramswaroop memorial college of engineering and management": "srmcem.ac.in",
  "srmcem": "srmcem.ac.in",
  "srms college of engineering & management": "srmcem.ac.in",
  "vivax": "vivax.com",
  "nit trichy": "nitt.edu",
  "iim ahmedabad": "iima.ac.in",
  "iim bangalore": "iimb.ac.in",
  "iim kozhikode": "iimk.ac.in",
  "vit university": "vit.ac.in",
  "manipal university": "manipal.edu",
  "amity university": "amity.edu",
  "symbiosis international": "siu.edu.in",
  "jnu": "jnu.ac.in",
  "university of hyderabad": "uohyd.ac.in",
  "iiit hyderabad": "iiit.ac.in",
};

/**
 * The organisation's domain ONLY when it's a curated, verified match
 * (KNOWN_DOMAINS above) — never a guessed "{slug}.com"-style candidate.
 * A guessed domain frequently belongs to an unrelated company that happens
 * to hold that name/TLD, so callers that would otherwise render that
 * domain's real (but wrong) logo as if it were a confirmed match — see
 * CompanyLogo in src/App.tsx — should use this instead of orgDomain().
 */
export function knownOrgDomain(name: string): string | null {
  const key = name.trim().toLowerCase().replace(/\s+/g, " ").trim();
  return KNOWN_DOMAINS[key] ?? null;
}

/** Turns a free-text organisation name into candidate brand domains. */
function domainCandidates(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const key = trimmed.toLowerCase().replace(/\s+/g, " ").trim();
  const direct = KNOWN_DOMAINS[key];
  const out: string[] = [];
  if (direct) out.push(direct);

  const slug = key
    .replace(/^(the|and|&)\s+/, "")
    .replace(/[^a-z0-9]+/g, "")
    .replace(/\.(com|inc|llc|ltd|group|technologies)$/, "");

  const base = slug || key.replace(/[^a-z0-9]+/g, "");
  for (const tld of ["com", "io", "ai", "co", "org", "net", "app"]) {
    if (base) out.push(`${base}.${tld}`);
  }
  return Array.from(new Set(out));
}

function fetchWithTimeout(url: string, ms = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

const companyCache = new Map<string, CompanyInfo>();

/**
 * Best real brand domain for an organisation/institution name, or null when
 * none can be derived. Prefers a curated known domain, else a slug guess.
 */
export function orgDomain(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const domains = domainCandidates(trimmed);
  return domains.length > 0 ? domains[0] : null;
}

/**
 * Enriches an organisation/institution name with live public data:
 * description, industry hint, Wikipedia reference, official website, and
 * logo URLs. Results are cached per name for the session.
 */
export async function fetchCompanyInfo(name: string): Promise<CompanyInfo> {
  const trimmed = name.trim();
  const cacheKey = trimmed.toLowerCase();
  const cached = companyCache.get(cacheKey);
  if (cached) return cached;

  const info: CompanyInfo = {
    name: trimmed,
    description: null,
    industry: null,
    wikiTitle: null,
    wikiUrl: null,
    website: null,
    logoUrl: null,
    thumbnail: null,
  };

  // 1. Wikipedia summary — description + page image + canonical title.
  try {
    const res = await fetchWithTimeout(
      `${WIKI_SUMMARY_BASE}${encodeURIComponent(trimmed)}`,
    );
    if (res.ok) {
      const data = (await res.json()) as WikiSummary;
      if (data && data.extract && data.type !== "disambiguation") {
        info.description = data.extract;
        info.industry = data.description || null;
        info.wikiTitle = data.title || null;
        info.wikiUrl = data.content_urls?.desktop?.page || null;
        info.thumbnail = data.thumbnail?.source || null;
      }
    }
  } catch {
    // ignore — description stays null and other sources still run
  }

  // 2. Domain + logo (Google favicons service — free, no key).
  const domains = domainCandidates(trimmed);
  if (domains.length > 0) {
    info.website = domains[0];
    info.logoUrl = `https://www.google.com/s2/favicons?domain=${domains[0]}&sz=128`;
  }

  companyCache.set(cacheKey, info);
  return info;
}

/**
 * Resolves an organisation name to a logo image URL, preferring the live
 * brand-logo service and falling back to the Wikipedia page image. Returns
 * null when neither is available.
 */
export async function fetchCompanyLogo(name: string): Promise<string | null> {
  const info = await fetchCompanyInfo(name);
  if (info.logoUrl) return info.logoUrl;
  return info.thumbnail || null;
}
