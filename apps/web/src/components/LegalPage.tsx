import { Link } from "lucide-react";

type LegalPageProps = { type: "privacy" | "terms" };

export default function LegalPage({ type }: LegalPageProps) {
  const privacy = type === "privacy";
  return (
    <main className="legal-screen">
      <header className="legal-header">
        <a className="brand" href="/"><span className="brand-mark">M</span><span>metro<span className="brand-light">schedule</span></span></a>
        <a className="legal-back" href="/">Back to MetroSchedule</a>
      </header>
      <article className="legal-document">
        <p className="eyebrow">METROSCHEDULE</p>
        <h1>{privacy ? "Privacy Policy" : "Terms of Service"}</h1>
        <p className="legal-updated">Last updated: December 12, 2026</p>
        {privacy ? <>
          <p>This Privacy Policy explains how MetroSchedule ("MetroSchedule", "we", "us" or "our"), operated by MetroDEVOPS, collects, uses, stores and shares information when you use the MetroSchedule website and services.</p>
          <h2>1. Information we collect</h2>
          <ul>
            <li><b>Account information:</b> email address, account identifier and profile preferences such as display name and time zone.</li>
            <li><b>YouTube information:</b> when you connect a channel, we receive the permissions you approve and may access channel details, video metadata and YouTube Analytics data needed to provide channel insights and publishing features.</li>
            <li><b>Publishing information:</b> video files you choose to upload, titles, descriptions, tags, scheduled publishing times and publishing status. Uploaded files are stored in private application storage while needed to process your schedule.</li>
            <li><b>Workspace content:</b> ideas, reports, settings, messages and other information you submit or create in the service.</li>
            <li><b>Technical information:</b> basic device, browser, log and diagnostic information needed to operate, protect and troubleshoot the service.</li>
            <li><b>AI requests:</b> prompts and relevant context you submit to MetroSchedule AI so it can generate a response.</li>
          </ul>
          <h2>2. How we use information</h2>
          <p>We use information to create and secure accounts; connect and manage authorised YouTube channels; display channel information and analytics; store and process scheduled videos; provide AI-assisted content support; maintain the service; troubleshoot errors; prevent abuse; and respond to support requests.</p>
          <h2>3. Google and YouTube data</h2>
          <p>If you connect YouTube, MetroSchedule uses Google OAuth and the YouTube APIs to access only the data permitted by the scopes you approve. We use that data to provide the features you request, including channel displays, analytics and video publishing. We do not sell Google user data or use it for advertising.</p>
          <p>MetroSchedule's use and transfer of information received from Google APIs complies with the Google API Services User Data Policy, including its Limited Use requirements. We do not use Google API data to develop, improve or train generalised AI or machine-learning models.</p>
          <p>You can disconnect access through your Google Account security settings. Disconnecting access may stop channel syncing and scheduled publishing. You can also contact us to request deletion of data associated with your account.</p>
          <h2>4. AI features</h2>
          <p>When you use MetroSchedule AI, your prompt and the relevant information needed to answer it may be processed by third-party AI service providers acting on our behalf. We share only the context needed to provide the requested response. Do not submit passwords, payment-card details or other highly sensitive information in AI prompts.</p>
          <h2>5. Service providers and sharing</h2>
          <p>We use service providers for hosting, database and file storage, application delivery, background processing, Google authentication and YouTube API access, and AI processing. They process information to provide services to us under their applicable terms and safeguards. We do not sell or rent personal information. We may disclose information where required by law, to protect the service and its users, or as part of a business transfer.</p>
          <h2>6. Storage and security</h2>
          <p>We use access controls and security measures designed to protect account information, connected-channel credentials and uploaded files. YouTube credentials are protected by application security controls, and uploaded video files are kept in private storage. No internet service can guarantee absolute security.</p>
          <h2>7. Retention and deletion</h2>
          <p>We retain information while your account is active or as needed to provide the service, meet legal obligations, resolve disputes and enforce our agreements. You may request account and associated data deletion through the contact details on the MetroDEVOPS website. Some information may remain in backups or records for a limited period where required for security, legal or operational reasons.</p>
          <h2>8. Your choices</h2>
          <p>You can update available profile information, stop using connected features, revoke Google access in your Google Account, and request access to or deletion of personal information. You are responsible for keeping your account credentials secure.</p>
          <h2>9. International processing</h2>
          <p>Our service providers may process information in countries other than your own. Where this happens, information may be subject to the laws of those locations.</p>
          <h2>10. Changes and contact</h2>
          <p>We may update this policy as the service changes. We will revise the date above when we do. For privacy questions or requests, contact MetroDEVOPS using the contact details published at <a href="https://metrodevops.com.ng" target="_blank" rel="noreferrer">metrodevops.com.ng</a>.</p>
        </> : <>
          <p>These Terms of Service ("Terms") govern your access to and use of MetroSchedule, operated by MetroDEVOPS. By creating an account or using the service, you agree to these Terms. If you do not agree, do not use MetroSchedule.</p>
          <h2>1. Eligibility and accounts</h2>
          <p>You must be legally able to enter into a binding agreement in your location and provide accurate account information. Keep your login details secure and tell us promptly if you believe your account has been accessed without permission. You are responsible for activity under your account.</p>
          <h2>2. What MetroSchedule provides</h2>
          <p>MetroSchedule provides tools for planning YouTube content, viewing connected-channel information and analytics, and preparing or scheduling video publications. Features may change, be limited or be unavailable during beta testing, maintenance or third-party outages.</p>
          <h2>3. YouTube authorisation</h2>
          <p>You may connect only a YouTube account or channel that you own or are authorised to manage. You are responsible for reviewing Google's permission screen and ensuring you have authority to grant the requested access. Your use of YouTube remains subject to Google's and YouTube's terms and policies. We do not control YouTube's availability, decisions, API limits or platform changes.</p>
          <h2>4. Your content and permissions</h2>
          <p>You retain your rights to videos, text, prompts and other content you submit. You give MetroSchedule permission to host, process, transmit and use that content only as reasonably necessary to operate the features you request, including storing a video and sending it to YouTube for a scheduled upload. You confirm that you have the rights and permissions needed to submit and publish your content.</p>
          <h2>5. Scheduling and publishing</h2>
          <p>Scheduling a video does not guarantee publication at an exact time. Publishing can be affected by processing time, connectivity, account permissions, YouTube review, API availability, file compatibility and other factors outside our control. Check your YouTube Studio account to confirm the final publication status. You remain responsible for the accuracy, legality, audience settings and rights associated with every video you publish.</p>
          <h2>6. AI-generated output</h2>
          <p>AI responses may be inaccurate, incomplete or unsuitable for your intended use. Review and verify all generated scripts, titles, descriptions, recommendations and other output before using or publishing them. MetroSchedule AI does not guarantee audience growth, views, revenue, rankings or other results.</p>
          <h2>7. Acceptable use</h2>
          <p>You must not use MetroSchedule to violate laws, infringe intellectual-property or privacy rights, upload malicious code, interfere with the service, bypass security controls, mislead others, spam users, or access channels or data without permission. You must comply with YouTube's applicable policies when using connected features.</p>
          <h2>8. Beta service and availability</h2>
          <p>Some features may be offered as a beta and may change without notice. The service is provided on an evolving basis and may contain errors or interruptions. We may impose reasonable usage limits to protect reliability and prevent abuse.</p>
          <h2>9. Suspension and termination</h2>
          <p>We may suspend or restrict access where reasonably necessary to protect the service, comply with law, address misuse or respond to a security risk. You may stop using MetroSchedule at any time and request account deletion through the contact details on the MetroDEVOPS website.</p>
          <h2>10. Disclaimers and limitation of liability</h2>
          <p>To the extent permitted by law, MetroSchedule is provided "as is" and "as available", without warranties that the service will be uninterrupted, error-free or meet every requirement. To the extent permitted by law, MetroDEVOPS will not be liable for indirect, incidental, special or consequential loss, lost profits, lost data, missed publishing windows or actions taken by third-party platforms. Nothing in these Terms excludes liability that cannot legally be excluded.</p>
          <h2>11. Changes to these Terms</h2>
          <p>We may update these Terms as the service develops. The revised version will be posted here with an updated date. Continued use after the updated Terms take effect means you accept the changes.</p>
          <h2>12. Governing law and contact</h2>
          <p>These Terms are governed by the laws of the Federal Republic of Nigeria, subject to any mandatory consumer protections that apply to you. For questions about these Terms, contact MetroDEVOPS using the contact details published at <a href="https://metrodevops.com.ng" target="_blank" rel="noreferrer">metrodevops.com.ng</a>.</p>
        </>}
        <nav className="legal-bottom-links"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></nav>
      </article>
    </main>
  );
}
