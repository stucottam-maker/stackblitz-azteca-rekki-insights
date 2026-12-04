import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell } from "../components/MarketingShell";

export const metadata: Metadata = { title: "Privacy Policy | Kommee", description: "How Kommee Ltd handles personal information in the Kommee app and website." };

export default function PrivacyPolicyPage() {
  return (
    <MarketingShell legalOnly>
      <main className="km-legal-main">
        <div className="km-container km-legal-wrap">
          <header className="km-legal-intro">
            <p className="km-eyebrow">KOMMEE LTD · LEGAL &amp; PRIVACY</p>
            <h1>Privacy policy</h1>
            <p className="km-legal-lead">Kommee Ltd provides Kommee, a restaurant and kitchen management service for web and Android. This notice explains how we handle personal information when you use our service.</p>
          </header>
          <article className="km-legal-document">
              <h2>Who is responsible for your information?</h2>
              <p>Kommee Ltd (UK company number 17585946) is responsible for information we use for our own account administration, security, customer support and billing purposes. Where we process employee, supplier or other personal information on behalf of a restaurant, that business normally determines the purposes of processing and Kommee acts as its service provider. Contact your restaurant about its own privacy practices.</p>
              <h2>Information we process</h2>
              <ul>
                <li>Account and contact information, including email address, name where supplied, authentication and restaurant membership details.</li>
                <li>Restaurant records you or your authorised colleagues supply, including supplier contacts, invoices, purchase orders, recipes, stock, compliance and staff or rota information where those features are used.</li>
                <li>Documents and photographs uploaded by users, including invoice images and PDFs. The camera is used when you choose to capture documents; the uploaded content is processed to provide the requested feature.</li>
                <li>Subscription and billing information, such as account identifiers, subscription status and transaction references.</li>
                <li>Service and security information such as IP addresses, authentication events, browser or device details, error logs and support correspondence.</li>
              </ul>
              <h2>How and why we use information</h2>
              <p>We use information to provide the service, manage access and restaurant permissions, process invoices and calculate costs, support purchasing and reporting, administer subscriptions, respond to support requests, investigate errors and protect the service. Depending on the purpose, our lawful bases under UK data protection law include performance of a contract, legitimate interests in operating and securing the service, compliance with legal obligations, and consent where required. For processing on behalf of restaurants, the restaurant determines the appropriate lawful basis.</p>
              <h2>Who receives information</h2>
              <p>Access to restaurant information is intended to be limited to authorised users and necessary service providers. We use Supabase for authentication and database/storage services, Vercel for application hosting, Resend for transactional and invoice email, OpenAI for automated invoice extraction, and Stripe for subscription payments where enabled. Invoice extraction may transmit uploaded invoice contents to an automated processing provider. Purchase order information is sent to the intended supplier when the ordering feature is used. We may also disclose information where required by law. Service providers receive information necessary for their functions.</p>
              <h2>International processing and security</h2>
              <p>Our service providers may process information outside the United Kingdom. Where applicable, international transfers require appropriate safeguards under UK data protection law. We use authentication, access controls and encrypted connections to help protect information. No internet service can guarantee absolute security.</p>
              <h2>Retention and deletion</h2>
              <p>We retain personal information while necessary to provide and administer the service, meet legal obligations, resolve disputes and maintain security. Account deletion requests are assessed and processed after identity verification. Personal information associated with the account is deleted unless a legitimate legal or operational retention requirement applies. Shared restaurant records, including invoices and business records, may remain under the restaurant&apos;s control and may need to be retained for accounting, employment or other legal purposes. We will explain applicable retention exceptions and periods when responding to a deletion request. See our <Link href="/delete-account">account deletion page</Link>.</p>
              <h2>Your rights</h2>
              <p>Depending on the circumstances, you may have rights to access, correct, erase, restrict or object to processing, receive a portable copy of your information and withdraw consent. Contact us to exercise your rights. For information controlled by your restaurant, we may direct your request to that restaurant. You can also complain to the <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner&apos;s Office (ICO)</a>.</p>
              <h2>Contact us</h2>
              <p>For privacy questions or requests, email Kommee Ltd at <a href="mailto:stu@kommee.co.uk">stu@kommee.co.uk</a>. Please do not send passwords or payment card details.</p>
          </article>
        </div>
      </main>
    </MarketingShell>
  );
}
