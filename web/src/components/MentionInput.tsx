/**
 * MentionInput — Reusable @mention-aware textarea
 * - Detects when user types `@` followed by characters
 * - Shows an autocomplete dropdown of users/companies from lokips_all_users
 * - Selecting a suggestion inserts the @username into the text
 * - Displays @mentions as highlighted blue text (via overlay)
 * - Fully works in InlinePostCreator, PostCreationModal, MobileCreatePost
 */
import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  memo,
} from 'react';

// ─────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────
interface MentionUser {
  id: string;
  name: string;
  username: string;
  avatar?: string | null;
  isVerified?: boolean;
  accountType?: string; // 'company' | 'individual'
  isCompany?: boolean;
}

interface MentionInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  minHeight?: number;
  autoFocus?: boolean;
  onFocus?: () => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
}

// ─────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────

/** Load all users from localStorage (deduplicated) */
function loadAllUsers(): MentionUser[] {
  try {
    const raw: any[] = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const seen = new Set<string>();
    return raw.filter((u) => {
      if (!u.username || seen.has(u.username)) return false;
      seen.add(u.username);
      return true;
    });
  } catch {
    return [];
  }
}

/**
 * Given the current text and cursor position, figure out if cursor is
 * inside an @mention query. Returns { mentionStart, query } or null.
 */
function getMentionQuery(text: string, cursorPos: number): { mentionStart: number; query: string } | null {
  // Look backwards from cursor for '@'
  let i = cursorPos - 1;
  while (i >= 0) {
    const ch = text[i];
    // Stop on whitespace/newline — means we've gone past the word
    if (/[\s\n]/.test(ch)) return null;
    if (ch === '@') {
      const query = text.slice(i + 1, cursorPos);
      // Only trigger if query is reasonable length
      if (query.length <= 25) {
        return { mentionStart: i, query };
      }
      return null;
    }
    i--;
  }
  return null;
}

/**
 * Highlight @mentions in text by splitting into parts.
 * Returns an array of { text, isMention } objects.
 */
function parseMentions(text: string): Array<{ text: string; isMention: boolean }> {
  const parts: Array<{ text: string; isMention: boolean }> = [];
  const regex = /@(\w+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), isMention: false });
    }
    parts.push({ text: match[0], isMention: true });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), isMention: false });
  }
  return parts;
}

// ─────────────────────────────────────────────────────────────────
// Mention Dropdown
// ─────────────────────────────────────────────────────────────────
interface MentionDropdownProps {
  users: MentionUser[];
  onSelect: (user: MentionUser) => void;
  activeIndex: number;
}

const MentionDropdown = memo(({ users, onSelect, activeIndex }: MentionDropdownProps) => {
  if (users.length === 0) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        zIndex: 9999,
        background: '#FFFFFF',
        border: '1px solid #CFD9DE',
        borderRadius: 12,
        boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
        overflow: 'hidden',
        maxHeight: 280,
        overflowY: 'auto',
        marginTop: 4,
      }}
    >
      {users.map((user, idx) => (
        <button
          key={user.id}
          onMouseDown={(e) => {
            e.preventDefault(); // Prevent textarea blur
            onSelect(user);
          }}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: idx === activeIndex ? '#F0F8FF' : 'transparent',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'left',
            transition: 'background 0.1s',
            borderBottom: idx < users.length - 1 ? '1px solid #F7F9FA' : 'none',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = '#F0F8FF';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background =
              idx === activeIndex ? '#F0F8FF' : 'transparent';
          }}
        >
          {/* Avatar */}
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              background: '#1D9BF0',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              fontWeight: 700,
              flexShrink: 0,
              overflow: 'hidden',
            }}
          >
            {user.avatar ? (
              <img
                src={user.avatar}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              (user.name || '?')[0].toUpperCase()
            )}
          </div>

          {/* Name + handle */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                marginBottom: 1,
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#0F1419',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.name}
              </span>
              {user.isVerified && (
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                  <path
                    d="M9 12.5L11 14.5L15.5 10"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {(user.isCompany || user.accountType === 'company') && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: '#536471',
                    background: '#EFF3F4',
                    padding: '1px 5px',
                    borderRadius: 4,
                  }}
                >
                  Company
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 13,
                color: '#536471',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              @{user.username}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
});

MentionDropdown.displayName = 'MentionDropdown';

// ─────────────────────────────────────────────────────────────────
// Main MentionInput Component
// ─────────────────────────────────────────────────────────────────
export const MentionInput = memo(
  ({
    value,
    onChange,
    placeholder = "What's going on?",
    className = '',
    style = {},
    minHeight = 80,
    autoFocus = false,
    onFocus,
    textareaRef: externalRef,
  }: MentionInputProps) => {
    const internalRef = useRef<HTMLTextAreaElement>(null);
    const taRef = externalRef || internalRef;

    const [mentionQuery, setMentionQuery] = useState<string | null>(null);
    const [mentionStart, setMentionStart] = useState<number>(-1);
    const [suggestions, setSuggestions] = useState<MentionUser[]>([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const allUsersRef = useRef<MentionUser[]>([]);

    // Load users once on mount (cache in ref)
    useEffect(() => {
      allUsersRef.current = loadAllUsers();
    }, []);

    // Refresh user cache when a new user is added (e.g. signup)
    useEffect(() => {
      const refresh = () => {
        allUsersRef.current = loadAllUsers();
      };
      window.addEventListener('lokips-user-ready', refresh);
      return () => window.removeEventListener('lokips-user-ready', refresh);
    }, []);

    // Auto-resize textarea
    useEffect(() => {
      const ta = taRef.current;
      if (!ta) return;
      ta.style.height = 'auto';
      ta.style.height = Math.max(minHeight, ta.scrollHeight) + 'px';
    }, [value, minHeight]);

    const updateMentionState = useCallback(
      (text: string, cursorPos: number) => {
        const result = getMentionQuery(text, cursorPos);
        if (!result) {
          setMentionQuery(null);
          setSuggestions([]);
          setActiveIndex(0);
          return;
        }

        const { mentionStart: mStart, query } = result;
        setMentionStart(mStart);
        setMentionQuery(query);
        setActiveIndex(0);

        // Filter users
        const q = query.toLowerCase();
        const matched = allUsersRef.current
          .filter((u) => {
            const name = (u.name || '').toLowerCase();
            const uname = (u.username || '').toLowerCase();
            return name.includes(q) || uname.startsWith(q);
          })
          .slice(0, 6);
        setSuggestions(matched);
      },
      []
    );

    const handleChange = useCallback(
      (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newVal = e.target.value;
        onChange(newVal);
        const cursorPos = e.target.selectionStart ?? newVal.length;
        updateMentionState(newVal, cursorPos);
      },
      [onChange, updateMentionState]
    );

    const handleKeyUp = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        // Re-check on cursor movement (arrow keys)
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
          const ta = e.currentTarget;
          updateMentionState(ta.value, ta.selectionStart ?? 0);
        }
      },
      [updateMentionState]
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (suggestions.length === 0 || mentionQuery === null) return;

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex((i) => Math.max(i - 1, 0));
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          if (suggestions[activeIndex]) {
            e.preventDefault();
            selectUser(suggestions[activeIndex]);
          }
        } else if (e.key === 'Escape') {
          setMentionQuery(null);
          setSuggestions([]);
        }
      },
      [suggestions, mentionQuery, activeIndex]
    );

    const selectUser = useCallback(
      (user: MentionUser) => {
        if (mentionStart < 0) return;
        // Replace the @query with @username + space
        const before = value.slice(0, mentionStart);
        const after = value.slice(taRef.current?.selectionStart ?? value.length);
        const inserted = `@${user.username} `;
        const newValue = before + inserted + after;
        onChange(newValue);

        // Clear mention state
        setMentionQuery(null);
        setSuggestions([]);
        setActiveIndex(0);

        // Restore focus + move cursor to after the inserted mention
        requestAnimationFrame(() => {
          const ta = taRef.current;
          if (!ta) return;
          ta.focus();
          const newCursor = mentionStart + inserted.length;
          ta.setSelectionRange(newCursor, newCursor);
        });
      },
      [value, mentionStart, onChange]
    );

    const handleBlur = useCallback(() => {
      // Delay to allow onMouseDown on dropdown button to fire first
      setTimeout(() => {
        setMentionQuery(null);
        setSuggestions([]);
      }, 150);
    }, []);

    const showDropdown = mentionQuery !== null && suggestions.length > 0;

    return (
      <div style={{ position: 'relative', width: '100%' }}>
        <textarea
          ref={taRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onFocus={onFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className={className}
          style={{
            width: '100%',
            minHeight,
            resize: 'none',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontSize: 16,
            lineHeight: 1.6,
            color: 'inherit',
            fontFamily: 'inherit',
            padding: 0,
            overflow: 'hidden',
            ...style,
          }}
          spellCheck
        />

        {showDropdown && (
          <MentionDropdown
            users={suggestions}
            onSelect={selectUser}
            activeIndex={activeIndex}
          />
        )}
      </div>
    );
  }
);

MentionInput.displayName = 'MentionInput';

// ─────────────────────────────────────────────────────────────────
// renderPostText — inline code + mentions + hashtags renderer
// Used in Cards.tsx, PostDetailModal.tsx etc.
// ─────────────────────────────────────────────────────────────────
export function renderMentionsInText(
  text: string,
  onMentionClick?: (username: string) => void
): React.ReactNode[] {
  if (!text) return [];

  // Split by @mention, #hashtag, and `code`
  const regex = /(`[^`]+`|@\w+|#\w+)/g;
  const parts = text.split(regex);

  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const code = part.slice(1, -1);
      return (
        <code
          key={i}
          style={{
            padding: '1px 6px',
            borderRadius: 4,
            background: '#EFF3F4',
            color: '#E01E5A',
            fontSize: '0.9em',
            fontFamily: "'Fira Code', Consolas, monospace",
            fontWeight: 500,
          }}
        >
          {code}
        </code>
      );
    }
    if (part.startsWith('@') && part.length > 1) {
      const username = part.slice(1);
      return (
        <span
          key={i}
          onClick={(e) => {
            e.stopPropagation();
            if (onMentionClick) onMentionClick(username);
          }}
          style={{
            color: '#1D9BF0',
            cursor: onMentionClick ? 'pointer' : 'default',
            fontWeight: 500,
          }}
        >
          {part}
        </span>
      );
    }
    if (part.startsWith('#') && part.length > 1) {
      return (
        <span
          key={i}
          style={{ color: '#1D9BF0', cursor: 'pointer', fontWeight: 500 }}
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}
