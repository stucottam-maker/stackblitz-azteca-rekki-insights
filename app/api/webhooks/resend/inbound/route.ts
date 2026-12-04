import { NextResponse } from "next/server";
import { Resend } from "resend";

import {
  createInvoiceExtractionJob,
  extractionErrorMessage,
  markInvoiceExtractionJobSaved,
  runInvoiceExtractionJob,
} from "../../../../lib/invoiceJobs";
import { matchInvoiceToPurchaseOrder } from "../../../../lib/orderMatching";
import { serviceSupabase } from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const supportedTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// Bound processing of untrusted attachments, including streams without Content-Length.
const maxAttachmentBytes = 15 * 1024 * 1024;
const maxAttachmentsPerEmail = 10;

async function readBoundedAttachment(response: Response): Promise<Buffer> {
  const advertised = Number(response.headers.get("content-length"));
  if (Number.isFinite(advertised) && advertised > maxAttachmentBytes) {
    throw new Error("Invoice attachment exceeds 15 MB");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Invoice attachment has no body");
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxAttachmentBytes) throw new Error("Invoice attachment exceeds 15 MB");
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (!total) throw new Error("Invoice attachment is empty");
  return Buffer.concat(chunks, total);
}

function matchesAttachmentType(bytes: Buffer, type: string): boolean {
  if (type === "application/pdf") return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/webp") return bytes.subarray(0,4).toString("ascii") === "RIFF" && bytes.subarray(8,12).toString("ascii") === "WEBP";
  return false;
}

function normaliseName(value: string) {
  return value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function normaliseInvoiceNumber(value: unknown) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function safeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "invoice";
}

function numberOrNull(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function validPriceDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value <= new Date().toISOString().slice(0, 10) ? value : null;
}

function validPriceUnit(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function defaultDueDate(invoiceDate: unknown) {
  if (typeof invoiceDate !== "string" || !invoiceDate) return null;
  const date = new Date(`${invoiceDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  date.setDate(date.getDate() + 30);
  return date.toISOString().slice(0, 10);
}

async function saveForReview(
  invoice: any,
  context: { organisationId: string; siteId: string; fileName: string; filePath: string }
) {
  const supplierName = String(invoice.supplier || "Unknown supplier").trim();
  const { data: supplierRows, error: supplierLoadError } = await serviceSupabase
    .from("suppliers")
    .select("id,name")
    .eq("organisation_id", context.organisationId);
  if (supplierLoadError) throw supplierLoadError;

  let supplier = (supplierRows || []).find((row) => normaliseName(row.name) === normaliseName(supplierName));
  if (!supplier) {
    const { data, error } = await serviceSupabase
      .from("suppliers")
      .insert({ organisation_id: context.organisationId, name: supplierName })
      .select("id,name")
      .single();
    if (error || !data) throw error || new Error("Could not create supplier");
    supplier = data;
  }

  const invoiceNumber = String(invoice.invoiceNumber || "").trim() || null;
  if (invoiceNumber) {
    const { data: existing, error } = await serviceSupabase
      .from("invoices")
      .select("id,invoice_number")
      .eq("organisation_id", context.organisationId)
      .eq("site_id", context.siteId)
      .eq("supplier_id", supplier.id);
    if (error) throw error;
    const key = normaliseInvoiceNumber(invoiceNumber);
    const duplicate = existing?.find((row) => normaliseInvoiceNumber(row.invoice_number) === key);
    if (duplicate) return { duplicate: true as const, invoiceId: duplicate.id };
  }

  const total = numberOrNull(invoice.total);
  const orderMatch = await matchInvoiceToPurchaseOrder({
    organisationId: context.organisationId,
    siteId: context.siteId,
    supplierName,
    invoiceTotal: total,
    invoiceDate: invoice.invoiceDate || null,
  });

  const { data: savedInvoice, error: invoiceError } = await serviceSupabase
    .from("invoices")
    .insert({
      organisation_id: context.organisationId,
      site_id: context.siteId,
      supplier_id: supplier.id,
      invoice_number: invoiceNumber,
      invoice_date: invoice.invoiceDate || null,
      due_date: invoice.dueDate || defaultDueDate(invoice.invoiceDate),
      payment_terms: invoice.paymentTerms || "30 days",
      payment_status: "unpaid",
      subtotal: numberOrNull(invoice.subtotal),
      vat: numberOrNull(invoice.vat),
      total,
      file_name: context.fileName,
      file_path: context.filePath,
      status: "review",
      approved_at: null,
      match_status: orderMatch.matchStatus,
      discrepancy_amount: orderMatch.discrepancyAmount,
      matched_order_ref: orderMatch.matchedOrderRef,
    })
    .select("id")
    .single();
  if (invoiceError || !savedInvoice) throw invoiceError || new Error("Could not save invoice");

  const { data: products, error: productsError } = await serviceSupabase
    .from("supplier_products")
    .select("id,ingredient_id,supplier_product_name,latest_price,price_unit,updated_at")
    .eq("organisation_id", context.organisationId)
    .eq("supplier_id", supplier.id)
    .limit(5000);
  if (productsError) throw productsError;

  const productMap = new Map<string, any>((products || []).map((product) => [normaliseName(product.supplier_product_name), product]));
  const lineRows: Record<string, unknown>[] = [];
  const priceDate = validPriceDate(invoice.invoiceDate);

  for (const item of Array.isArray(invoice.lineItems) ? invoice.lineItems : []) {
    const productName = String(item.product || item.description || "Unknown product").trim();
    const key = normaliseName(productName);
    const quantity = numberOrNull(item.quantity);
    const unitPrice = numberOrNull(item.unitPrice);
    const lineTotal = numberOrNull(item.total);
    const extractedPrice = unitPrice ?? (lineTotal !== null && quantity !== null && quantity > 0 ? lineTotal / quantity : null);
    const priceUnit = validPriceUnit(item.priceUnit);
    const consistentTotal = unitPrice === null || lineTotal === null || quantity === null ||
      Math.abs(unitPrice * quantity - lineTotal) <= Math.max(0.02, Math.abs(lineTotal) * 0.01);
    const latestPrice = priceDate && priceUnit && extractedPrice !== null && extractedPrice > 0 &&
      quantity !== null && quantity > 0 && consistentTotal ? extractedPrice : null;
    let product = productMap.get(key);

    if (!product) {
      const { data, error } = await serviceSupabase
        .from("supplier_products")
        .insert({
          organisation_id: context.organisationId,
          supplier_id: supplier.id,
          supplier_product_name: productName,
          price_unit: priceUnit || validPriceUnit(item.pack),
          latest_price: latestPrice,
        })
        .select("id,ingredient_id,supplier_product_name,latest_price,price_unit,updated_at")
        .single();
      if (error || !data) throw error || new Error("Could not create supplier product");
      product = data;
      productMap.set(key, data);
    } else if (latestPrice !== null && priceDate && priceUnit) {
      // Never overwrite a known catalogue price with a different/unknown unit.
      const sameUnit = String(product.price_unit ?? "").trim().toLowerCase() === priceUnit.toLowerCase();
      if (sameUnit || (product.latest_price === null && !product.price_unit)) {
        // Check all locations in the organisation: catalogue prices are organisation-scoped.
        const { data: recentLines, error: dateError } = await serviceSupabase
          .from("invoice_lines")
          .select("id,invoice:invoices!inner(invoice_date)")
          .eq("supplier_product_id", product.id)
          .eq("invoice.organisation_id", context.organisationId)
          .neq("invoice_id", savedInvoice.id)
          .gte("invoice.invoice_date", priceDate)
          .limit(1);
        if (dateError) throw dateError;
        const { data: historicalLines, error: historyError } = await serviceSupabase
          .from("invoice_lines")
          .select("id,invoice:invoices!inner(invoice_date)")
          .eq("supplier_product_id", product.id)
          .eq("invoice.organisation_id", context.organisationId)
          .neq("invoice_id", savedInvoice.id)
          .not("invoice.invoice_date", "is", null)
          .limit(1);
        if (historyError) throw historyError;
        const unprovenNewerPrice = product.latest_price !== null && !historicalLines?.length &&
          String(product.updated_at ?? "").slice(0, 10) > priceDate;
        if (!recentLines?.length && !unprovenNewerPrice) {
          // Compare-and-set prevents overwriting a concurrent catalogue change.
          const { error } = await serviceSupabase
            .from("supplier_products")
            .update({ latest_price: latestPrice, price_unit: priceUnit, updated_at: new Date().toISOString() })
            .eq("id", product.id)
            .eq("organisation_id", context.organisationId)
            .eq("supplier_id", supplier.id)
            .eq("updated_at", product.updated_at);
          if (error) throw error;
        }
      }
    }

    lineRows.push({
      invoice_id: savedInvoice.id,
      supplier_product_id: product.id,
      ingredient_id: product.ingredient_id,
      product_name: productName,
      quantity,
      pack: item.pack || null,
      unit_price: unitPrice,
      line_total: lineTotal,
      price_unit: item.priceUnit || null,
    });
  }

  if (lineRows.length) {
    const { error } = await serviceSupabase.from("invoice_lines").insert(lineRows);
    if (error) {
      await serviceSupabase.from("invoices").delete().eq("id", savedInvoice.id);
      throw error;
    }
  }

  return { duplicate: false as const, invoiceId: savedInvoice.id };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  let event: any;

  try {
    if (!process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");
    if (!process.env.RESEND_WEBHOOK_SECRET) throw new Error("RESEND_WEBHOOK_SECRET is not configured");
    const resend = new Resend(process.env.RESEND_API_KEY);
    event = resend.webhooks.verify({
      payload: rawBody,
      headers: {
        id: request.headers.get("svix-id") || "",
        timestamp: request.headers.get("svix-timestamp") || "",
        signature: request.headers.get("svix-signature") || "",
      },
      webhookSecret: process.env.RESEND_WEBHOOK_SECRET,
    });
  } catch (error) {
    console.error("Inbound invoice webhook signature rejected", error);
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  if (event.type !== "email.received") return NextResponse.json({ accepted: true });

  const data = event.data;
  const resend = new Resend(process.env.RESEND_API_KEY!);
  const recipients = Array.isArray(data.to) ? data.to.map((value: string) => value.toLowerCase()) : [];
  const { data: routes, error: routeError } = await serviceSupabase
    .from("inbound_invoice_routes")
    .select("organisation_id,site_id,email_address")
    .eq("active", true)
    .in("email_address", recipients);
  if (routeError) throw routeError;
  const route = routes?.[0];
  if (!route) return NextResponse.json({ accepted: true, ignored: "Unknown inbound address" });
  if (routes?.some((other) => other.organisation_id !== route.organisation_id || other.site_id !== route.site_id)) {
    console.warn("Inbound invoice rejected: ambiguous restaurant routing");
    return NextResponse.json({ accepted: true, ignored: "Ambiguous inbound restaurant" });
  }

  const { data: existing } = await serviceSupabase
    .from("inbound_invoice_emails")
    .select("id,status,organisation_id,site_id")
    .eq("resend_email_id", data.email_id)
    .maybeSingle();
  if (existing && (existing.organisation_id !== route.organisation_id || existing.site_id !== route.site_id)) {
    console.warn("Inbound invoice rejected: original restaurant differs");
    return NextResponse.json({ accepted: true, ignored: "Inbound route mismatch" });
  }
  if (existing && !["failed", "received"].includes(existing.status)) {
    return NextResponse.json({ accepted: true, duplicate: true });
  }

  const emailPayload = {
    organisation_id: route.organisation_id,
    site_id: route.site_id,
    resend_email_id: data.email_id,
    message_id: data.message_id || null,
    sender: data.from,
    recipients,
    subject: data.subject || null,
    status: "processing",
    error_message: null,
    received_at: data.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: emailRow, error: emailError } = await serviceSupabase
    .from("inbound_invoice_emails")
    .upsert(emailPayload, { onConflict: "resend_email_id" })
    .select("id")
    .single();
  if (emailError || !emailRow) throw emailError || new Error("Could not queue inbound email");

  const attachments = (Array.isArray(data.attachments) ? data.attachments : []).filter((item: any) => supportedTypes.has(item.content_type));
  if (!attachments.length) {
    await serviceSupabase.from("inbound_invoice_emails").update({
      status: "ignored",
      error_message: "No supported PDF or image attachment",
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", emailRow.id);
    return NextResponse.json({ accepted: true, ignored: "No invoice attachment" });
  }

  if (attachments.length > maxAttachmentsPerEmail) {
    await serviceSupabase.from("inbound_invoice_emails").update({
      status: "needs_review",
      error_message: "Too many invoice attachments; resend in smaller batches (maximum 10)",
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", emailRow.id);
    return NextResponse.json({ accepted: true, ignored: "Attachment count exceeds limit" });
  }

  let saved = 0;
  let duplicates = 0;
  let failed = 0;
  const failures: string[] = [];

  for (const attachment of attachments) {
    let storagePath = "";
    let jobId = "";
    try {
      const result = await resend.emails.receiving.attachments.get({ emailId: data.email_id, id: attachment.id });
      if (result.error || !result.data?.download_url) throw new Error(result.error?.message || "Could not download attachment");
      if (Number(result.data.size) > maxAttachmentBytes) throw new Error("Invoice attachment exceeds 15 MB");
      const download = await fetch(result.data.download_url, { signal: AbortSignal.timeout(30_000) });
      if (!download.ok) throw new Error(`Attachment download failed (${download.status})`);
      const bytes = await readBoundedAttachment(download);
      if (!matchesAttachmentType(bytes, attachment.content_type)) throw new Error("Invoice attachment content does not match its declared file type");
      const fileName = safeFileName(attachment.filename || `invoice-${attachment.id}`);
      storagePath = `${route.organisation_id}/email/${data.email_id}/${attachment.id}-${fileName}`;

      const { error: uploadError } = await serviceSupabase.storage
        .from("invoice-files")
        .upload(storagePath, bytes, { contentType: attachment.content_type, upsert: true });
      if (uploadError) throw uploadError;

      const job = await createInvoiceExtractionJob({
        organisationId: route.organisation_id,
        siteId: route.site_id,
        sourceType: "email",
        sourceRef: `${data.email_id}:${attachment.id}`,
        files: [{ fileName, fileType: attachment.content_type, filePath: storagePath }],
      });
      jobId = job.id;

      await serviceSupabase.from("inbound_invoice_attachments").upsert({
        inbound_email_id: emailRow.id,
        resend_attachment_id: attachment.id,
        extraction_job_id: job.id,
        invoice_id: null,
        file_name: fileName,
        content_type: attachment.content_type,
        size_bytes: result.data.size || bytes.length,
        storage_path: storagePath,
        status: "stored",
        error_message: null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "inbound_email_id,resend_attachment_id" });

      const extraction = await runInvoiceExtractionJob(job.id, {
        organisationId: route.organisation_id,
        siteId: route.site_id,
      });

      let attachmentSaved = 0;
      let attachmentDuplicates = 0;
      let firstInvoiceId: string | null = null;
      for (const invoice of extraction.invoices) {
        const outcome = await saveForReview(invoice, {
          organisationId: route.organisation_id,
          siteId: route.site_id,
          fileName,
          filePath: storagePath,
        });
        firstInvoiceId ||= outcome.invoiceId || null;
        if (outcome.duplicate) {
          duplicates += 1;
          attachmentDuplicates += 1;
        } else {
          saved += 1;
          attachmentSaved += 1;
        }
      }

      await markInvoiceExtractionJobSaved(job.id);
      await serviceSupabase.from("inbound_invoice_attachments").update({
        invoice_id: firstInvoiceId,
        status: attachmentSaved > 0 ? "extracted" : attachmentDuplicates > 0 ? "duplicate" : "stored",
        error_message: null,
        updated_at: new Date().toISOString(),
      }).eq("inbound_email_id", emailRow.id).eq("resend_attachment_id", attachment.id);
    } catch (error) {
      failed += 1;
      const message = extractionErrorMessage(error);
      failures.push(message);
      console.error("Inbound invoice attachment processing failed", error);
      await serviceSupabase.from("inbound_invoice_attachments").upsert({
        inbound_email_id: emailRow.id,
        resend_attachment_id: attachment.id,
        extraction_job_id: jobId || null,
        file_name: safeFileName(attachment.filename || `invoice-${attachment.id}`),
        content_type: attachment.content_type,
        storage_path: storagePath || null,
        status: "failed",
        error_message: message,
        updated_at: new Date().toISOString(),
      }, { onConflict: "inbound_email_id,resend_attachment_id" });
    }
  }

  const finalStatus = saved > 0 ? "needs_review" : failed > 0 ? "failed" : "duplicate";
  await serviceSupabase.from("inbound_invoice_emails").update({
    status: finalStatus,
    error_message: failures.length ? failures.join(" | ").slice(0, 2000) : null,
    processed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", emailRow.id);

  // Return 202 even when extraction is temporarily unavailable: the attachment is
  // already stored in our durable retry queue, so Resend does not need to redeliver it.
  return NextResponse.json({ accepted: true, saved, duplicates, failed, queuedForRetry: failed }, { status: failed ? 202 : 200 });
}
