import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, FileText, ExternalLink } from 'lucide-react';

interface ProfessionalDetailsDropdownProps {
  user: any;
}

export function ProfessionalDetailsDropdown({ user }: ProfessionalDetailsDropdownProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  // Check if user has any professional details
  const hasDetails = user.currentRole || user.professionalCompany || user.education || 
    user.skills || user.portfolio || user.certifications || user.achievements || 
    user.experience || user.industry;
  
  if (!hasDetails) return null;

  const skillsArray = user.skills 
    ? (Array.isArray(user.skills) ? user.skills : user.skills.split(',').map((s: string) => s.trim()).filter(Boolean))
    : [];
  const certsArray = user.certifications && Array.isArray(user.certifications) ? user.certifications : [];
  const achievementsArray = user.achievements ? user.achievements.split('\n').filter(Boolean) : [];

  const handleViewCertificate = (cert: {name: string, file: string}) => {
    if (cert.file) {
      // Open PDF in new tab
      const pdfWindow = window.open('');
      if (pdfWindow) {
        pdfWindow.document.write(
          `<iframe width='100%' height='100%' src='${cert.file}'></iframe>`
        );
      }
    }
  };

  return (
    <div className="mx-4 mb-4 border border-border rounded-xl overflow-hidden transition-all duration-300">
      {/* Header — always visible, clickable */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-4 py-3 flex items-center justify-between transition-colors hover:bg-muted/50"
        style={{ backgroundColor: isExpanded ? '#F8FBFE' : 'transparent' }}
      >
        <div className="flex items-center gap-2">
          <span className="text-base font-bold">Professional Details</span>
          {user.openToWork && (
            <span className="px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-[10px] font-semibold">
              Open to Work
            </span>
          )}
        </div>
        <ChevronDown
          className="w-5 h-5 text-muted-foreground transition-transform duration-300"
          style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>

      {/* Expandable content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3">
              {/* Current Role + Company */}
              {(user.currentRole || user.professionalCompany) && (
                <DetailRow
                  label="Current Position"
                  value={`${user.currentRole || ''}${user.currentRole && user.professionalCompany ? ' at ' : ''}${user.professionalCompany || ''}`}
                />
              )}

              {/* Industry */}
              {user.industry && (
                <DetailRow label="Industry" value={user.industry} />
              )}

              {/* Experience */}
              {user.experience && (
                <DetailRow label="Experience" value={user.experience} />
              )}

              {/* Education */}
              {user.education && (
                <DetailRow label="Education" value={user.education} />
              )}

              {/* Skills — as tags */}
              {skillsArray.length > 0 && (
                <div className="py-2 border-b border-border">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    Skills
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {skillsArray.map((skill: string) => (
                      <span
                        key={skill}
                        className="px-3 py-1 rounded-full bg-muted text-foreground text-sm font-medium"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Certifications with View PDF */}
              {certsArray.length > 0 && (
                <div className="py-2 border-b border-border">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    Certifications
                  </div>
                  <div className="space-y-2">
                    {certsArray.map((cert: {name: string, file: string}, i: number) => (
                      <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <FileText className="w-4 h-4 text-primary flex-shrink-0" />
                          <span className="text-sm text-foreground/90 truncate">{cert.name}</span>
                        </div>
                        {cert.file && (
                          <button
                            onClick={() => handleViewCertificate(cert)}
                            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10 rounded transition-colors"
                          >
                            <ExternalLink className="w-3 h-3" />
                            View
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Achievements */}
              {achievementsArray.length > 0 && (
                <div className="py-2 border-b border-border">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    Achievements
                  </div>
                  {achievementsArray.map((ach: string, i: number) => (
                    <div key={i} className="text-sm text-foreground/90 mb-1">
                      • {ach}
                    </div>
                  ))}
                </div>
              )}

              {/* Portfolio Link */}
              {user.portfolio && (
                <div className="py-2">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    Links
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={user.portfolio.startsWith('http') ? user.portfolio : `https://${user.portfolio}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-400 text-sm font-medium border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/30 transition-colors"
                    >
                      Portfolio
                    </a>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2 border-b border-border">
      <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
      <div className="text-sm text-foreground/90">{value}</div>
    </div>
  );
}
