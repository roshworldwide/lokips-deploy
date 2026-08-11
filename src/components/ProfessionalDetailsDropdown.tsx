import React from 'react';
import { ExternalLink } from 'lucide-react';
import { CORPORATE_VIEW_BASE } from '@/lib/corporateView';

interface ProfessionalDetailsDropdownProps {
  user: any;
}

/**
 * Profile entry point for a user's professional information.
 *
 * This used to expand an inline dropdown showing a handful of fields.
 * Professional data now lives in a structured document (multiple experiences,
 * education, skills, certifications…) rendered by **Corporate View**, so the
 * profile links out to that page instead of duplicating a thin summary here.
 */
export function ProfessionalDetailsDropdown({ user }: ProfessionalDetailsDropdownProps) {
  if (!user?.username) return null;

  const href = `${CORPORATE_VIEW_BASE}/${encodeURIComponent(user.username)}`;

  return (
    <div className="mx-4 mb-4 border border-border rounded-xl overflow-hidden">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full px-4 py-3 flex items-center justify-between transition-colors hover:bg-muted/50"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold">Professional Details</span>
          {user.openToWork && (
            <span className="px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-[10px] font-semibold">
              Open to Work
            </span>
          )}
          {user.isHiring && (
            <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-[10px] font-semibold">
              Hiring
            </span>
          )}
        </div>
        <span className="flex items-center gap-1 text-sm text-primary flex-shrink-0">
          Corporate View
          <ExternalLink className="w-4 h-4" />
        </span>
      </a>
    </div>
  );
}
