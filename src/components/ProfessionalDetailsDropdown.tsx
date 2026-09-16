import React from 'react';
import { ExternalLink } from 'lucide-react';
import { CORPORATE_VIEW_BASE } from '@/lib/corporateView';

interface ProfessionalDetailsDropdownProps {
  user: any;
}

/**
 * The one Corporate View control a Lokips profile may show — and only once the
 * user has PUBLISHED one (Bapu, 12 Sep 2026).
 *
 * Until then the profile is 100% social: no tag, no chip, no button, and no
 * "Create Corporate View" upsell — least of all on someone else's profile.
 * `cvPublished` comes from the API and means "has professional content AND
 * explicitly turned it on"; a draft in Edit Profile is not a publication, so
 * never infer this from a saved role or a few skills.
 *
 * Nothing else lives on this control — no follower count, no Open to Work /
 * Hiring pills. Hire status belongs to Corporate View, not to Lokips social.
 */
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
