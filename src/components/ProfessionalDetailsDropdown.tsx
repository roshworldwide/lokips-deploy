import React from 'react';
import { ExternalLink } from 'lucide-react';
import { CORPORATE_VIEW_BASE } from '@/lib/corporateView';

interface ProfessionalDetailsDropdownProps {
  user: any;
}

export function ProfessionalDetailsDropdown({ user }: ProfessionalDetailsDropdownProps) {
  if (!user?.username || !user?.cvPublished) return null;

  const href = `${CORPORATE_VIEW_BASE}/${encodeURIComponent(user.username)}`;

  return (
    <div className="mx-4 mb-4 border border-border rounded-xl overflow-hidden">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full px-4 py-3 flex items-center justify-between transition-colors hover:bg-muted/50"
      >
        <span className="text-base font-bold min-w-0">Corporate View</span>
        <ExternalLink className="w-4 h-4 text-primary flex-shrink-0" />
      </a>
    </div>
  );
}
