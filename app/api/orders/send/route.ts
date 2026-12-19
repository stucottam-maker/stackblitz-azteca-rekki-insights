import { NextResponse } from "next/server";
import { Resend } from "resend";
import { createHash } from "node:crypto";

import type { OrganisationSettings, PurchaseOrder } from "../../../lib/purchasing";
import { authErrorResponse, requireOrganisation, serviceSupabase } from "../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OrderLocale = {
  locale: "en-GB" | "es-MX";
  currency: "GBP" | "MXN";
  spanish: boolean;
};

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function orderLocale(organisationName: string): OrderLocale {
  const spanish = organisationName.trim().toLowerCase() === "benditos mexicali";
  return spanish
    ? { locale: "es-MX", currency: "MXN", spanish: true }
    : { locale: "en-GB", currency: "GBP", spanish: false };
}

function money(value: number, config: OrderLocale) {
  return new Intl.NumberFormat(config.locale, {
    style: "currency",
    currency: config.currency,
  }).format(value);
}

function pdfEscape(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildSimplePurchaseOrderPdf(
  order: PurchaseOrder,
  organisationName: string,
  config: OrderLocale
) {
  const rawLines = config.spanish
    ? [
        "KOMMEE - ORDEN DE COMPRA",
        "",
        `De: ${organisationName}`,
        `OC: ${order.id}`,
        `Proveedor: ${order.supplier}`,
        `Creada: ${new Date(order.createdAt).toLocaleString(config.locale)}`,
        "",
        "ARTICULO                                  CANT.     PRECIO EST.",
        ...order.lines.map((line) => {
          const name = (line.supplierProduct || line.ingredient).slice(0, 40).padEnd(40, " ");
          const qty = `${line.orderQty} ${line.orderUnit}`.slice(0, 10).padEnd(10, " ");
          const price = line.unitPrice === null ? "-" : money(line.orderQty * line.unitPrice, config);
          return `${name} ${qty} ${price}`;
        }),
        "",
        `Total estimado: ${money(order.estimatedTotal, config)}`,
        order.notes ? `Notas: ${order.notes}` : "",
      ]
    : [
        "KOMMEE - PURCHASE ORDER",
        "",
        `From: ${organisationName}`,
        `PO: ${order.id}`,
        `Supplier: ${order.supplier}`,
        `Created: ${new Date(order.createdAt).toLocaleString(config.locale)}`,
        "",
        "ITEM                                      QTY       EST. PRICE",
        ...order.lines.map((line) => {
          const name = (line.supplierProduct || line.ingredient).slice(0, 40).padEnd(40, " ");
          const qty = `${line.orderQty} ${line.orderUnit}`.slice(0, 10).padEnd(10, " ");
          const price = line.unitPrice === null ? "-" : money(line.orderQty * line.unitPrice, config);
          return `${name} ${qty} ${price}`;
        }),
        "",
        `Estimated total: ${money(order.estimatedTotal, config)}`,
        order.notes ? `Notes: ${order.notes}` : "",
      ];

  const content = rawLines
    .filter((line) => line !== undefined)
    .flatMap((line) => {
      const text = String(line);
      if (text.length <= 88) return [text];
      const pieces: string[] = [];
      for (let i = 0; i < text.length; i += 88) pieces.push(text.slice(i, i + 88));
      return pieces;
    })
    .slice(0, 55)
    .map((line, index) => `BT /F1 ${index === 0 ? 13 : 9} Tf 50 ${790 - index * 13} Td (${pdfEscape(line)}) Tj ET`)
    .join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(content, "utf8")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets[index + 1] = Buffer.byteLength(pdf, "utf8");
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

function orderHtml(order: PurchaseOrder, organisationName: string, config: OrderLocale) {
  const rows = order.lines.map((line) => {
    const lineTotal = line.unitPrice === null ? "—" : money(line.orderQty * line.unitPrice, config);
    return `<tr><td style="padding:9px 8px;border-bottom:1px solid #e5e7eb">${escapeHtml(line.supplierProduct || line.ingredient)}</td><td style="padding:9px 8px;border-bottom:1px solid #e5e7eb">${escapeHtml(`${line.orderQty} ${line.orderUnit}`)}</td><td style="padding:9px 8px;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(lineTotal)}</td></tr>`;
  }).join("");

  if (config.spanish) {
    return `<div style="font-family:Arial,sans-serif;color:#172033;max-width:720px">
      <h2 style="margin:0 0 4px">Orden de compra ${escapeHtml(order.id)}</h2>
      <p style="margin:0 0 20px;color:#64748b">${escapeHtml(organisationName)} → ${escapeHtml(order.supplier)}</p>
      <table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left;padding:8px">Artículo</th><th style="text-align:left;padding:8px">Cantidad</th><th style="text-align:right;padding:8px">Total est.</th></tr></thead><tbody>${rows}</tbody></table>
      <p style="font-size:18px;font-weight:700;text-align:right;margin:18px 0">Total estimado: ${escapeHtml(money(order.estimatedTotal, config))}</p>
      ${order.notes ? `<div style="padding:12px;background:#f8fafc;border-radius:8px"><strong>Notas de entrega</strong><br>${escapeHtml(order.notes)}</div>` : ""}
      <p style="margin-top:22px;color:#64748b;font-size:12px">Enviado desde Kommee.</p>
    </div>`;
  }

  return `<div style="font-family:Arial,sans-serif;color:#172033;max-width:720px">
    <h2 style="margin:0 0 4px">Purchase order ${escapeHtml(order.id)}</h2>
    <p style="margin:0 0 20px;color:#64748b">${escapeHtml(organisationName)} → ${escapeHtml(order.supplier)}</p>
    <table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left;padding:8px">Item</th><th style="text-align:left;padding:8px">Quantity</th><th style="text-align:right;padding:8px">Est. line total</th></tr></thead><tbody>${rows}</tbody></table>
    <p style="font-size:18px;font-weight:700;text-align:right;margin:18px 0">Estimated total: ${escapeHtml(money(order.estimatedTotal, config))}</p>
    ${order.notes ? `<div style="padding:12px;background:#f8fafc;border-radius:8px"><strong>Delivery notes</strong><br>${escapeHtml(order.notes)}</div>` : ""}
    <p style="margin-top:22px;color:#64748b;font-size:12px">Sent from Kommee.</p>
  </div>`;
}

export async function POST(request: Request) {
  try {
    const { organisationId, siteId, user, role } = await requireOrganisation(request);
    // Purchasing is a privileged action; an ordinary member/viewer must never
    // be able to dispatch an order simply by calling this endpoint.
    const organisationAdmin = role === "owner" || role === "admin";
    let siteRole: string | undefined;
    if (!organisationAdmin) {
      const { data: assignment, error: assignmentError } = await serviceSupabase
        .from("site_memberships")
        .select("role")
        .eq("site_id", siteId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (assignmentError) throw assignmentError;
      siteRole = assignment?.role;
      if (siteRole !== "manager" && siteRole !== "chef") {
        return NextResponse.json({ error: "Your role does not permit sending purchase orders." }, { status: 403 });
      }
    }
    const body = await request.json();
    const order = body.order as PurchaseOrder;
    const settings = (body.settings ?? {}) as Partial<OrganisationSettings>;
    const suppliedEmail = String(body.supplierEmail || "").trim();
    const testMode = body.testMode === true;
    if (testMode && (!user.email || user.email.toLowerCase() !== 'stucottam@gmail.com')) {
      return NextResponse.json({ error: 'Test sending is restricted to the authorised test inbox.' }, { status: 403 });
    }

    const { data: organisation } = await serviceSupabase
      .from("organisations")
      .select("name")
      .eq("id", organisationId)
      .maybeSingle();
    const organisationName = String(organisation?.name || "Kommee");
    const config = orderLocale(organisationName);

    // Client order payload is untrusted. Reject malformed quantities, mixed
    // suppliers, invalid totals and header/filename characters before email.
    const validString = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
    const validNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value);
    const lineValid = (line: PurchaseOrder["lines"][number]) => Boolean(line &&
      validString(line.supplierProduct || line.ingredient, 500) &&
      validString(line.orderUnit, 100) &&
      validString(line.supplier, 500) && line.supplier.trim().toLowerCase() === order.supplier.trim().toLowerCase() &&
      validNumber(line.orderQty) && line.orderQty > 0 &&
      (line.unitPrice === null || (validNumber(line.unitPrice) && line.unitPrice >= 0)));
    if (!order || !validString(order.id, 100) || !/^[A-Za-z0-9_-]+$/.test(order.id) ||
        !validString(order.supplier, 500) || !validString(order.createdAt, 100) || !Number.isFinite(Date.parse(order.createdAt)) ||
        !Array.isArray(order.lines) || !order.lines.length || order.lines.length > 1000 || !order.lines.every(lineValid) ||
        !validNumber(order.estimatedTotal) || order.estimatedTotal < 0 ||
        (order.notes !== undefined && (typeof order.notes !== "string" || order.notes.length > 10000))) {
      return NextResponse.json({ error: config.spanish ? "Orden de compra no válida." : "Invalid purchase order details. Review all lines before sending." }, { status: 400 });
    }
    const computedTotal = order.lines.reduce((sum, line) => sum + line.orderQty * (line.unitPrice ?? 0), 0);
    if (!Number.isFinite(computedTotal) || Math.abs(computedTotal - order.estimatedTotal) > 0.01) {
      return NextResponse.json({ error: config.spanish ? "El total no coincide con las líneas." : "Order total does not match its lines. Refresh the order before sending." }, { status: 400 });
    }
    if (!process.env.RESEND_API_KEY) {
      return NextResponse.json({
        error: config.spanish
          ? "El correo de pedidos aún no está configurado (falta RESEND_API_KEY)."
          : "Order email is not configured yet (missing RESEND_API_KEY).",
      }, { status: 503 });
    }

    const { data: suppliers, error: supplierError } = await serviceSupabase
      .from("suppliers")
      .select("id,name,email,whatsapp,order_method")
      .eq("organisation_id", organisationId)
      .ilike("name", order.supplier)
      .limit(5);
    if (supplierError) throw supplierError;

    const supplier = suppliers?.find((row) => row.name.toLowerCase() === order.supplier.toLowerCase());
    const registeredEmail = String(supplier?.email || "").trim().toLowerCase();
    if (!testMode && !organisationAdmin && siteRole !== "manager" &&
        (!registeredEmail || [suppliedEmail, order.supplierEmail, order.sentTo].some(value => value && String(value).trim().toLowerCase() !== registeredEmail))) {
      return NextResponse.json({ error: "Ask a manager to confirm the supplier email address before sending." }, { status: 403 });
    }
    const to = testMode ? 'stucottam@gmail.com' : suppliedEmail || supplier?.email || order.supplierEmail || order.sentTo || "";
    if (!to) {
      return NextResponse.json({
        error: config.spanish
          ? `Agrega un correo de pedidos para ${order.supplier} antes de enviar.`
          : `Add an order email for ${order.supplier} before sending.`,
        needsSupplierEmail: true,
      }, { status: 400 });
    }

    if (!testMode && (organisationAdmin || siteRole === "manager") && supplier?.id && suppliedEmail && suppliedEmail !== supplier.email) {
      const { error } = await serviceSupabase
        .from("suppliers")
        .update({ email: suppliedEmail, order_method: "Email", updated_at: new Date().toISOString() })
        .eq("id", supplier.id)
        .eq("organisation_id", organisationId);
      if (error) throw error;
    }

    const cc = testMode || (!organisationAdmin && siteRole !== "manager") ? [] : settings.sendInternalCopy === false
      ? []
      : Array.isArray(settings.internalOrderEmails)
        ? settings.internalOrderEmails.map((value) => String(value).trim()).filter(Boolean)
        : [];

    const resend = new Resend(process.env.RESEND_API_KEY);
    const from = process.env.ORDER_FROM_EMAIL || "Kommee <orders@kommee.co.uk>";
    const attachments = settings.attachPurchaseOrder === false
      ? undefined
      : [{ filename: `${order.id}.pdf`, content: buildSimplePurchaseOrderPdf(order, organisationName, config) }];

    // Prevent duplicate live sends when the same order is retried.
    const idempotencyKey = createHash("sha256")
      .update(JSON.stringify([organisationId, siteId, order.id]))
      .digest("hex");
    const { data, error } = await resend.emails.send({
      from,
      to: [to],
      cc: cc.length ? cc : undefined,
      replyTo: cc[0] || undefined,
      subject: testMode ? `[TEST ORDER - DO NOT FULFIL] Purchase Order ${order.id} - ${organisationName}` : config.spanish
        ? `Orden de compra ${order.id} - ${organisationName}`
        : `Purchase Order ${order.id} - ${organisationName}`,
      html: testMode ? `<div style="padding:16px;background:#fff3cd;color:#713f12;font-weight:bold">TEST ORDER - DO NOT FULFIL. No goods should be dispatched.</div>` + orderHtml(order, organisationName, config) : orderHtml(order, organisationName, config),
      attachments,
    }, testMode ? undefined : { idempotencyKey: `purchase-order/${idempotencyKey}` });

    if (error) throw new Error(error.message || "Resend could not send the purchase order.");
    if (!data?.id) throw new Error("Email acceptance could not be confirmed. Check delivery before retrying.");

    return NextResponse.json({
      sent: true,
      testMode,
      messageId: data.id,
      sentTo: to,
      copiedTo: cc,
      siteId,
      currency: config.currency,
      locale: config.locale,
    });
  } catch (error) {
    console.error("PURCHASE ORDER SEND FAILED", error);
    const response = authErrorResponse(error);
    const message = response.message.includes("domain")
      ? `${response.message} Verify the Kommee sending domain in Resend or set ORDER_FROM_EMAIL to a verified sender.`
      : response.message;
    return NextResponse.json({ error: message }, { status: response.status === 500 ? 503 : response.status });
  }
}
