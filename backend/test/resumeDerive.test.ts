import { describe, expect, it } from 'vitest';
import { derive, EMPTY_PROFESSIONAL, yearsOfExperience, type WorkExperience } from '../src/lib/resumeParse.js';

const exp = (o: Partial<WorkExperience>): WorkExperience => ({
  company: '', title: '', employmentType: '', startDate: '', endDate: '', current: false,
  location: '', description: [], achievements: [], technologies: [], ...o,
});
const NOW = new Date('2026-09-19T00:00:00Z');

describe('resume derivations', () => {
  it('counts overlapping roles once and reads printed date shapes', () => {
    const years = yearsOfExperience(
      [
        exp({ startDate: 'Jan 2018', endDate: 'Dec 2020' }),
        exp({ startDate: '06/2019', endDate: 'Dec 2021' }),
        exp({ startDate: 'March 2024', endDate: 'Present', current: true }),
      ],
      NOW,
    );
    expect(years).toBe('6'); // Jan 2018-Dec 2021 (4y) + Mar 2024-Sep 2026 (2.5y) ≈ 6
  });

  it('is empty when no dates are usable', () => {
    expect(yearsOfExperience([exp({ startDate: 'summer', endDate: '' })], NOW)).toBe('');
  });

  it('derives current role, merged skills and default levels without the model', () => {
    const d = derive(
      {
        ...EMPTY_PROFESSIONAL,
        skills: ['Python', 'React'],
        skillLevels: [{ skill: 'python', proficiency: 'Expert' }],
        experiences: [exp({ title: 'Engineer', company: 'Acme', current: true, technologies: ['react', 'Postgres'] })],
      },
      NOW,
    );
    expect(d.currentRole).toBe('Engineer');
    expect(d.currentCompany).toBe('Acme');
    expect(d.skills).toEqual(['Python', 'React', 'Postgres']);
    expect(d.skillLevels).toEqual([
      { skill: 'Python', proficiency: 'Expert' },
      { skill: 'React', proficiency: 'Intermediate' },
      { skill: 'Postgres', proficiency: 'Intermediate' },
    ]);
  });
});
