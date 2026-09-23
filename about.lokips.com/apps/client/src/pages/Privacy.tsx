import LegalDoc from "@/components/LegalDoc";
import { ROUTES, SITE } from "@/lib/site";
export default function Privacy() {
  return <LegalDoc eyebrow="Privacy Policy" title="How we collect, use & safeguard your information." effective={SITE.effectiveDate} intro="Lokips is committed to protecting your privacy. This policy explains the data we collect, why we collect it, how we share it, and the rights you have under the DPDP Act, 2023." currentPath={ROUTES.privacy} sections={[{
    id: "introduction",
    title: "Introduction",
    body: <>
              <p>
                Lokips ("we", "us", "our") is committed to protecting your privacy.
                This Privacy Policy explains how we collect, use, disclose, and
                safeguard your information when you use our platform at lokips.com
                and associated services (the "Platform").
              </p>
              <p>
                By using Lokips, you consent to the data practices described in this
                policy. If you do not agree, please discontinue use of the Platform.
              </p>
            </>
  }, {
    id: "information-we-collect",
    title: "Information We Collect",
    body: <>
              <h3 className="font-[Newsreader] text-xl font-semibold">
                Information You Provide
              </h3>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Account registration data: name, email address, phone number, username, password</li>
                <li>Profile information: bio, location, professional details, education, skills, LinkedIn/GitHub URLs, profile picture</li>
                <li>Content you post: text posts, images, videos, code snippets, tools, projects</li>
                <li>Professional data: resumes and professional details you add for Corporate View</li>
                <li>Banking details: account number, IFSC code, PAN number, UPI ID (for revenue withdrawal)</li>
                <li>Communication data: direct messages, comments, collaboration requests</li>
                <li>Service booking data: consultation requests, course enrollments, interview prep bookings</li>
              </ul>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                Information Collected Automatically
              </h3>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Device information: browser type, operating system, device type</li>
                <li>Usage data: pages viewed, features used, time spent, click patterns</li>
                <li>Impression data: content views, ad impressions, engagement metrics</li>
                <li>Log data: IP address, access times, referring URLs</li>
              </ul>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                Information from Third Parties
              </h3>
              <p>
                We may receive information about you from third-party services you
                connect to your Lokips account, such as LinkedIn or GitHub, with
                your authorization.
              </p>
            </>
  }, {
    id: "how-we-use",
    title: "How We Use Your Information",
    body: <>
              <p>We use the information we collect for the following purposes:</p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>To provide, operate, and maintain the Platform</li>
                <li>To personalize your experience, including your social feed, recommendations, and search results</li>
                <li>To process transactions including service bookings, advertising payments, and revenue payouts</li>
                <li>To calculate and distribute revenue sharing to eligible creators</li>
                <li>To display relevant advertisements based on your interests and activity</li>
                <li>To detect and prevent fraud, abuse, and Terms violations</li>
                <li>To implement file fingerprint protection for published projects</li>
                <li>To generate trending topics and platform analytics</li>
                <li>To send notifications about account activity, messages, and platform updates</li>
                <li>To provide customer support and respond to inquiries</li>
                <li>To comply with legal obligations</li>
              </ul>
            </>
  }, {
    id: "data-sharing",
    title: "Data Sharing",
    body: <>
              <h3 className="font-[Newsreader] text-xl font-semibold">Public Information</h3>
              <p>
                The following information is publicly visible on the Platform: your
                profile name, username, bio, professional details, published posts,
                published tools/projects, and club memberships. You can control the
                visibility of certain information through Settings.
              </p>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                Information Shared with Other Users
              </h3>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Your posts, comments, and tools are visible to other users as per your privacy settings</li>
                <li>Collaboration requests include your name and message, shared with the project owner</li>
              </ul>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                Information Shared with Third Parties
              </h3>
              <p>We do not sell your personal information. We may share information with:</p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Payment processors for transaction processing</li>
                <li>Cloud service providers for data storage and infrastructure</li>
                <li>Analytics providers to improve Platform performance</li>
                <li>Legal authorities when required by law, court order, or to protect our rights</li>
                <li>Identity verification partners for account verification (when applicable)</li>
              </ul>
            </>
  }, {
    id: "advertising",
    title: "Advertising & Impression Tracking",
    body: <>
              <p>
                Lokips uses impression tracking to serve relevant advertisements and
                calculate creator revenue. We track:
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Which content you view and for how long (impression data)</li>
                <li>Advertisements you view, click, or skip</li>
                <li>Your interests based on content engagement for ad targeting</li>
              </ul>
              <p>
                You can report inappropriate advertisements using the report
                feature. Reported ads are reviewed and may be removed from your
                feed.
              </p>
              <p>
                Lokips does not share your personal data with advertisers.
                Advertisers receive only aggregate, anonymized performance metrics
                for their campaigns.
              </p>
            </>
  }, {
    id: "data-retention",
    title: "Data Retention",
    body: <>
              <p>
                We retain your personal information for as long as your account is
                active or as needed to provide services. Specific retention periods
                include:
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Account data: retained until you delete your account in the app (Settings) or otherwise request deletion</li>
                <li>Posts and content: retained until deleted by user or removed for policy violation</li>
                <li>Impression logs: retained for 12 months for analytics and revenue calculation</li>
                <li>Transaction records: retained for 7 years as required by Indian tax law</li>
                <li>Banking details: retained until user removes them or account is deleted</li>
                <li>Communication data (DMs): retained until deleted by participants</li>
              </ul>
            </>
  }, {
    id: "account-deletion",
    title: "Account & Data Deletion",
    body: <>
              <p>
                You can permanently delete your Lokips account and its
                associated data at any time, directly within the app:
              </p>
              <ol className="space-y-2 pl-5 list-decimal marker:text-primary marker:font-semibold">
                <li>Open the Lokips app and sign in</li>
                <li>Go to <strong>Settings &amp; Privacy</strong></li>
                <li>Select the <strong>Account</strong> tab</li>
                <li>Tap <strong>Deactivate your account</strong> at the bottom of the tab — this permanently deletes your account; it does not pause or hide it</li>
                <li>Confirm the deletion when prompted</li>
              </ol>
              <p>
                If you're unable to access the app, you can request deletion
                by emailing{" "}
                <a className="text-primary underline" href="mailto:support@lokips.com">
                  support@lokips.com
                </a>{" "}
                from your registered email address. We will respond within 30
                days.
              </p>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                What gets deleted
              </h3>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Your profile: name, email, phone, username, bio, and other profile details</li>
                <li>Posts, comments, and published tools/projects you created</li>
                <li>Banking details (account number, IFSC, PAN, UPI ID)</li>
                <li>Resumes and professional details you submitted</li>
              </ul>
              <h3 className="mt-6 font-[Newsreader] text-xl font-semibold">
                What's retained, and for how long
              </h3>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li>Transaction records — kept 7 years, as required by Indian tax law</li>
                <li>Impression/analytics logs already recorded — kept up to 12 months, in aggregate/anonymized form only</li>
                <li>Direct messages you sent to other users — remain visible in the recipient's conversation until they delete it, consistent with how messaging works while your account is active</li>
              </ul>
              <p>
                This deletes your account with <strong>Lokips</strong>. Once
                deletion is confirmed, it cannot be undone.
              </p>
            </>
  }, {
    id: "your-rights",
    title: "Your Rights",
    body: <>
              <p>
                Under the Digital Personal Data Protection Act, 2023 (DPDP Act) and
                applicable laws, you have the following rights:
              </p>
              <ul className="space-y-2 pl-5 list-disc marker:text-primary">
                <li><strong>Right to Access:</strong> Request a copy of your personal data</li>
                <li><strong>Right to Correction:</strong> Request correction of inaccurate data</li>
                <li><strong>Right to Erasure:</strong> Request deletion of your personal data</li>
                <li><strong>Right to Grievance Redressal:</strong> File complaints regarding data handling</li>
                <li><strong>Right to Nominate:</strong> Designate a nominee to exercise your data rights</li>
              </ul>
              <p>
                You can exercise your Right to Erasure directly by deleting your
                account from Settings within the app. For all other rights, or if
                you are unable to delete your account in the app, contact us at{" "}
                <a className="text-primary underline" href="mailto:support@lokips.com">
                  support@lokips.com
                </a>
                . We will respond within 30 days.
              </p>
            </>
  }, {
    id: "data-security",
    title: "Data Security",
    body: <>
              <p>
                We implement reasonable security measures to protect your
                information, including encryption of data in transit using TLS/SSL,
                secure storage of passwords using industry-standard hashing, access
                controls limiting data access to authorized personnel, and regular
                security reviews and monitoring.
              </p>
              <p>
                No method of transmission over the internet is 100% secure. While
                we strive to protect your data, we cannot guarantee absolute
                security.
              </p>
            </>
  }, {
    id: "children",
    title: "Children's Privacy",
    body: <p>Lokips is not intended for individuals under the age of 11. We do not knowingly collect personal information from children under 11. If we discover that we have collected data from a child under 11, we will delete that information promptly. If you believe a child under 18 has provided us with personal information, please contact us at support@lokips.com.</p>
  }, {
    id: "cookies",
    title: "Cookies & Local Storage",
    body: <p>
              Lokips uses browser local storage to maintain your session,
              preferences, and platform data. We do not use third-party tracking
              cookies. Local storage data remains on your device and is not
              transmitted to third parties.
            </p>
  }, {
    id: "international",
    title: "International Data Transfers",
    body: <p>
              Your data is primarily stored and processed in India. If we transfer
              data outside India, we will ensure appropriate safeguards are in
              place as required by the DPDP Act and applicable regulations.
            </p>
  }, {
    id: "changes",
    title: "Changes to This Policy",
    body: <p>
              We may update this Privacy Policy from time to time. Material changes
              will be communicated via email or platform notification at least 14
              days before taking effect. The "Last Updated" date at the top of this
              policy indicates when it was last revised.
            </p>
  }, {
    id: "grievance",
    title: "Grievance Officer",
    body: <>
              <p>
                In accordance with the Information Technology Act, 2000 and DPDP
                Act, 2023, the Grievance Officer for Lokips can be reached at:
              </p>
              <ul className="space-y-1 pl-5 list-disc marker:text-primary">
                <li>
                  Email:{" "}
                  <a className="text-primary underline" href={`mailto:${SITE.contact.grievance}`}>
                    {SITE.contact.grievance}
                  </a>
                </li>
                <li>Address: {SITE.contact.address}</li>
              </ul>
              <p>
                Complaints will be acknowledged within 24 hours and resolved within
                30 days.
              </p>
            </>
  }]} contact={<>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            Contact
          </p>
          <h3 className="mt-2 font-[Newsreader] text-2xl font-bold">
            Privacy questions or concerns?
          </h3>
          <div className="mt-5 space-y-2 font-mono text-sm">
            <p>
              Support:{" "}
              <a className="text-primary underline" href={`mailto:${SITE.contact.support}`}>
                {SITE.contact.support}
              </a>
            </p>
            <p>Address: {SITE.contact.address}</p>
          </div>
        </>} />;
}