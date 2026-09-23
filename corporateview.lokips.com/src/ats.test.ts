// Run: node --experimental-strip-types --test src/ats.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAtsReport, type AtsProfile } from "./ats.ts";

const NOW = new Date("2026-09-08");

const strong: AtsProfile = {
  name: "Arjun Mehta",
  username: "@arjun.mehta",
  role: "Senior Frontend Engineer",
  company: "TechNova AI",
  location: "Bangalore, India",
  about: "Senior frontend engineer and full-stack builder with 6+ years crafting intuitive interfaces for complex ML products. Ships React and TypeScript at enterprise scale, and cares about making AI accessible through clean, performant engineering that holds up under load.",
  openStatus: "open_to_work",
  topSkills: ["React", "TypeScript"],
  experience: [
    { role: "Senior Frontend Engineer", company: "TechNova AI", period: "Jan 2023 – Present", desc: "Leading frontend architecture for AI dashboards used by 50K+ users.", keyMetric: "50K+ users", techStack: ["React", "TypeScript", "D3.js"] },
    { role: "Frontend Developer", company: "CloudBridge", period: "Mar 2020 – Dec 2022", desc: "Reduced bundle size by 40%.", keyMetric: "40% smaller bundle", techStack: ["React", "Redux", "Jest"] },
  ],
  education: [{ school: "IIT Bombay", degree: "M.Tech, Computer Science", period: "2016 – 2018", activities: "Coding Club President" }],
  certs: [
    { name: "AWS Solutions Architect", issuer: "Amazon Web Services", date: "Mar 2025", credentialId: "AWS-1" },
    { name: "Google ML Engineer", issuer: "Google Cloud", date: "Aug 2023", credentialId: "GCP-1" },
    { name: "Meta Front-End", issuer: "Meta", date: "Jan 2023", credentialId: "META-1" },
  ],
  skills: [
    { name: "React", tier: "expert" }, { name: "TypeScript", tier: "expert" }, { name: "D3.js", tier: "expert" },
    { name: "Redux", tier: "proficient" }, { name: "Jest", tier: "proficient" }, { name: "Rust", tier: "familiar" },
  ],
  projects: [
    { name: "AI Dashboard Pro", tagline: "Enterprise analytics.", keywords: ["React", "D3.js"], lokipsUrl: "https://lokips.com/x" },
    { name: "PromptFlow", tagline: "Prompt management.", keywords: ["LLM"], lokipsUrl: "https://lokips.com/y" },
  ],
};

const empty: AtsProfile = {
  name: "Anon", username: "", role: "", company: "", location: "", about: "", openStatus: null,
  topSkills: [], experience: [], education: [], certs: [], skills: [], projects: [],
};

test("weights total 100 and no category over-scores", () => {
  const report = computeAtsReport(strong, NOW);
  assert.equal(report.categories.reduce((s, c) => s + c.weight, 0), 100);
  for (const c of report.categories) {
    assert.ok(c.got <= c.max, `${c.name} scored ${c.got}/${c.max}`);
    for (const k of c.checks) assert.ok(k.got >= 0 && k.got <= k.max, `${k.label} scored ${k.got}/${k.max}`);
  }
});

test("a complete profile lands in the upper bands", () => {
  const report = computeAtsReport(strong, NOW);
  assert.ok(report.overall >= 70, `expected >= 70, got ${report.overall}`);
  assert.ok(["Strong", "Excellent"].includes(report.band), report.band);
  assert.equal(report.gaps.length, 0);
  assert.equal(report.experienceLabel, "6 yrs 5 mos"); // Mar 2020–Dec 2022 (33) + Jan 2023–Present@2026-09 (44)
  assert.deepEqual(report.missingKeywords, ["Rust"]);
});

test("an empty profile is flagged at risk and never goes negative", () => {
  const report = computeAtsReport(empty, NOW);
  assert.ok(report.overall < 55, `expected < 55, got ${report.overall}`);
  assert.equal(report.band, "At risk");
  assert.ok(report.overall >= 0);
});

test("employment gaps over three months are detected", () => {
  const gapped = { ...strong, experience: [strong.experience[0], { ...strong.experience[1], period: "Mar 2020 – Jan 2022" }] };
  const report = computeAtsReport(gapped, NOW);
  assert.equal(report.gaps.length, 1);
  assert.match(report.gaps[0], /Jan 2022 – Jan 2023 \(12 months\)/);
});

test("stale certifications cost the recency check", () => {
  const stale = { ...strong, certs: strong.certs.map(c => ({ ...c, date: "Jan 2015" })) };
  assert.ok(computeAtsReport(stale, NOW).overall < computeAtsReport(strong, NOW).overall);
});

test("priority fixes are ranked by weighted points lost", () => {
  const { priorityFixes } = computeAtsReport(empty, NOW);
  assert.ok(priorityFixes.length > 0);
  for (let i = 1; i < priorityFixes.length; i += 1) {
    assert.ok(priorityFixes[i - 1].lost >= priorityFixes[i].lost);
  }
});
