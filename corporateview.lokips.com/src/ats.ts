// @section: ats-score-engine
// Pure ATS scoring for a Corporate View profile. No DOM, no React — so it can be
// checked with `node --experimental-strip-types --test src/ats.test.ts`.

export type AtsProfile = {
  name: string;
  username: string;
  role: string;
  company: string;
  location: string;
  about: string;
  openStatus: string | null;
  topSkills: string[];
  experience: { role: string; company: string; period: string; desc: string; keyMetric?: string; techStack: string[] }[];
  education: { school: string; degree: string; period: string; activities?: string | null }[];
  certs: { name: string; issuer: string; date: string; credentialId?: string }[];
  skills: { name: string; tier: string }[];
  projects: { name: string; tagline: string; keywords: string[]; lokipsUrl?: string }[];
};

export type AtsCheck = { label: string; got: number; max: number; detail: string };
export type AtsCategory = { name: string; weight: number; got: number; max: number; pct: number; checks: AtsCheck[] };
export type AtsFix = { category: string; label: string; detail: string; lost: number };
export type AtsReport = {
  overall: number;
  band: string;
  bandNote: string;
  categories: AtsCategory[];
  monthsOfExperience: number;
  experienceLabel: string;
  gaps: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  priorityFixes: AtsFix[];
};

const words = (text: string) => (text || "").match(/[A-Za-z0-9+#.]+/g) || [];

/** "Jan 2023" | "Present" -> Date. Null when the token is not a date we can parse. */
function parseMonth(token: string, now: Date): Date | null {
  const value = (token || "").trim();
  if (!value) return null;
  if (/present|current|now|ongoing/i.test(value)) return now;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** "Jan 2023 – Present" -> [start, end]; either side may be null. */
function parsePeriod(period: string, now: Date): [Date | null, Date | null] {
  const [from, to] = (period || "").split(/[–—-]|\bto\b/i);
  return [parseMonth(from || "", now), parseMonth(to || "", now)];
}

const monthsBetween = (a: Date, b: Date) =>
  (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());

const check = (label: string, got: number, max: number, detail: string): AtsCheck => ({
  label,
  got: Math.max(0, Math.min(max, Math.round(got * 10) / 10)),
  max,
  detail,
});

const ratio = (part: number, total: number) => (total > 0 ? part / total : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function computeAtsReport(profile: AtsProfile, now = new Date()): AtsReport {
  const exp = profile.experience || [];
  const skills = profile.skills || [];
  const certs = profile.certs || [];
  const education = profile.education || [];
  const projects = profile.projects || [];

  // --- shared derivations -------------------------------------------------
  const corpus = [
    profile.about,
    ...exp.map(e => `${e.role} ${e.company} ${e.desc} ${e.keyMetric || ""} ${(e.techStack || []).join(" ")}`),
    ...projects.map(p => `${p.name} ${p.tagline} ${(p.keywords || []).join(" ")}`),
    ...certs.map(c => `${c.name} ${c.issuer}`),
  ].join(" ").toLowerCase();

  const matchedKeywords = skills.filter(s => corpus.includes(s.name.toLowerCase())).map(s => s.name);
  const missingKeywords = skills.filter(s => !corpus.includes(s.name.toLowerCase())).map(s => s.name);

  const periods = exp.map(e => parsePeriod(e.period, now));
  const datedRoles = periods.filter(([from, to]) => from && to).length;
  const spans = periods
    .filter((p): p is [Date, Date] => Boolean(p[0] && p[1]))
    .sort((a, b) => a[0].getTime() - b[0].getTime());

  let monthsOfExperience = 0;
  let coveredMs = 0;
  const gaps: string[] = [];
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  for (const [from, to] of spans) {
    monthsOfExperience += Math.max(0, monthsBetween(from, to));
    if (coveredMs) {
      const coveredTo = new Date(coveredMs);
      const gapMonths = monthsBetween(coveredTo, from);
      if (gapMonths > 3) gaps.push(`${fmt(coveredTo)} – ${fmt(from)} (${plural(gapMonths, "month")})`);
    }
    coveredMs = Math.max(coveredMs, to.getTime());
  }
  const years = Math.floor(monthsOfExperience / 12);
  const restMonths = monthsOfExperience % 12;
  const experienceLabel = monthsOfExperience
    ? `${plural(years, "yr")}${restMonths ? ` ${plural(restMonths, "mo")}` : ""}`
    : "not derivable from listed dates";

  const summaryWords = words(profile.about).length;
  const roleTerms = words(profile.role).filter(w => w.length > 3).map(w => w.toLowerCase());
  const summaryLower = (profile.about || "").toLowerCase();
  const roleEcho = roleTerms.filter(t => summaryLower.includes(t)).length;
  const skillEcho = (profile.topSkills || []).filter(s => summaryLower.includes(s.toLowerCase())).length;

  const quantified = exp.filter(e => Boolean(e.keyMetric)).length;
  const numericDesc = exp.filter(e => /\d/.test(e.desc || "")).length;
  const stacked = exp.filter(e => (e.techStack || []).length >= 3).length;

  const tiered = skills.filter(s => Boolean(s.tier)).length;
  const expertSkills = skills.filter(s => s.tier === "expert");
  const expertEvidenced = expertSkills.filter(s => corpus.includes(s.name.toLowerCase())).length;

  const datedEducation = education.filter(e => Boolean(e.period)).length;
  const withDetail = education.filter(e => Boolean(e.activities)).length;
  const identifiedCerts = certs.filter(c => Boolean(c.credentialId)).length;
  const recentCerts = certs.filter(c => {
    const issued = parseMonth(c.date, now);
    return issued ? monthsBetween(issued, now) <= 24 : false;
  }).length;
  const taggedProjects = projects.filter(p => (p.keywords || []).length > 0).length;
  const linkedProjects = projects.filter(p => Boolean(p.lokipsUrl)).length;

  // --- categories ---------------------------------------------------------
  const categories: AtsCategory[] = [
    {
      name: "Contact & Identity",
      weight: 10,
      checks: [
        check("Full name parseable", words(profile.name).length >= 2 ? 2 : 0, 2,
          words(profile.name).length >= 2 ? `Parsed as "${profile.name}".` : "Parsers need a first and last name on the top line."),
        check("Current title and employer", profile.role && profile.company ? 2 : 0, 2,
          profile.role && profile.company ? `${profile.role} at ${profile.company}.` : "Add a current title and employer so recency filters can match."),
        check("Location", profile.location ? 2 : 0, 2,
          profile.location ? `${profile.location}.` : "Location drives most geography filters — add city and country."),
        check("Public profile URL", profile.username ? 2 : 0, 2,
          profile.username ? `corporateview.lokips.com/${profile.username}` : "No canonical profile link for the header."),
        check("Availability signal", profile.openStatus ? 2 : 0, 2,
          profile.openStatus ? `Status published as "${profile.openStatus.replace(/_/g, " ")}".` : "No availability status — recruiters cannot filter you into active pools."),
      ],
    },
    {
      name: "Professional Summary",
      weight: 12,
      checks: [
        check("Summary present", summaryWords > 0 ? 3 : 0, 3,
          summaryWords > 0 ? `${plural(summaryWords, "word")} of summary copy.` : "No summary — the top third of a resume is what most ATS rankers weight highest."),
        check("Length in the 30–120 word band",
          summaryWords >= 30 && summaryWords <= 120 ? 4 : summaryWords >= 15 && summaryWords <= 160 ? 2 : 0, 4,
          summaryWords >= 30 && summaryWords <= 120
            ? `${plural(summaryWords, "word")} — inside the band parsers index cleanly.`
            : `${plural(summaryWords, "word")} — aim for 30–120 so the whole summary is indexed.`),
        check("Echoes the target role", roleTerms.length ? (roleEcho / roleTerms.length) * 2.5 : 0, 2.5,
          roleEcho ? `Matches ${plural(roleEcho, "term")} from "${profile.role}".` : `The summary never repeats the job title "${profile.role}" — title match is a direct ranking signal.`),
        check("Echoes headline skills", Math.min(skillEcho, 2) * 1.25, 2.5,
          skillEcho ? `Names ${plural(skillEcho, "headline skill")} in the summary.` : "None of the headline skills appear in the summary."),
      ],
    },
    {
      name: "Work Experience",
      weight: 26,
      checks: [
        check("At least two roles listed", Math.min(exp.length, 2) * 2, 4, `${plural(exp.length, "role")} listed.`),
        check("Every role has a parseable date range", ratio(datedRoles, exp.length) * 5, 5,
          datedRoles === exp.length ? "All date ranges parse to month precision." : `${exp.length - datedRoles} of ${exp.length} roles have dates an ATS cannot read.`),
        check("Quantified impact per role", ratio(quantified, exp.length) * 6, 6,
          `${quantified} of ${exp.length} roles carry a measurable outcome.`),
        check("Numbers inside the role descriptions", ratio(numericDesc, exp.length) * 5, 5,
          `${numericDesc} of ${exp.length} descriptions contain a figure (scale, %, count).`),
        check("Technology listed per role", ratio(stacked, exp.length) * 4, 4,
          `${stacked} of ${exp.length} roles list 3+ technologies for keyword matching.`),
        check("No unexplained employment gap", gaps.length ? 0 : 2, 2,
          gaps.length ? `Gap detected: ${gaps.join("; ")}.` : `Continuous history — ${experienceLabel} of experience.`),
      ],
    },
    {
      name: "Skills & Keywords",
      weight: 18,
      checks: [
        check("Skill inventory depth", Math.min(ratio(skills.length, 10), 1) * 4, 4,
          `${plural(skills.length, "skill")} listed (10+ recommended).`),
        check("Proficiency declared", ratio(tiered, skills.length) * 3, 3,
          `${tiered} of ${skills.length} skills carry a proficiency tier.`),
        check("Skills backed by experience text", ratio(matchedKeywords.length, skills.length) * 7, 7,
          `${matchedKeywords.length} of ${skills.length} skills also appear in experience or project copy — keyword scoring counts context, not the skills list alone.`),
        check("Expert-tier skills evidenced", ratio(expertEvidenced, expertSkills.length) * 4, 4,
          expertSkills.length ? `${expertEvidenced} of ${expertSkills.length} expert-tier skills are evidenced in the work history.` : "No expert-tier skills declared."),
      ],
    },
    {
      name: "Education",
      weight: 10,
      checks: [
        check("Degree and institution", education.some(e => e.degree && e.school) ? 4 : 0, 4,
          education.length ? `${plural(education.length, "entry", "entries")} with degree and institution.` : "No education entry — many ATS screens hard-filter on a degree field."),
        check("Dates present", ratio(datedEducation, education.length) * 3, 3,
          `${datedEducation} of ${education.length} entries are dated.`),
        check("Programme detail recorded", ratio(withDetail, education.length) * 3, 3,
          `${withDetail} of ${education.length} entries describe coursework or activities — the extra keywords are what education filters match on.`),
      ],
    },
    {
      name: "Certifications",
      weight: 10,
      checks: [
        check("At least one certification", certs.length ? 3 : 0, 3, `${plural(certs.length, "certification")} listed.`),
        check("Portfolio of three or more", certs.length >= 3 ? 2 : 0, 2,
          certs.length >= 3 ? "Depth is enough to clear credential-weighted screens." : "Fewer than three certifications limits credential keyword matches."),
        check("Recent within 24 months", recentCerts ? 3 : 0, 3,
          recentCerts ? `${plural(recentCerts, "certification")} issued in the last 24 months.` : "No certification issued in the last 24 months — recency filters treat this as stale."),
        check("Credential IDs published", ratio(identifiedCerts, certs.length) * 2, 2,
          `${identifiedCerts} of ${certs.length} certifications carry a verifiable credential ID.`),
      ],
    },
    {
      name: "Projects & Portfolio",
      weight: 8,
      checks: [
        check("Two or more projects", Math.min(projects.length, 2) * 1.5, 3, `${plural(projects.length, "project")} listed.`),
        check("Keywords per project", ratio(taggedProjects, projects.length) * 3, 3,
          `${taggedProjects} of ${projects.length} projects are tagged with technologies.`),
        check("Reachable project links", ratio(linkedProjects, projects.length) * 2, 2,
          `${linkedProjects} of ${projects.length} projects link out.`),
      ],
    },
    {
      name: "Format & Parseability",
      weight: 6,
      checks: [
        check("Single-column text export", 2, 2, "The ATS export is a single-column PDF with a real text layer — no tables, columns or images to confuse a parser."),
        check("Standard section headings", 2, 2, "Uses the headings parsers expect: Experience, Education, Skills, Projects, Certifications."),
        check("Machine-readable dates", ratio(datedRoles, exp.length) * 2, 2,
          datedRoles === exp.length ? "All experience dates use the Mon YYYY format parsers expect." : "Some date ranges cannot be parsed to month precision."),
      ],
    },
  ].map(category => {
    const got = category.checks.reduce((sum, c) => sum + c.got, 0);
    const max = category.checks.reduce((sum, c) => sum + c.max, 0);
    return { ...category, got: Math.round(got * 10) / 10, max, pct: max ? got / max : 0 };
  });

  const overall = Math.round(categories.reduce((sum, c) => sum + c.pct * c.weight, 0));

  const priorityFixes: AtsFix[] = categories
    .flatMap(category => category.checks
      .filter(c => c.got < c.max)
      .map(c => ({ category: category.name, label: c.label, detail: c.detail, lost: ((c.max - c.got) / category.max) * category.weight })))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, 6)
    .map(fix => ({ ...fix, lost: Math.round(fix.lost * 10) / 10 }));

  const [band, bandNote] =
    overall >= 85 ? ["Excellent", "Clears keyword and parsing screens at most enterprise ATS platforms."] :
    overall >= 70 ? ["Strong", "Parses cleanly; a few keyword and recency gaps cost ranking position."] :
    overall >= 55 ? ["Needs work", "Parses, but thin keyword evidence will push this below the shortlist cut on competitive roles."] :
    ["At risk", "Likely filtered before a human review. Fix the priority items before applying."];

  return {
    overall,
    band,
    bandNote,
    categories,
    monthsOfExperience,
    experienceLabel,
    gaps,
    matchedKeywords,
    missingKeywords,
    priorityFixes,
  };
}
