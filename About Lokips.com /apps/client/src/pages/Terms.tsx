import LegalDoc from "@/components/LegalDoc";
import { ROUTES, SITE } from "@/lib/site";
export default function Terms() {
  return <LegalDoc eyebrow="Terms of Service" title="The agreement that governs Lokips." effective={SITE.effectiveDate}   intro="By accessing or using Lokips, you agree to these Terms. Please read them carefully — they cover accounts, content, jobs, advertising, revenue sharing, and the law that governs disputes." currentPath={ROUTES.terms} sections={[{
    id: "acceptance",
    title: "Acceptance of Terms",
    body: <>
              <p>
                By accessing or using Lokips (the "Platform"), you agree to be bound
                by these Terms of Service ("Terms"). If you do not agree, you may not
                access or use the Platform. These Terms constitute a legally binding
                agreement between you and Lokips.
              </p>
              <p>
                Lokips reserves the right to update or modify these Terms at any
                time. Continued use of the Platform after changes constitutes
                acceptance of the revised Terms. We will notify users of material
                changes via email or platform notification.
              </p>
            </>
  }, {
    id: "eligibility",
    title: "Eligibility",
    body: <>
              <p>
                You must be at least 18 years of age to create an account on Lokips.
                By registering, you represent and warrant that you are at least 18
                years old, you have the legal capacity to enter into these Terms,
                and all registration information you provide is accurate and
                truthful.
              </p>
              <p>
                Lokips reserves the right to refuse service, terminate accounts, or
                restrict access at its sole discretion.
              </p>
            </>
  }, {
    id: "account-registration",
    title: "Account Registration",
    body: <>
              <p>
                To access certain features of the Platform, you must register for an
                account. You agree to provide accurate, current, and complete
                information during registration. You are responsible for maintaining
                the confidentiality of your account credentials and for all
                activities that occur under your account.
              </p>
              <p>
                You must not share your account credentials with any third party. If
                you suspect unauthorized access to your account, you must notify
                Lokips immediately. Lokips is not liable for any loss or damage
                arising from your failure to protect your account credentials.
              </p>
              <p>
                Each user may maintain only one personal account. Creating multiple
                accounts to manipulate engagement, impressions, or platform features
                is prohibited and will result in account termination.
              </p>
            </>
  }, {
    id: "account-types",
    title: "Types of Accounts",
    body: <>
              <p>
                <strong>Individual Accounts:</strong> For developers, students,
                professionals, and entrepreneurs. Individual accounts can post
                content, publish tools, apply for jobs, and access all platform
                features.
              </p>
              <p>
                <strong>Company Accounts:</strong> For businesses, startups, and
                organizations. Company accounts can post jobs, publish tools, raise
                funds, and access company-specific analytics. Company accounts
                cannot apply for jobs.
              </p>
              <p>
                <strong>Subscription Tiers:</strong> Lokips offers free and paid
                subscription tiers (Portfolio and Bureaucrat). Paid subscriptions
                provide additional features including verified badges, advanced
                analytics, and priority listing. Subscription fees are
                non-refundable unless otherwise required by applicable law.
              </p>
            </>
  }, {
    id: "user-content",
    title: "User Content",
    body: <>
              <p>
                You retain ownership of all content you post, upload, or publish on
                Lokips ("User Content"). By posting User Content, you grant Lokips a
                worldwide, non-exclusive, royalty-free license to use, display,
                reproduce, and distribute your User Content solely for the purpose
                of operating and improving the Platform.
              </p>
              <p>
                You are solely responsible for your User Content. You represent and
                warrant that you have all rights necessary to post your User
                Content, your User Content does not infringe upon the intellectual
                property rights of any third party, and your User Content does not
                contain unlawful, defamatory, or harmful material.
              </p>
              <p>
                Lokips reserves the right to remove any User Content that violates
                these Terms or our Community Guidelines, without prior notice.
              </p>
            </>
  }, {
    id: "web-network",
    title: "Web Network (AI Tools Marketplace)",
    body: <>
              <p>
                The Web Network allows users to discover, publish, and collaborate
                on tools and projects. By publishing a tool or project, you
                represent that you own or have the right to distribute the content.
              </p>
              <p>
                <strong>File Protection:</strong> Lokips implements file
                fingerprinting technology to protect published projects from
                unauthorized copying. If you upload files that match existing
                projects owned by other users, your submission will be blocked
                automatically.
              </p>
              <p>
                <strong>Collaboration:</strong> When you accept a collaboration
                request, the collaborator gains access to contribute files to your
                project. Collaborators do not gain ownership of the project.
                Uploaded collaboration files remain subject to file fingerprint
                protection and cannot be republished separately.
              </p>
              <p>
                <strong>Monetisation:</strong> Eligible users may earn revenue from
                impressions on their published content. Revenue sharing is subject
                to eligibility requirements and the terms outlined in Section 11.
              </p>
            </>
  }, {
    id: "work-jobs",
    title: "Work Section (Jobs)",
    body: <>
              <p>
                Lokips provides a job board for posting and applying to jobs.
                Employers are responsible for the accuracy of job listings. Lokips
                does not guarantee employment outcomes and is not a party to any
                employment agreement between users.
              </p>
              <p>
                <strong>Hot Jobs:</strong> Premium job postings that appear at the
                top of the Work page. Hot Job credits are non-refundable and must be
                used within 12 months of purchase.
              </p>
              <p>
                <strong>Hot Applications:</strong> Premium applications that
                guarantee a 48-hour response and appear at the top of the applicant
                list. Hot Application credits are non-refundable. One Hot
                Application credit may be used per job post. Duplicate applications
                to the same job are not permitted.
              </p>
              <p>
                Lokips is not responsible for verifying the legitimacy of job
                postings or the qualifications of applicants. Users are advised to
                exercise due diligence.
              </p>
            </>
  }, {
    id: "services",
    title: "Services",
    body: <>
              <p>
                Lokips offers various professional services including Developer
                Consultation, Startup Consultation, Incorporation Certificate
                assistance, AI for Everyone courses, Mock Startup Pitch, A Day
                Before Interview preparation, Pitch Your Project facilitation, Full
                Stack Web Development, Android/iOS Development, and Mental Health
                Consultation.
              </p>
              <p>
                Service fees are as listed on the Platform and are subject to
                change. Payments are processed through secure payment gateways.
                Refund policies vary by service type and are specified at the time
                of purchase.
              </p>
              <p>
                Mental Health Consultation services are provided by licensed
                professionals. Lokips is not a healthcare provider. In case of
                emergency, users should contact local emergency services.
              </p>
            </>
  }, {
    id: "advertising",
    title: "Advertising",
    body: <>
              <p>
                Lokips offers advertising placements across the Platform including
                Social Feed, Web Network, Video Ads, Clubs, and Profile Enrichment.
                Advertisers agree to comply with all applicable
                advertising laws and regulations.
              </p>
              <p>
                Lokips reserves the right to reject, remove, or modify any
                advertisement that violates these Terms, our Community Guidelines,
                or applicable law. Impression estimates are approximate and not
                guaranteed. Advertising fees are non-refundable once the campaign
                has commenced delivery.
              </p>
              <p>
                Users may report advertisements using the report functionality.
                Advertisements reported for violations will be reviewed and may be
                removed.
              </p>
            </>
  }, {
    id: "revenue-sharing",
    title: "Revenue Sharing",
    body: <>
              <p>
                Eligible users may earn revenue from ad impressions on their
                content. Eligibility requirements include a minimum of 500
                followers and impression thresholds that vary by subscription tier
                (10 million for Basic, 8 million for Portfolio, 6 million for
                Bureaucrat).
              </p>
              <p>
                Revenue is estimated based on ad impression rates and is subject to
                adjustment. Revenue can be withdrawn every 30 days to a verified
                bank account. Lokips reserves the right to withhold revenue in
                cases of suspected fraud, artificial impression inflation, or Terms
                violations.
              </p>
              <p>
                Lokips reserves the right to modify revenue sharing rates,
                eligibility requirements, and payout schedules with 30 days prior
                notice to users.
              </p>
            </>
  }, {
    id: "prohibited-conduct",
    title: "Prohibited Conduct",
    body: <>
              <p>
                You agree not to engage in any of the following prohibited
                activities:
              </p>
              <ul className="mt-2 space-y-2 pl-5 list-disc marker:text-primary">
                <li>Artificially inflating impressions, followers, likes, or engagement metrics</li>
                <li>Creating fake accounts, bot accounts, or multiple accounts</li>
                <li>Posting spam, misleading, or deceptive content</li>
                <li>Harassing, threatening, or intimidating other users</li>
                <li>Uploading malicious software, viruses, or harmful code</li>
                <li>Scraping, crawling, or automated data collection from the Platform</li>
                <li>Circumventing file fingerprint protections or copyright measures</li>
                <li>Using the Platform for any illegal purpose</li>
                <li>Impersonating other users, companies, or entities</li>
                <li>Posting copyrighted content without authorization</li>
                <li>Manipulating search results, trending topics, or recommendation algorithms</li>
              </ul>
            </>
  }, {
    id: "intellectual-property",
    title: "Intellectual Property",
    body: <>
              <p>
                Lokips and its original content, features, and functionality are
                owned by Lokips and are protected by international copyright,
                trademark, and other intellectual property laws. The Lokips name,
                logo, and branding are trademarks of Lokips and may not be used
                without prior written consent.
              </p>
              <p>
                Users retain ownership of their User Content. However, any feedback,
                suggestions, or ideas submitted to Lokips may be used without
                obligation or compensation.
              </p>
            </>
  }, {
    id: "warranties",
    title: "Disclaimer of Warranties",
    body: <>
              <p className="uppercase">
                The Platform is provided on an "as is" and "as available" basis
                without warranties of any kind, whether express or implied. Lokips
                disclaims all warranties including but not limited to implied
                warranties of merchantability, fitness for a particular purpose,
                and non-infringement.
              </p>
              <p>
                Lokips does not warrant that the Platform will be uninterrupted,
                error-free, secure, or free from viruses or other harmful
                components.
              </p>
            </>
  }, {
    id: "liability",
    title: "Limitation of Liability",
    body: <>
              <p className="uppercase">
                To the maximum extent permitted by applicable law, Lokips shall
                not be liable for any indirect, incidental, special, consequential,
                or punitive damages, including but not limited to loss of profits,
                data, or goodwill, arising out of or in connection with your use of
                the Platform.
              </p>
              <p className="uppercase">
                In no event shall Lokips's total liability exceed the amount paid
                by you to Lokips in the twelve (12) months preceding the claim.
              </p>
            </>
  }, {
    id: "termination",
    title: "Termination",
    body: <>
              <p>
                Lokips may suspend or terminate your account at any time for
                violation of these Terms, with or without notice. Upon termination,
                your right to access the Platform ceases immediately. Provisions
                that by their nature should survive termination will survive,
                including ownership, warranty disclaimers, and limitations of
                liability.
              </p>
              <p>
                You may deactivate your account at any time through the Settings
                page. Deactivation does not automatically delete your data. To
                request data deletion, contact support.
              </p>
            </>
  }, {
    id: "governing-law",
    title: "Governing Law",
    body: <p>
              These Terms shall be governed by and construed in accordance with the
              laws of India. Any disputes arising from these Terms shall be subject
              to the exclusive jurisdiction of the courts in Bengaluru, Karnataka,
              India.
            </p>
  }]} contact={<>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            Contact
          </p>
          <h3 className="mt-2 font-[Newsreader] text-2xl font-bold">
            Questions about these Terms?
          </h3>
          <p className="mt-3 text-base text-muted-foreground">
            We respond within one business day.
          </p>
          <div className="mt-5 space-y-2 font-mono text-sm">
            <p>
              Email:{" "}
              <a className="text-primary underline" href={`mailto:${SITE.contact.support}`}>
                {SITE.contact.support}
              </a>
            </p>
            <p>Address: {SITE.contact.address}.</p>
          </div>
        </>} />;
}