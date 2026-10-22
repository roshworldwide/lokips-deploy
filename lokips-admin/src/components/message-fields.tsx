import { useRef, useState } from "react";
import type { NotificationRules } from "@/api/types";
import { inputClass } from "@/components/kit";
import { LokipsMark } from "@/components/lokips-mark";
import { checkCopy, fillTemplate, type FieldIssue } from "@/lib/copy-rules";

export function MessageFields({
  title,
  body,
  rules,
  variables,
  sampleValues,
  onTitle,
  onBody,
}: {
  title: string;
  body: string;
  rules: NotificationRules;
  variables: string[];
  sampleValues: Record<string, string>;
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [target, setTarget] = useState<"title" | "body">("body");
  const issues = checkCopy(title, body, rules, variables);
  return (
    <div className="grid gap-4">
      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="msg-title">
          Title
        </label>
        <input
          id="msg-title"
          ref={titleRef}
          className={inputClass}
          value={title}
          maxLength={rules.titleMax + 20}
          onFocus={() => setTarget("title")}
          onChange={(event) => onTitle(event.target.value)}
        />
        <Counter value={title.length} max={rules.titleMax} />
        <Issues items={issues.filter((issue) => issue.field === "title")} />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="msg-body">
          Body
        </label>
        <textarea
          id="msg-body"
          ref={bodyRef}
          className={`${inputClass} min-h-24 py-3`}
          value={body}
          onFocus={() => setTarget("body")}
          onChange={(event) => onBody(event.target.value)}
        />
        <Counter value={body.length} max={rules.bodyMax} />
        <Issues items={issues.filter((issue) => issue.field === "body")} />
      </div>
      {variables.length ? (
        <div>
          <div className="mb-2 text-sm font-medium">Variables</div>
          <div className="flex flex-wrap gap-2">
            {variables.map((name) => (
              <button
                key={name}
                type="button"
                className="min-h-11 rounded-full border border-line bg-primary-soft px-3 text-sm text-primary"
                onClick={() => insert(name)}
              >
                {`{${name}}`}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <PhonePreview platform="iOS" title={fillTemplate(title, sampleValues)} body={fillTemplate(body, sampleValues)} />
        <PhonePreview platform="Android" title={fillTemplate(title, sampleValues)} body={fillTemplate(body, sampleValues)} />
      </div>
    </div>
  );

  function insert(name: string) {
    const token = `{${name}}`;
    if (target === "title" && titleRef.current) {
      onTitle(splice(titleRef.current, title, token));
      return;
    }
    if (bodyRef.current) onBody(splice(bodyRef.current, body, token));
  }
}

export function useCopyOk(
  title: string,
  body: string,
  rules: NotificationRules | undefined,
  variables: string[] = [],
): boolean {
  if (!rules) return false;
  if (!title.trim() || !body.trim()) return false;
  return checkCopy(title, body, rules, variables).length === 0;
}

function splice(el: HTMLInputElement | HTMLTextAreaElement, value: string, token: string): string {
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? start;
  const next = value.slice(0, start) + token + value.slice(end);
  const cursor = start + token.length;
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(cursor, cursor);
  });
  return next;
}

function Counter({ value, max }: { value: number; max: number }) {
  return (
    <div className={`num mt-1 text-xs ${value > max ? "text-down" : "text-muted"}`}>
      {value} / {max}
    </div>
  );
}

function Issues({ items }: { items: FieldIssue[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-1 grid gap-1">
      {items.map((issue) => (
        <li key={issue.message} className="text-xs text-down">
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

function PhonePreview({ platform, title, body }: { platform: "iOS" | "Android"; title: string; body: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg p-3">
      <div className="mb-2 text-xs font-medium text-muted">{platform}</div>
      <div className={`bg-card p-3 ${platform === "iOS" ? "rounded-2xl" : "rounded-lg"}`}>
        <div className="flex items-center gap-2">
          <LokipsMark className="size-8 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold tracking-wide text-muted">LOKIPS</div>
            <div className="truncate text-sm font-semibold">{title || "Title"}</div>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted">{body || "Body"}</p>
      </div>
    </div>
  );
}
