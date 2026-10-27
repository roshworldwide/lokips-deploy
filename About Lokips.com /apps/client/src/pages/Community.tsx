import LegalDoc from "@/components/LegalDoc";
import { ROUTES, SITE } from "@/lib/site";
export default function Community() {
  return <LegalDoc eyebrow="Community Guidelines" title="The rules that keep Lokips honest, helpful & safe." effective={SITE.effectiveDate} intro="Lokips is built for the tech and startup ecosystem — developers, founders, students, and builders. These guidelines ensure Lokips remains a respectful and productive place for everyone." currentPath={ROUTES.community} sections={[{
    id: "respectful",
    title: "Be Respectful",
    body: <>
              <p>
                Treat every member of the community with respect. Disagreements are
                natural in professional discourse, but personal attacks, name-calling,
                bullying, and harassment are never acceptable.
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Critique ideas, not people</li>
                <li>
                  Avoid derogatory language based on race, gender, religion,
                  nationality, sexual orientation, disability, or any other
                  characteristic
                </li>
                <li>Respect differing opinions, experience levels, and backgrounds</li>
                <li>Do not engage in doxxing or sharing personal information without consent</li>
              </ul>
            </>
  }, {
    id: "authentic-content",
    title: "Post Authentic Content",
    body: <>
              <p>
                Lokips values authenticity. All content you post should be genuine
                and truthful.
              </p>
              <p>
                <strong>Do:</strong> Share your real work, genuine opinions,
                original code, and authentic experiences.
              </p>
              <p>
                <strong>Don't:</strong> Post misleading information, fake
                achievements, plagiarized content, or artificially generated
                engagement. Do not use bots or automated tools to create posts,
                likes, or followers.
              </p>
              <p>
                Projects published on Web Network must be your own work or work you
                have explicit permission to distribute. Copying other users'
                projects is prohibited and will be detected by our file fingerprint
                system.
              </p>
            </>
  }, {
    id: "no-spam",
    title: "No Spam or Self-Promotion Abuse",
    body: <>
              <p>Sharing your work is encouraged. Spamming is not.</p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Do not post the same content repeatedly across multiple sections</li>
                <li>Do not send unsolicited promotional messages via DM</li>
                <li>Do not create posts solely to drive traffic to external sites without adding value</li>
                <li>Do not manipulate hashtags or trending topics by posting repetitive or meaningless content</li>
              </ul>
              <p>
                Legitimate promotion of your projects, tools, services, and job
                listings through proper channels (Ads Office, posts, Web Network)
                is always welcome.
              </p>
            </>
  }, {
    id: "ip",
    title: "Protect Intellectual Property",
    body: <>
              <p>Respect the intellectual property of others.</p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Do not upload code, designs, or content that belongs to others without permission</li>
                <li>Do not download and republish projects from Web Network as your own</li>
                <li>Give credit when using or referencing others' work</li>
                <li>Report copyrighted content using the Report tool</li>
              </ul>
              <p>
                Lokips uses file fingerprinting to automatically detect and block
                unauthorized copying of published projects. Repeated violations
                will result in account termination.
              </p>
            </>
  }, {
    id: "professional",
    title: "Keep It Professional",
    body: <>
              <p>
                Lokips is a professional networking platform. Content should be
                relevant to technology, startups, development, careers, and the
                broader tech ecosystem.
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Sexually explicit or suggestive content is not permitted</li>
                <li>Graphic violence or gore is not permitted</li>
                <li>Content promoting illegal activities is not permitted</li>
                <li>Content promoting self-harm or dangerous challenges is not permitted</li>
              </ul>
              <p>
                Posts should contribute to the community's learning, growth, or
                professional development.
              </p>
            </>
  }, {
    id: "jobs",
    title: "Responsible Job Posting",
    body: <>
              <p>
                Employers must post legitimate job opportunities with accurate
                descriptions.
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Job listings must represent real, available positions</li>
                <li>Compensation details should be transparent and honest</li>
                <li>Do not post jobs that require payment from applicants</li>
                <li>Do not discriminate based on protected characteristics</li>
                <li>Respond to Hot Applications within the guaranteed 48-hour window</li>
              </ul>
            </>
  }, {
    id: "clubs",
    title: "Safe Clubs & Communities",
    body: <>
              <p>Clubs should be spaces for productive discussion and collaboration.</p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Club administrators are responsible for moderating content within their clubs</li>
                <li>Clubs that promote hate, discrimination, or illegal activity will be removed</li>
                <li>Do not use clubs to coordinate harassment or brigading against other users</li>
                <li>Report problematic clubs or club content using the Report function</li>
              </ul>
            </>
  }, {
    id: "ads",
    title: "Advertising Standards",
    body: <>
              <p>
                Advertisements on Lokips must be truthful, non-deceptive, and
                relevant to the tech community.
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Ads must not contain misleading claims or false information</li>
                <li>Ads for illegal products or services are prohibited</li>
                <li>Ads must not impersonate other brands or users</li>
                <li>Users can report inappropriate ads using the report feature</li>
              </ul>
            </>
  }, {
    id: "enforcement",
    title: "Reporting & Enforcement",
    body: <>
              <p>
                If you encounter content or behavior that violates these
                guidelines, please report it using the report tools available on
                every post, tool, comment, and profile.
              </p>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-border bg-background p-5">
                  <p className="font-mono text-xs uppercase tracking-wide text-primary">
                    Tier 1
                  </p>
                  <h4 className="mt-2 font-[Newsreader] text-lg font-bold">Warning</h4>
                  <p className="mt-2 text-sm text-muted-foreground">
                    First-time minor violations may result in a warning and
                    content removal.
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-background p-5">
                  <p className="font-mono text-xs uppercase tracking-wide text-primary">
                    Tier 2
                  </p>
                  <h4 className="mt-2 font-[Newsreader] text-lg font-bold">
                    Temporary Suspension
                  </h4>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Repeated violations or serious offenses may result in
                    temporary account suspension.
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-background p-5">
                  <p className="font-mono text-xs uppercase tracking-wide text-destructive">
                    Tier 3
                  </p>
                  <h4 className="mt-2 font-[Newsreader] text-lg font-bold">
                    Permanent Ban
                  </h4>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Severe violations including fraud, harassment campaigns,
                    illegal activity, or persistent rule-breaking will result in
                    permanent account termination.
                  </p>
                </div>
              </div>
              <p className="mt-4">
                Appeals can be submitted to{" "}
                <a className="text-primary underline" href="mailto:support@lokips.com">
                  support@lokips.com
                </a>{" "}
                within 14 days of enforcement action.
              </p>
            </>
  }, {
    id: "changes",
    title: "Changes to Guidelines",
    body: <p>
              Lokips may update these Community Guidelines as the platform evolves.
              Material changes will be communicated via platform notification.
              Continued use of the Platform after updates constitutes acceptance of
              the revised guidelines.
            </p>
  }]} contact={<>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            Report or appeal
          </p>
          <h3 className="mt-2 font-[Newsreader] text-2xl font-bold">
            Need to contact the Trust &amp; Safety team?
          </h3>
          <div className="mt-5 space-y-2 font-mono text-sm">
            <p>
              Grievance:{" "}
              <a className="text-primary underline" href={`mailto:${SITE.contact.grievance}`}>
                {SITE.contact.grievance}
              </a>
            </p>
            <p>Address: {SITE.contact.address}</p>
          </div>
        </>} />;
}