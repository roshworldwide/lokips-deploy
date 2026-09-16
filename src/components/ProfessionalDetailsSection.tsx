import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Upload, FileText, Trash2, Plus, X, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage } from '@/lib/apiClient';
import { SKILL_SUGGESTIONS } from '@/lib/skillSuggestions';
import {
  EMPTY_CERTIFICATION,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  EMPTY_PROFESSIONAL,
  fetchMyProfessional,
  removeResume,
  reparseResume,
  saveMyProfessional,
  setCorporateViewPublished,
  uploadResume,
  type ProfessionalData,
} from '@/lib/api/professional';

const MAX_RESUME_MB = 10;
/**
 * What the server can actually read (`resumeKindForExtension` in
 * `backend/src/lib/resumeParse.ts`). This used to be PDF alone, which greyed
 * out every other row in the file picker with no explanation — a .docx or a
 * phone photo of a resume simply could not be selected, even though the
 * backend and the iOS app have both accepted them all along.
 */
const RESUME_EXTS = ['.pdf', '.docx', '.rtf', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp'] as const;
/** Widened with MIME types too: some browsers match on type, not extension. */
const RESUME_ACCEPT = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/rtf',
  'text/plain',
  'text/markdown',
  'image/png',
  'image/jpeg',
  'image/webp',
  ...RESUME_EXTS,
].join(',');

/** A titled card wrapper used for each experience / education / certification. */
function EntryCard({ title, onRemove, children }: { title: string; onRemove: () => void; children: React.ReactNode }) {
  return (
    <div className="border border-border rounded-xl p-4 space-y-3 bg-muted/20">
      <div className="flex items-center justify-between">
        <h5 className="font-semibold text-sm">{title}</h5>
        <button type="button" onClick={onRemove} className="text-muted-foreground hover:text-red-500" aria-label={`Remove ${title}`}>
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  );
}

/** Comma/enter-driven tag input with autocomplete over a known skill list. */
function SkillsInput({ skills, onChange }: { skills: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const suggestions = draft.trim().length >= 1
    ? SKILL_SUGGESTIONS.filter(
        (s) => s.toLowerCase().includes(draft.trim().toLowerCase()) && !skills.some((k) => k.toLowerCase() === s.toLowerCase()),
      ).slice(0, 8)
    : [];

  const add = (value: string) => {
    const v = value.trim();
    if (!v) return;
    if (skills.some((s) => s.toLowerCase() === v.toLowerCase())) { setDraft(''); return; }
    onChange([...skills, v]);
    setDraft('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {skills.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm">
            {s}
            <button type="button" onClick={() => onChange(skills.filter((x) => x !== s))} aria-label={`Remove ${s}`}>
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="relative">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); }
            if (e.key === 'Backspace' && !draft && skills.length) onChange(skills.slice(0, -1));
          }}
          placeholder="Type a skill and press Enter…"
        />
        {suggestions.length > 0 && (
          <div className="absolute z-20 left-0 right-0 mt-1 bg-background border border-border rounded-lg shadow-lg max-h-56 overflow-y-auto">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                onClick={() => add(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Professional Details — resume-first.
 *
 * Upload a resume once and the backend AI-parses it into structured data
 * (experience, education, skills, certifications…), which is then fully
 * editable here. Saving writes the structured document that powers the user's
 * Corporate View page.
 */
export function ProfessionalDetailsSection() {
  const { toast } = useToast();
  const [data, setData] = useState<ProfessionalData>(EMPTY_PROFESSIONAL);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [parsingAvailable, setParsingAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  // Corporate View opt-in: saving details is a draft, this switch publishes.
  const [published, setPublished] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyProfessional()
      .then((r) => {
        if (cancelled) return;
        setData({ ...EMPTY_PROFESSIONAL, ...r.data });
        setResumeName(r.resumeName);
        setParsingAvailable(r.parsingAvailable);
        setPublished(!!r.published);
        setCanPublish(!!r.canPublish);
      })
      .catch(() => {/* first-time users simply have nothing yet */})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const patch = (p: Partial<ProfessionalData>) => setData((d) => ({ ...d, ...p }));

  const handleFile = async (file: File) => {
    const name = file.name.toLowerCase();
    if (!RESUME_EXTS.some((ext) => name.endsWith(ext))) {
      toast({
        title: "That file can't be read",
        description: 'Upload a PDF, a Word .docx, an RTF or text file, or a photo of your resume.',
        variant: 'destructive',
      });
      return;
    }
    if (file.size > MAX_RESUME_MB * 1024 * 1024) {
      toast({ title: 'File too large', description: `Resumes must be under ${MAX_RESUME_MB} MB.`, variant: 'destructive' });
      return;
    }
    setParsing(true);
    setNotice(null);
    try {
      const res = await uploadResume(file);
      setResumeName(res.resumeName ?? file.name);
      if (res.parsed && res.data) {
        // Merge: never blank out something the user already typed.
        setData((prev) => mergeParsed(prev, res.data!));
      }
      setNotice(res.message);
    } catch (e) {
      toast({ title: 'Upload failed', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setParsing(false);
    }
  };

  const handleReparse = async () => {
    setParsing(true);
    setNotice(null);
    try {
      const res = await reparseResume();
      if (res.parsed && res.data) setData((prev) => mergeParsed(prev, res.data!));
      setNotice(res.message);
    } catch (e) {
      toast({ title: 'Could not re-parse', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setParsing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveMyProfessional(data);
      toast({ title: 'Professional details saved', description: 'Your Corporate View has been updated.' });
    } catch (e) {
      toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Resume upload ─────────────────────────────────────────────── */}
      <div>
        <h4 className="font-semibold mb-2 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          Upload Resume
        </h4>
        <p className="text-sm text-muted-foreground mb-3">
          Upload your resume and we'll fill in everything below automatically. A PDF, Word document, or even a photo works. You can edit any field afterwards.
        </p>

        {resumeName ? (
          <div className="flex flex-wrap items-center gap-3 p-4 border border-border rounded-xl">
            <FileText className="w-5 h-5 text-primary flex-shrink-0" />
            <span className="font-medium text-sm flex-1 min-w-0 truncate">{resumeName}</span>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={parsing}>
              Re-upload
            </Button>
            {parsingAvailable && (
              <Button variant="outline" size="sm" onClick={handleReparse} disabled={parsing}>
                {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1" />}
                Parse again
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-red-500"
              disabled={parsing}
              onClick={async () => {
                try { await removeResume(); setResumeName(null); setNotice(null); }
                catch (e) { toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' }); }
              }}
            >
              Remove
            </Button>
          </div>
        ) : (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${dragOver ? 'border-primary bg-primary/5' : 'border-border'}`}
          >
            <Upload className="w-8 h-8 mx-auto mb-3 text-muted-foreground" />
            <p className="font-medium mb-1">Drag &amp; drop your resume here</p>
            <p className="text-sm text-muted-foreground mb-4">PDF, Word, RTF, text or a photo — up to {MAX_RESUME_MB} MB</p>
            <Button onClick={() => fileRef.current?.click()} disabled={parsing}>
              {parsing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Reading your resume…</> : 'Choose File'}
            </Button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept={RESUME_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.currentTarget.value = ''; }}
        />
        {parsing && (
          <p className="text-sm text-muted-foreground mt-3 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Reading your resume and filling in the fields…
          </p>
        )}
        {notice && !parsing && (
          <p className="text-sm mt-3 p-3 rounded-lg bg-primary/10 text-primary">{notice}</p>
        )}
      </div>

      {/* ── Publish Corporate View ────────────────────────────────────────
          The Open to Work / Hiring switches that used to sit here are gone:
          hire status belongs to Corporate View, not to Lokips social. What
          remains is the opt-in itself — until it is on, the Lokips profile
          shows no Corporate View tag at all. */}
      <div className="flex items-start justify-between gap-4 border border-border rounded-xl p-4">
        <div className="min-w-0">
          <div className="text-sm font-medium">Publish Corporate View</div>
          <p className="text-xs text-muted-foreground mt-1">
            {canPublish
              ? 'Shows a Corporate View link on your Lokips profile. Off keeps your profile purely social.'
              : 'Add a resume, experience, education or skills first — then you can publish.'}
          </p>
        </div>
        <Switch
          checked={published}
          disabled={publishing || (!published && !canPublish)}
          onCheckedChange={async (next) => {
            setPublishing(true);
            const previous = published;
            setPublished(next);
            try {
              await setCorporateViewPublished(next);
            } catch (e) {
              setPublished(previous);
              toast({
                title: "Couldn't update Corporate View",
                description: apiErrorMessage(e),
                variant: 'destructive',
              });
            } finally {
              setPublishing(false);
            }
          }}
        />
      </div>

      {/* ── Headline ──────────────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Current Role</Label>
          <Input value={data.currentRole} onChange={(e) => patch({ currentRole: e.target.value })} placeholder="Senior Product Designer" />
        </div>
        <div>
          <Label>Current Company</Label>
          <Input value={data.currentCompany} onChange={(e) => patch({ currentCompany: e.target.value })} placeholder="Acme Inc." />
        </div>
        <div>
          <Label>Industry</Label>
          <Input value={data.industry} onChange={(e) => patch({ industry: e.target.value })} placeholder="Software" />
        </div>
        <div>
          <Label>Years of Experience</Label>
          <Input value={data.yearsOfExperience} onChange={(e) => patch({ yearsOfExperience: e.target.value })} placeholder="5" />
        </div>
      </div>
      <div>
        <Label>Professional Summary</Label>
        <Textarea value={data.summary} onChange={(e) => patch({ summary: e.target.value })} rows={3} placeholder="A sentence or two about what you do." />
      </div>

      {/* ── Experience ────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">Work Experience</h4>
          <Button variant="outline" size="sm" onClick={() => patch({ experiences: [...data.experiences, { ...EMPTY_EXPERIENCE }] })}>
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        </div>
        {data.experiences.map((exp, i) => (
          <EntryCard
            key={i}
            title={exp.title || exp.company || `Experience ${i + 1}`}
            onRemove={() => patch({ experiences: data.experiences.filter((_, j) => j !== i) })}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input placeholder="Job title" value={exp.title} onChange={(e) => updateAt(data, patch, 'experiences', i, { title: e.target.value })} />
              <Input placeholder="Company" value={exp.company} onChange={(e) => updateAt(data, patch, 'experiences', i, { company: e.target.value })} />
              <Input placeholder="Start (e.g. Jan 2022)" value={exp.startDate} onChange={(e) => updateAt(data, patch, 'experiences', i, { startDate: e.target.value })} />
              <Input placeholder="End (or Present)" value={exp.endDate} onChange={(e) => updateAt(data, patch, 'experiences', i, { endDate: e.target.value })} />
              <Input placeholder="Location (optional)" value={exp.location} onChange={(e) => updateAt(data, patch, 'experiences', i, { location: e.target.value })} />
            </div>
            <Textarea
              placeholder="Responsibilities — one per line"
              rows={3}
              value={exp.description.join('\n')}
              onChange={(e) => updateAt(data, patch, 'experiences', i, { description: splitLines(e.target.value) })}
            />
            <Textarea
              placeholder="Key achievements / impact — one per line"
              rows={2}
              value={exp.achievements.join('\n')}
              onChange={(e) => updateAt(data, patch, 'experiences', i, { achievements: splitLines(e.target.value) })}
            />
          </EntryCard>
        ))}
      </div>

      {/* ── Education ─────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">Education</h4>
          <Button variant="outline" size="sm" onClick={() => patch({ education: [...data.education, { ...EMPTY_EDUCATION }] })}>
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        </div>
        {data.education.map((ed, i) => (
          <EntryCard
            key={i}
            title={ed.institution || `Education ${i + 1}`}
            onRemove={() => patch({ education: data.education.filter((_, j) => j !== i) })}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input placeholder="School / University" value={ed.institution} onChange={(e) => updateAt(data, patch, 'education', i, { institution: e.target.value })} />
              <Input placeholder="Degree" value={ed.degree} onChange={(e) => updateAt(data, patch, 'education', i, { degree: e.target.value })} />
              <Input placeholder="Field of study" value={ed.fieldOfStudy} onChange={(e) => updateAt(data, patch, 'education', i, { fieldOfStudy: e.target.value })} />
              <Input placeholder="CGPA / % (optional)" value={ed.grade} onChange={(e) => updateAt(data, patch, 'education', i, { grade: e.target.value })} />
              <Input placeholder="Start year" value={ed.startYear} onChange={(e) => updateAt(data, patch, 'education', i, { startYear: e.target.value })} />
              <Input placeholder="End year" value={ed.endYear} onChange={(e) => updateAt(data, patch, 'education', i, { endYear: e.target.value })} />
            </div>
          </EntryCard>
        ))}
      </div>

      {/* ── Skills ────────────────────────────────────────────────────── */}
      <div>
        <h4 className="font-semibold mb-2">Skills</h4>
        <SkillsInput skills={data.skills} onChange={(skills) => patch({ skills })} />
      </div>

      {/* ── Certifications ────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">Certifications</h4>
          <Button variant="outline" size="sm" onClick={() => patch({ certifications: [...data.certifications, { ...EMPTY_CERTIFICATION }] })}>
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        </div>
        {data.certifications.map((c, i) => (
          <EntryCard
            key={i}
            title={c.name || `Certification ${i + 1}`}
            onRemove={() => patch({ certifications: data.certifications.filter((_, j) => j !== i) })}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Input placeholder="Name" value={c.name} onChange={(e) => updateAt(data, patch, 'certifications', i, { name: e.target.value })} />
              <Input placeholder="Issuer" value={c.issuer} onChange={(e) => updateAt(data, patch, 'certifications', i, { issuer: e.target.value })} />
              <Input placeholder="Year" value={c.year} onChange={(e) => updateAt(data, patch, 'certifications', i, { year: e.target.value })} />
            </div>
          </EntryCard>
        ))}
      </div>

      {/* ── Achievements + links ──────────────────────────────────────── */}
      <div>
        <Label>Achievements / Awards — one per line</Label>
        <Textarea rows={3} value={data.achievements.join('\n')} onChange={(e) => patch({ achievements: splitLines(e.target.value) })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label>Portfolio / Website</Label>
          <Input value={data.portfolioUrl} onChange={(e) => patch({ portfolioUrl: e.target.value })} placeholder="https://" />
        </div>
        <div>
          <Label>LinkedIn</Label>
          <Input value={data.linkedinUrl} onChange={(e) => patch({ linkedinUrl: e.target.value })} placeholder="https://linkedin.com/in/…" />
        </div>
        <div>
          <Label>GitHub</Label>
          <Input value={data.githubUrl} onChange={(e) => patch({ githubUrl: e.target.value })} placeholder="https://github.com/…" />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</> : 'Save professional details'}
        </Button>
      </div>
    </div>
  );
}

// ── helpers ────────────────────────────────────────────────────────────────

function splitLines(v: string): string[] {
  return v.split('\n').map((s) => s.trim()).filter(Boolean);
}

/** Immutably patch one entry of an array field. */
function updateAt<K extends 'experiences' | 'education' | 'certifications'>(
  data: ProfessionalData,
  patch: (p: Partial<ProfessionalData>) => void,
  key: K,
  index: number,
  changes: Partial<ProfessionalData[K][number]>,
) {
  const next = (data[key] as ProfessionalData[K]).map((item, i) => (i === index ? { ...item, ...changes } : item));
  patch({ [key]: next } as unknown as Partial<ProfessionalData>);
}

/**
 * Merge AI output over what's on screen WITHOUT destroying manual edits:
 * scalars only fill blanks; lists are replaced only when currently empty.
 */
function mergeParsed(prev: ProfessionalData, parsed: ProfessionalData): ProfessionalData {
  const pick = (a: string, b: string) => (a && a.trim() ? a : b);
  return {
    currentRole: pick(prev.currentRole, parsed.currentRole),
    currentCompany: pick(prev.currentCompany, parsed.currentCompany),
    industry: pick(prev.industry, parsed.industry),
    yearsOfExperience: pick(prev.yearsOfExperience, parsed.yearsOfExperience),
    summary: pick(prev.summary, parsed.summary),
    experiences: prev.experiences.length ? prev.experiences : parsed.experiences,
    education: prev.education.length ? prev.education : parsed.education,
    skills: prev.skills.length ? prev.skills : parsed.skills,
    certifications: prev.certifications.length ? prev.certifications : parsed.certifications,
    achievements: prev.achievements.length ? prev.achievements : parsed.achievements,
    portfolioUrl: pick(prev.portfolioUrl, parsed.portfolioUrl),
    linkedinUrl: pick(prev.linkedinUrl, parsed.linkedinUrl),
    githubUrl: pick(prev.githubUrl, parsed.githubUrl),
  };
}
