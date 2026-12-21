"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { supabase } from "../lib/supabase";

type Invoice = {
  id: string;
  supplier: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  subtotal: number | string | null;
  vat: number | string | null;
  total: number | string | null;
  status: string | null;
  dueDate: string | null;
  paymentTerms: string | null;
  paymentStatus: "unpaid" | "scheduled" | "paid" | "disputed";
  paidAt: string | null;
  matchStatus: "unmatched" | "matched" | "discrepancy";
  discrepancyAmount: number | string | null;
  createdAt: string | null;
};

type ExtractionJob = {
  id: string;
  files: Array<{ fileName?: string; fileType?: string; filePath?: string }> | null;
  status: "queued" | "processing" | "needs_review" | "failed";
  error_message: string | null;
  created_at: string;
};

export default function InvoicesPage() {
  const router = useRouter();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [extractionJobs, setExtractionJobs] = useState<ExtractionJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("open");
  const [updatingId, setUpdatingId] = useState("");

  const loadInvoices = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Please sign in again.");
      }

      const headers = { Authorization: `Bearer ${session.access_token}` };
      const [response, jobsResponse] = await Promise.all([
        fetch("/api/invoices", { method: "GET", cache: "no-store", headers }),
        fetch("/api/invoices/jobs", { method: "GET", cache: "no-store", headers }),
      ]);

      const raw = await response.text();
      let data: any;

      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(raw || "Invalid server response");
      }

      if (!response.ok) {
        throw new Error(data.error || "Could not load invoices");
      }

      setInvoices(Array.isArray(data.invoices) ? data.invoices : []);

      if (jobsResponse.ok) {
        const jobsData = await jobsResponse.json();
        setExtractionJobs(Array.isArray(jobsData.jobs) ? jobsData.jobs : []);
      }
    } catch (err: any) {
      console.error("Loading invoices failed", err);
      setError(err.message || "Could not load invoices");
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  async function updateExtractionJob(job: ExtractionJob, action: "retry" | "discard") {
    try {
      setUpdatingId(job.id);
      setError("");
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Please sign in again.");
      const response = await fetch("/api/invoices/jobs", {
        method: action === "discard" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action, jobId: job.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not ${action} invoice`);

      if (action === "discard") {
        setExtractionJobs((current) => current.filter((item) => item.id !== job.id));
        return;
      }

      const extracted = Array.isArray(data.invoices) ? data.invoices : [];
      if (!extracted.length) throw new Error("No invoice was found in the stored file.");
      const files = Array.isArray(data.files) ? data.files : job.files || [];
      sessionStorage.setItem("extractedInvoices", JSON.stringify(extracted));
      sessionStorage.setItem("invoiceExtractionJobId", job.id);
      sessionStorage.setItem("extractedInvoiceSource", JSON.stringify({
        fileName: files.length === 1 ? files[0]?.fileName : `${files.length} stored files`,
        fileType: files.length === 1 ? files[0]?.fileType : "application/pdf",
        filePath: files.length === 1 ? files[0]?.filePath : JSON.stringify(files.map((item: any) => item.filePath)),
        files,
      }));
      router.push("/invoices/review");
    } catch (err: any) {
      setError(err.message || `Could not ${action} invoice`);
      await loadInvoices();
    } finally {
      setUpdatingId("");
    }
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => void loadInvoices());
    return () => cancelAnimationFrame(frame);
  }, [loadInvoices]);

  const totalSpend = invoices.reduce(
    (sum, invoice) => sum + Number(invoice.total || 0),
    0
  );

  const suppliers = new Set(
    invoices.map((invoice) => invoice.supplier).filter(Boolean)
  ).size;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const openInvoices = invoices.filter((invoice) => invoice.paymentStatus !== "paid");
  const overdueInvoices = openInvoices.filter(
    (invoice) => invoice.dueDate && new Date(`${invoice.dueDate}T00:00:00`) < today
  );
  const dueSoonInvoices = openInvoices.filter((invoice) => {
    if (!invoice.dueDate) return false;
    const days = (new Date(`${invoice.dueDate}T00:00:00`).getTime() - today.getTime()) / 86400000;
    return days >= 0 && days <= 7;
  });
  const outstandingValue = openInvoices.reduce(
    (sum, invoice) => sum + Number(invoice.total || 0),
    0
  );
  const visibleInvoices = invoices.filter((invoice) => {
    if (filter === "all") return true;
    if (filter === "overdue") return overdueInvoices.some((item) => item.id === invoice.id);
    if (filter === "paid") return invoice.paymentStatus === "paid";
    return invoice.paymentStatus !== "paid";
  });

  async function updatePaymentStatus(invoiceId: string, paymentStatus: Invoice["paymentStatus"]) {
    try {
      setUpdatingId(invoiceId);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Please sign in again.");
      const response = await fetch("/api/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ invoiceId, paymentStatus }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update payment status");
      setInvoices((current) => current.map((invoice) =>
        invoice.id === invoiceId
          ? { ...invoice, paymentStatus, paidAt: data.invoice?.paid_at ?? null }
          : invoice
      ));
    } catch (err: any) {
      setError(err.message || "Could not update payment status");
    } finally {
      setUpdatingId("");
    }
  }

  async function approveInvoice(invoiceId: string) {
    try {
      setUpdatingId(invoiceId);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Please sign in again.");
      const response = await fetch("/api/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ invoiceId, invoiceStatus: "approved" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not approve invoice");
      setInvoices((current) => current.map((invoice) => invoice.id === invoiceId ? { ...invoice, status: "approved" } : invoice));
    } catch (err: any) {
      setError(err.message || "Could not approve invoice");
    } finally {
      setUpdatingId("");
    }
  }

  function exportAccountingCsv() {
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Supplier", "Invoice number", "Invoice date", "Due date", "Net", "VAT", "Gross", "Payment status"],
      ...visibleInvoices.map((invoice) => [
        invoice.supplier, invoice.invoiceNumber, invoice.invoiceDate, invoice.dueDate,
        invoice.subtotal, invoice.vat, invoice.total, invoice.paymentStatus,
      ]),
    ];
    const blob = new Blob([rows.map((row) => row.map(escape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `kommee-ap-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page ki-v2-workflow ki-v2-invoices">
      <div className="topbar">
        <div>
          <p className="eyebrow">Purchasing</p>
          <h1>Invoices</h1>
          <p className="page-description">Accounts payable, invoice approvals and supplier spend.</p>
        </div>

        <div className="ap-header-actions">
          <button type="button" className="secondary-inline-button" onClick={exportAccountingCsv}>Export CSV</button>
          <Link href="/invoices/upload" className="primary-button">+ Upload invoice</Link>
        </div>
      </div>

      <div className="stats-grid invoice-stats">
        <div className="stat-card">
          <p className="stat-label">Outstanding</p>
          <p className="stat-value">{loading ? "—" : `£${outstandingValue.toFixed(2)}`}</p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Open invoices</p>
          <p className="stat-value">{loading ? "—" : openInvoices.length}</p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Due in 7 days</p>
          <p className="stat-value">{loading ? "—" : dueSoonInvoices.length}</p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Overdue</p>
          <p className={`stat-value ${overdueInvoices.length ? "ap-overdue-value" : ""}`}>{loading ? "—" : overdueInvoices.length}</p>
          <p className="stat-change neutral">{suppliers} suppliers · £{totalSpend.toFixed(2)} recorded</p>
        </div>
      </div>

      <div className="panel invoices-page-panel">
        <div className="invoice-toolbar">
          <div>
            <div>
              <p className="panel-kicker">Accounts payable</p>
              <h2>Invoice inbox</h2>
            </div>
          </div>

          <div className="ap-toolbar-actions">
            <div className="ap-filters" role="group" aria-label="Filter invoices">
              {["open", "overdue", "paid", "all"].map((value) => (
                <button key={value} type="button" className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value}</button>
              ))}
            </div>
            <button className="secondary-inline-button" onClick={() => void loadInvoices()} disabled={loading}>{loading ? "Loading…" : "Refresh"}</button>
          </div>
        </div>

        {error && <div className="notice">{error}</div>}

        {extractionJobs.length > 0 && (
          <section className="invoice-retry-queue" aria-labelledby="invoice-retry-heading">
            <div>
              <p className="panel-kicker">Stored uploads</p>
              <h3 id="invoice-retry-heading">Invoices waiting to be read</h3>
            </div>
            {extractionJobs.map((job) => (
              <article key={job.id} className="invoice-retry-row">
                <div>
                  <strong>{job.files?.[0]?.fileName || "Stored invoice"}</strong>
                  <span>{job.error_message || (job.status === "processing" ? "Reading invoice…" : "Ready to retry")}</span>
                </div>
                <div className="ap-header-actions">
                  <button type="button" className="secondary-inline-button" disabled={updatingId === job.id || job.status === "processing"} onClick={() => void updateExtractionJob(job, "discard")}>Dismiss</button>
                  <button type="button" className="primary-button" disabled={updatingId === job.id || job.status === "processing"} onClick={() => void updateExtractionJob(job, "retry")}>{updatingId === job.id ? "Working…" : "Retry"}</button>
                </div>
              </article>
            ))}
          </section>
        )}

        {loading ? (
          <div className="empty-extraction">
            <p>Loading invoices...</p>
            <span>Fetching records from Supabase.</span>
          </div>
        ) : invoices.length === 0 ? (
          <div className="empty-extraction">
            <p>No invoices yet</p>
            <span>Upload your first supplier invoice.</span>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Invoice number</th>
                  <th>Date</th>
                  <th>Due</th>
                  <th>Total</th>
                  <th>Approval</th>
                  <th>Order match</th>
                  <th>Payment</th>
                </tr>
              </thead>

              <tbody>
                {visibleInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <Link href={`/invoices/${invoice.id}`} className="invoice-detail-link">
                        <strong>{invoice.supplier || "Unknown"}</strong>
                      </Link>
                    </td>
                    <td>
                      <Link href={`/invoices/${invoice.id}`} className="invoice-detail-link">
                        {invoice.invoiceNumber || "-"}
                      </Link>
                    </td>
                    <td>{invoice.invoiceDate || "-"}</td>
                    <td>
                      <span className={overdueInvoices.some((item) => item.id === invoice.id) ? "ap-due-overdue" : ""}>
                        {invoice.dueDate || "—"}
                      </span>
                      {invoice.paymentTerms && <small className="ap-terms">{invoice.paymentTerms}</small>}
                    </td>
                    <td>
                      {invoice.total === null || invoice.total === undefined
                        ? "—"
                        : `£${Number(invoice.total).toFixed(2)}`}
                    </td>
                    <td>
                      {invoice.status === "review" ? (
                        <button className="secondary-inline-button" disabled={updatingId === invoice.id} onClick={() => void approveInvoice(invoice.id)}>
                          {updatingId === invoice.id ? "Approving…" : "Approve"}
                        </button>
                      ) : (
                        <span className="ap-match-badge matched">Approved</span>
                      )}
                    </td>
                    <td><span className={`ap-match-badge ${invoice.matchStatus}`}>{invoice.matchStatus || "unmatched"}</span></td>
                    <td>
                      <select
                        className={`ap-status-select ${invoice.paymentStatus}`}
                        value={invoice.paymentStatus || "unpaid"}
                        disabled={updatingId === invoice.id}
                        onChange={(event) => void updatePaymentStatus(invoice.id, event.target.value as Invoice["paymentStatus"])}
                        aria-label={`Payment status for ${invoice.invoiceNumber || invoice.supplier}`}
                      >
                        <option value="unpaid">Unpaid</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="paid">Paid</option>
                        <option value="disputed">Disputed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
