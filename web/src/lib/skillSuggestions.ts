/**
 * Autocomplete vocabulary for the Professional Details skills field.
 *
 * Deliberately a static list: it keeps the input instant and offline-safe, and
 * the field still accepts any free-text skill the user types, so nothing is
 * blocked by an omission here.
 */
export const SKILL_SUGGESTIONS: string[] = [
  // Languages
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Swift', 'Go', 'Rust', 'C', 'C++', 'C#', 'Ruby', 'PHP',
  'Scala', 'R', 'MATLAB', 'Dart', 'Objective-C', 'Perl', 'Elixir', 'Haskell', 'SQL', 'Bash', 'PowerShell',
  // Web / frontend
  'React', 'Next.js', 'Vue.js', 'Nuxt', 'Angular', 'Svelte', 'HTML', 'CSS', 'Sass', 'Tailwind CSS', 'Bootstrap',
  'Redux', 'React Native', 'Flutter', 'jQuery', 'Webpack', 'Vite', 'Three.js', 'WebGL', 'Accessibility (a11y)',
  // Backend / infra
  'Node.js', 'Express', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Laravel', 'Rails', '.NET',
  'GraphQL', 'REST APIs', 'gRPC', 'Microservices', 'Kafka', 'RabbitMQ', 'Redis', 'Elasticsearch',
  'PostgreSQL', 'MySQL', 'MongoDB', 'SQLite', 'DynamoDB', 'Firebase', 'Supabase', 'Prisma',
  'AWS', 'Google Cloud', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'Ansible', 'Jenkins', 'GitHub Actions',
  'CI/CD', 'Linux', 'Nginx', 'Serverless', 'System Design', 'Microsoft Excel',
  // Data / AI
  'Machine Learning', 'Deep Learning', 'Data Analysis', 'Data Science', 'Data Engineering', 'Pandas', 'NumPy',
  'TensorFlow', 'PyTorch', 'scikit-learn', 'Computer Vision', 'NLP', 'LLMs', 'Prompt Engineering', 'MLOps',
  'Power BI', 'Tableau', 'Looker', 'dbt', 'Apache Spark', 'Airflow', 'Statistics', 'A/B Testing',
  // Design
  'UI Design', 'UX Design', 'Figma', 'Adobe XD', 'Photoshop', 'Illustrator', 'After Effects', 'Premiere Pro',
  'Blender', 'Motion Graphics', 'Design Systems', 'Prototyping', 'Wireframing', 'User Research', 'Branding',
  'Graphic Design', 'Typography', 'Video Editing', '3D Modeling',
  // Product / business
  'Product Management', 'Project Management', 'Agile', 'Scrum', 'Kanban', 'Jira', 'Roadmapping',
  'Stakeholder Management', 'Business Analysis', 'Market Research', 'Go-to-Market Strategy', 'OKRs',
  'Financial Modeling', 'Accounting', 'Budgeting', 'Fundraising', 'Investment Analysis', 'Valuation',
  // Marketing / content
  'Digital Marketing', 'SEO', 'SEM', 'Content Marketing', 'Copywriting', 'Social Media Marketing',
  'Email Marketing', 'Google Analytics', 'Performance Marketing', 'Brand Strategy', 'Public Relations',
  'Technical Writing', 'Community Management',
  // Other professional
  'Leadership', 'Team Management', 'Mentoring', 'Communication', 'Public Speaking', 'Negotiation',
  'Customer Success', 'Sales', 'Recruiting', 'Operations', 'Supply Chain', 'Quality Assurance',
  'Test Automation', 'Selenium', 'Cypress', 'Jest', 'Cybersecurity', 'Penetration Testing',
  'Network Security', 'Blockchain', 'Solidity', 'Smart Contracts', 'Game Development', 'Unity', 'Unreal Engine',
];
