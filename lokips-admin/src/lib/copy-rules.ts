import type { NotificationRules } from "@/api/types";

const EMOJI = /\p{Extended_Pictographic}/u;

export interface FieldIssue {
  field: "title" | "body";
  message: string;
}

/**
 * The server runs the same checks (see Lokips_Admin_Implementation.md, section 7.2).
 * `variables` lists the {names} this message may use; campaigns and automations allow none.
 */
export function checkCopy(
  title: string,
  body: string,
  rules: NotificationRules,
  variables: string[] = [],
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  scan("title", title, rules.titleMax, rules, variables, issues);
  scan("body", body, rules.bodyMax, rules, variables, issues);
  return issues;
}

/** True when `phrase` appears in `text` as whole words, ignoring case. "free money" matches; "na" doesn't match "name". */
export function containsPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  if (!escaped) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

export function fillTemplate(text: string, sampleValues: Record<string, string>): string {
  return text.replace(/\{([a-z0-9_]+)\}/gi, (token, name: string) => sampleValues[name] ?? token);
}

function scan(
  field: "title" | "body",
  text: string,
  max: number,
  rules: NotificationRules,
  variables: string[],
  issues: FieldIssue[],
) {
  if (text.length > max) {
    issues.push({ field, message: `Keep this to ${max} characters.` });
  }
  if (rules.noExclamation && text.includes("!")) {
    issues.push({ field, message: "Remove the exclamation mark." });
  }
  if (rules.noEmoji && EMOJI.test(text)) {
    issues.push({ field, message: "Remove emoji." });
  }
  for (const word of rules.bannedWords) {
    if (word && containsPhrase(text, word)) {
      issues.push({ field, message: `Remove the banned phrase "${word}".` });
    }
  }
  const unknown = [...text.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]).filter((name) => !variables.includes(name));
  if (unknown.length) {
    issues.push({
      field,
      message: variables.length
        ? `Use only these variables: ${variables.map((name) => `{${name}}`).join(", ")}.`
        : "Remove {" + unknown[0] + "}. This message can't use variables.",
    });
  }
}
