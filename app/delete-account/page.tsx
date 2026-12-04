import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Delete your account | Kommee", description: "Request deletion of your Kommee account and associated personal data." };

export default function DeleteAccountPage() {
  return (
    <main style={{maxWidth: 820, margin: "0 auto", padding: "32px 24px 64px", lineHeight: 1.7, color: "#214534", background: "#fff", overflowWrap: "anywhere"}}>
      <Link href="/privacy-policy">Kommee privacy policy</Link>
      <h1>Request deletion of your Kommee account</h1>
      <p>Kommee Ltd provides a way to request permanent account deletion without needing to sign in to Kommee.</p>
      <h2>How to request deletion</h2>
      <ol>
        <li>Email <a href="mailto:stu@kommee.co.uk?subject=Kommee%20account%20deletion%20request">stu@kommee.co.uk</a> with the subject &quot;Kommee account deletion request&quot;.</li>
        <li>Include your registered Kommee email address and, if known, the name of your restaurant or workspace. State that you want your account and associated personal information deleted. Do not include your password or payment details.</li>
        <li>We will verify your identity and contact you about completing the deletion. If you manage an active restaurant subscription, we can also help you arrange cancellation or transfer of ownership without deleting other users&apos; accounts or shared records.</li>
      </ol>
      <p><a href="mailto:stu@kommee.co.uk?subject=Kommee%20account%20deletion%20request" style={{display:"inline-block",padding:"12px 20px",background:"#214534",color:"#fff",borderRadius:8}}>Email account deletion request</a></p>
      <h2>What happens to your information?</h2>
      <p>After identity verification, the deletion process removes your account and associated personal information, except where retention is necessary and lawful. Shared restaurant records, including invoices and employment or accounting records, may remain under the restaurant&apos;s control where needed for legal obligations or other legitimate purposes. We will explain any retention exceptions and relevant periods in our response.</p>
      <p>Deletion is different from logging out or temporarily disabling your access. You may request a copy of your information before deletion. We aim to respond to data protection requests within applicable statutory time limits.</p>
      <p>For questions about deletion or other privacy rights, see our <Link href="/privacy-policy">privacy policy</Link>.</p>
    </main>
  );
}
