import React, { useState, useRef, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';

// ─── Types ───────────────────────────────────────────────────────────────────
export interface CodeSnippetData {
  id: string;
  code: string;
  language: string;
  fileName: string | null;
  lineCount: number;
}

// ─── Language list ────────────────────────────────────────────────────────────
export const SNIPPET_LANGUAGES = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C#', 'C',
  'Go', 'Rust', 'Swift', 'Kotlin', 'Ruby', 'PHP', 'HTML', 'CSS',
  'SQL', 'Shell', 'Dart', 'R', 'Scala', 'Perl',
  'React (JSX)', 'Vue', 'Angular',
  'JSON', 'YAML', 'XML', 'Markdown',
  'Docker', 'Terraform', 'GraphQL',
  'Other',
];

// ─── Syntax highlighter (simple, no external deps) ───────────────────────────
function highlightLine(line: string, language: string): string {
  const lang = language.toLowerCase();

  // Escape HTML first
  let html = line
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Comments (green) — must come first
  html = html.replace(/(\/\/[^\n]*$|#[^\n]*$)/gm, '<span style="color:#6A9955">$1</span>');

  // Strings (orange/brown)
  html = html.replace(/(["'`])((?:[^\\]|\\.)*?)\1/g, '<span style="color:#CE9178">$1$2$1</span>');

  // Numbers
  html = html.replace(/\b(\d+\.?\d*)\b/g, '<span style="color:#B5CEA8">$1</span>');

  // Keywords by language
  const kw = '<span style="color:#569CD6">$1</span>';
  if (['javascript', 'typescript', 'react (jsx)', 'vue', 'angular'].includes(lang)) {
    html = html.replace(/\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|new|this|import|export|from|default|async|await|try|catch|throw|typeof|instanceof|in|of|true|false|null|undefined|void|delete|yield|static|extends|super|constructor|get|set)\b/g, kw);
  } else if (['python', 'r'].includes(lang)) {
    html = html.replace(/\b(def|class|return|if|elif|else|for|while|import|from|as|try|except|finally|raise|with|lambda|yield|pass|break|continue|and|or|not|in|is|True|False|None|self|print)\b/g, kw);
  } else if (['java', 'c#', 'kotlin', 'scala'].includes(lang)) {
    html = html.replace(/\b(public|private|protected|static|final|class|interface|extends|implements|return|if|else|for|while|switch|case|break|new|this|super|void|int|String|boolean|double|float|long|import|package|try|catch|throw|throws)\b/g, kw);
  } else if (['c', 'c++', 'rust'].includes(lang)) {
    html = html.replace(/\b(int|char|float|double|void|return|if|else|for|while|switch|case|break|struct|enum|typedef|include|define|const|static|extern|unsigned|signed|long|short|fn|let|mut|pub|use|impl|trait|match|loop)\b/g, kw);
  } else if (['html', 'xml'].includes(lang)) {
    html = html.replace(/(&lt;\/?)([\w-]+)/g, '$1<span style="color:#569CD6">$2</span>');
    html = html.replace(/([\w-]+)(=)/g, '<span style="color:#9CDCFE">$1</span>$2');
  } else if (lang === 'css') {
    html = html.replace(/([\w-]+)\s*:/g, '<span style="color:#9CDCFE">$1</span>:');
  } else if (lang === 'sql') {
    html = html.replace(/\b(SELECT|FROM|WHERE|INSERT|INTO|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|DROP|JOIN|LEFT|RIGHT|INNER|OUTER|ON|AND|OR|NOT|IN|NULL|IS|AS|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|UNION|VALUES|INDEX|PRIMARY|KEY|FOREIGN|REFERENCES|CONSTRAINT)\b/gi, '<span style="color:#569CD6">$1</span>');
  } else if (['shell', 'docker'].includes(lang)) {
    html = html.replace(/\b(echo|cd|ls|mkdir|rm|cp|mv|cat|grep|sed|awk|chmod|chown|sudo|apt|npm|pip|git|docker|FROM|RUN|CMD|COPY|WORKDIR|EXPOSE|ENV|ARG|ENTRYPOINT)\b/g, kw);
  } else if (lang === 'go') {
    html = html.replace(/\b(func|return|if|else|for|range|switch|case|break|var|const|type|struct|interface|map|package|import|go|defer|chan|select|make|new|nil|true|false)\b/g, kw);
  } else if (lang === 'swift') {
    html = html.replace(/\b(func|return|if|else|for|while|switch|case|break|var|let|class|struct|enum|protocol|import|guard|self|super|init|nil|true|false|override|static|private|public|internal)\b/g, kw);
  }

  // Function calls (yellow)
  html = html.replace(/\b([a-zA-Z_]\w*)\s*\(/g, '<span style="color:#DCDCAA">$1</span>(');

  return html;
}

// ─── CodeSnippetBlock ─────────────────────────────────────────────────────────
export const CodeSnippetBlock = memo(function CodeSnippetBlock({ snippet }: { snippet: CodeSnippetData }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const lines = snippet.code.split('\n');
  const isLong = lines.length > 10;
  const displayLines = isLong && !expanded ? lines.slice(0, 10) : lines;

  const copyCode = useCallback(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(snippet.code).catch(() => fallbackCopy(snippet.code));
    } else {
      fallbackCopy(snippet.code);
    }
  }, [snippet.code]);

  return (
    <div
      style={{ borderRadius: 12, overflow: 'hidden', marginTop: 10, border: '1px solid #2D2D2D' }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header bar */}
      <div style={{ padding: '6px 12px', background: '#2D2D2D', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#FF5F56' }} />
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#FFBD2E' }} />
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#27C93F' }} />
          </div>
          <span style={{ fontSize: 11, color: '#9CA3AF', fontFamily: 'monospace' }}>
            {snippet.fileName || snippet.language.toLowerCase()}
          </span>
          <span style={{ padding: '1px 6px', borderRadius: 4, background: '#3D3D3D', fontSize: 10, color: '#9CA3AF' }}>
            {snippet.language}
          </span>
        </div>
        <button
          onClick={copyCode}
          style={{
            padding: '3px 10px', borderRadius: 6, border: 'none', fontSize: 11,
            background: copied ? '#2E7D32' : '#3D3D3D',
            color: copied ? '#FFFFFF' : '#9CA3AF',
            cursor: 'pointer', fontWeight: 600, transition: 'all 0.2s',
            display: 'flex', alignItems: 'center', gap: 4,
          }}
        >
          {copied ? '✓ Copied' : '📋 Copy'}
        </button>
      </div>

      {/* Code body with line numbers */}
      <div style={{ background: '#1E1E1E', padding: '10px 0', overflowX: 'auto', position: 'relative' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <tbody>
            {displayLines.map((line, i) => (
              <tr key={i}>
                <td style={{
                  padding: '0 12px 0 14px', textAlign: 'right', verticalAlign: 'top',
                  fontSize: 12, color: '#4B5563', fontFamily: 'monospace',
                  userSelect: 'none', width: 1, whiteSpace: 'nowrap',
                  borderRight: '1px solid #2D2D2D',
                }}>{i + 1}</td>
                <td style={{ padding: '0 14px 0 12px', verticalAlign: 'top' }}>
                  <pre
                    style={{
                      margin: 0, fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre',
                      fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
                      color: '#D4D4D4',
                    }}
                    dangerouslySetInnerHTML={{ __html: highlightLine(line, snippet.language) || '&nbsp;' }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {isLong && !expanded && (
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: 40,
            background: 'linear-gradient(transparent, #1E1E1E)',
            pointerEvents: 'none',
          }} />
        )}
      </div>

      {isLong && (
        <button
          onClick={() => setExpanded(!expanded)}
          style={{
            width: '100%', padding: '8px 0', background: '#252525', border: 'none',
            color: '#1D9BF0', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            borderTop: '1px solid #2D2D2D',
          }}
        >
          {expanded ? 'Show less ▲' : `Show all ${lines.length} lines ▼`}
        </button>
      )}
    </div>
  );
});

// ─── Fallback clipboard copy ──────────────────────────────────────────────────
function fallbackCopy(text: string) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

// ─── CodeEditorModal — PORTALLED to document.body for full isolation ──────────
// Uses UNCONTROLLED textarea (ref) to avoid re-rendering the parent on every keystroke
interface CodeEditorModalProps {
  onSubmit: (snippet: CodeSnippetData) => void;
  onClose: () => void;
}

export const CodeEditorModal = memo(function CodeEditorModal({ onSubmit, onClose }: CodeEditorModalProps) {
  // language and fileName are lightweight string state — fine to keep controlled
  const [language, setLanguage] = useState('JavaScript');
  const [fileName, setFileName] = useState('');
  // lineInfo is only updated on blur or submit — not on every keystroke
  const [lineInfo, setLineInfo] = useState({ lines: 1, chars: 0 });

  // UNCONTROLLED textarea — no re-render on keystroke, instant response
  const codeRef = useRef<HTMLTextAreaElement>(null);

  const updateLineInfo = useCallback(() => {
    const val = codeRef.current?.value || '';
    setLineInfo({ lines: val.split('\n').length, chars: val.length });
  }, []);

  const handleSubmit = useCallback(() => {
    const code = codeRef.current?.value || '';
    if (!code.trim()) return;
    onSubmit({
      id: 'code-' + Date.now(),
      code,
      language,
      fileName: fileName.trim() || null,
      lineCount: code.split('\n').length,
    });
  }, [onSubmit, language, fileName]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const val = el.value;
      el.value = val.substring(0, start) + '  ' + val.substring(end);
      el.selectionStart = el.selectionEnd = start + 2;
      updateLineInfo();
    }
  }, [updateLineInfo]);

  // Stop backdrop click from leaking into composer beneath
  const stopProp = useCallback((e: React.MouseEvent) => e.stopPropagation(), []);

  const modal = (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 99999, padding: 16,
      }}
      onClick={onClose}
      onMouseDown={stopProp}
    >
      <div
        style={{
          background: '#FFFFFF', borderRadius: 16, width: '100%', maxWidth: 520,
          maxHeight: '90vh', overflow: 'auto',
        }}
        onClick={stopProp}
        onMouseDown={stopProp}
      >
        {/* Header */}
        <div style={{
          padding: '14px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 2,
        }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0F1419' }}>Add Code Snippet</h3>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471', lineHeight: 1 }}
          >✕</button>
        </div>

        <div style={{ padding: 20 }}>
          {/* Language */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14, background: '#FFFFFF',
                outline: 'none', cursor: 'pointer', color: '#0F1419',
              }}
            >
              {SNIPPET_LANGUAGES.map(lang => <option key={lang} value={lang}>{lang}</option>)}
            </select>
          </div>

          {/* File name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              File name <span style={{ fontWeight: 400, color: '#536471' }}>(optional)</span>
            </label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g. app.js, utils.py, index.html"
              style={{
                width: '100%', padding: '10px 14px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14, outline: 'none',
                fontFamily: 'monospace', boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Code textarea — UNCONTROLLED for zero-lag typing */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Code</label>
            <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #2D2D2D' }}>
              {/* Traffic-light header */}
              <div style={{ padding: '8px 14px', background: '#2D2D2D', display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#FF5F56' }} />
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#FFBD2E' }} />
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#27C93F' }} />
                </div>
                <span style={{ fontSize: 11, color: '#6B7280', marginLeft: 8 }}>
                  {fileName || language.toLowerCase()}
                </span>
              </div>
              {/* Uncontrolled textarea — ref only, no value prop, no onChange re-render */}
              <textarea
                ref={codeRef}
                defaultValue=""
                placeholder="Paste or type your code here..."
                spellCheck={false}
                autoFocus
                onInput={updateLineInfo}
                onKeyDown={handleKeyDown}
                style={{
                  width: '100%', minHeight: 220, maxHeight: 420, padding: '14px 16px',
                  background: '#1E1E1E', color: '#D4D4D4', border: 'none', outline: 'none',
                  fontSize: 13, lineHeight: 1.6, resize: 'vertical',
                  fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
                  tabSize: 2, boxSizing: 'border-box', display: 'block',
                }}
              />
            </div>
            <p style={{ fontSize: 12, color: '#536471', marginTop: 4 }}>
              {lineInfo.lines} line{lineInfo.lines !== 1 ? 's' : ''}
              {lineInfo.chars > 0 ? ` · ${lineInfo.chars} characters` : ''}
            </p>
          </div>

          {/* Submit */}
          <button
            onClick={handleSubmit}
            style={{
              width: '100%', padding: 14, borderRadius: 9999, fontSize: 15, fontWeight: 700,
              background: '#1D9BF0', color: '#FFFFFF', border: 'none', cursor: 'pointer',
            }}
          >
            Add to Post
          </button>
        </div>
      </div>
    </div>
  );

  // Portal to document.body — completely outside the composer, zero parent re-renders
  return createPortal(modal, document.body);
});

// ─── Mini snippet preview (used in composer) ─────────────────────────────────
export const CodeSnippetPreview = memo(function CodeSnippetPreview({
  snippet,
  onRemove,
}: {
  snippet: CodeSnippetData;
  onRemove: () => void;
}) {
  return (
    <div style={{
      position: 'relative', marginBottom: 8, borderRadius: 12,
      overflow: 'hidden', border: '1px solid #2D2D2D',
    }}>
      <div style={{
        padding: '8px 12px', background: '#1E1E1E',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: '#9CA3AF', fontFamily: 'monospace' }}>&lt;/&gt;</span>
          <span style={{ fontSize: 12, color: '#E5E7EB' }}>{snippet.language}</span>
          {snippet.fileName && <span style={{ fontSize: 11, color: '#6B7280' }}>— {snippet.fileName}</span>}
        </div>
        <button
          onClick={onRemove}
          style={{ background: 'none', border: 'none', color: '#EF4444', fontSize: 16, cursor: 'pointer', padding: 2 }}
        >
          ✕
        </button>
      </div>
      <div style={{ padding: '8px 12px', background: '#1E1E1E', maxHeight: 60, overflow: 'hidden' }}>
        <pre style={{
          margin: 0, fontSize: 11, color: '#D4D4D4',
          fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
          whiteSpace: 'pre-wrap',
        }}>
          {snippet.code.substring(0, 150)}{snippet.code.length > 150 ? '...' : ''}
        </pre>
      </div>
    </div>
  );
});
