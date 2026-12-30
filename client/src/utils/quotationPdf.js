const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fmtCurrency = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const DEFAULT_QUOTATION_TERMS = [
  'Prices quoted are valid until the specified validity date.',
  '40% advance payment is required to confirm the order and start production.',
  'Balance payment must be cleared after Quality Control (QC) approval and before dispatch.',
  'Minor natural wood grain and colour variations may occur in solid wood furniture.',
  'Estimated delivery timeline begins after order approval and advance verification.',
].join('\n');

export function computeQuotationTotals({
  items = [],
  discountPercent = 0,
  taxPercent = 18,
  deliveryCharges = 0,
  advancePercent = 40,
  fallbackOrderValue = 0,
}) {
  const itemSubtotal = items.reduce((sum, it) => {
    const qty = Math.max(Number(it.quantity) || 0, 0);
    const price = Math.max(Number(it.unitPrice) || 0, 0);
    return sum + qty * price;
  }, 0);

  const subtotal = Math.round((itemSubtotal > 0 ? itemSubtotal : Number(fallbackOrderValue) || 0) * 100) / 100;
  const discPct = Math.min(Math.max(Number(discountPercent) || 0, 0), 100);
  const discountAmount = Math.round(((subtotal * discPct) / 100) * 100) / 100;
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const gstPct = Math.min(Math.max(Number(taxPercent) || 0, 0), 100);
  const taxAmount = Math.round(((taxableAmount * gstPct) / 100) * 100) / 100;
  const delCharges = Math.max(Number(deliveryCharges) || 0, 0);
  const grandTotal = Math.round((taxableAmount + taxAmount + delCharges) * 100) / 100;
  const advPct = Math.min(Math.max(Number(advancePercent) || 40, 1), 100);
  const advanceAmount = Math.round(((grandTotal * advPct) / 100) * 100) / 100;
  const balanceAmount = Math.max(Math.round((grandTotal - advanceAmount) * 100) / 100, 0);

  return {
    usedItemPricing: itemSubtotal > 0,
    subtotal,
    discountPercent: discPct,
    discountAmount,
    taxableAmount,
    taxPercent: gstPct,
    taxAmount,
    deliveryCharges: delCharges,
    grandTotal,
    advancePercent: advPct,
    advanceAmount,
    balanceAmount,
  };
}

export function openQuotationPdf({
  quotationNumber,
  orderId,
  issuedAt,
  validUntil,
  customer = {},
  deliveryAddress = '',
  requiredDeliveryDate,
  items = [],
  discountPercent = 0,
  taxPercent = 18,
  deliveryCharges = 0,
  advancePercent = 40,
  fallbackOrderValue = 0,
  terms = DEFAULT_QUOTATION_TERMS,
  preparedBy = 'Sales Executive',
}) {
  const totals = computeQuotationTotals({
    items,
    discountPercent,
    taxPercent,
    deliveryCharges,
    advancePercent,
    fallbackOrderValue,
  });

  const qtnNo =
    quotationNumber ||
    (orderId ? orderId.replace(/^ORD-/, 'QTN-') : `QTN-${new Date().getFullYear()}-DRAFT`);

  const issuedDate = issuedAt || new Date();
  const validDate =
    validUntil || new Date(new Date(issuedDate).getTime() + 15 * 86400000);

  const itemRows = items.length
    ? items
        .map((it, idx) => {
          const qty = Math.max(Number(it.quantity) || 1, 1);
          const unitPrice = Math.max(Number(it.unitPrice) || 0, 0);
          const lineTotal = qty * unitPrice;
          const mat =
            it.material === 'Other' && it.materialOther
              ? it.materialOther
              : it.material || '';
          const specs = [mat, it.finishType, it.colour].filter(Boolean).join(' • ');
          const dims =
            it.length && it.width && it.height
              ? `${it.length} × ${it.width} × ${it.height} ${it.unit || ''}`
              : '—';

          return `
      <tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <strong>${escapeHtml(it.name || it.category || 'Custom Furniture')}</strong>
          ${it.category ? `<span class="tag">${escapeHtml(it.category)}</span>` : ''}
          ${specs ? `<div class="muted">${escapeHtml(specs)}</div>` : ''}
          ${it.specifications ? `<div class="muted">${escapeHtml(it.specifications)}</div>` : ''}
        </td>
        <td class="nowrap">${escapeHtml(dims)}</td>
        <td class="num">${escapeHtml(qty)}</td>
        <td class="num">${totals.usedItemPricing ? escapeHtml(fmtCurrency(unitPrice)) : '—'}</td>
        <td class="num"><strong>${totals.usedItemPricing ? escapeHtml(fmtCurrency(lineTotal)) : 'Included'}</strong></td>
      </tr>`;
        })
        .join('')
    : `<tr><td colspan="6" style="text-align:center;color:#64748b;">No furniture items added yet.</td></tr>`;

  const termLines = (terms || DEFAULT_QUOTATION_TERMS)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<li>${escapeHtml(l)}</li>`)
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Price Quotation - ${escapeHtml(qtnNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 28px; background: #f1f5f9; }
    .toolbar { max-width: 820px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #15803d; color: #fff; border: none; border-radius: 8px; padding: 9px 18px; font-weight: 700; font-size: 12px; cursor: pointer; }
    .btn-outline { background: #fff; color: #0f2942; border: 1px solid #cbd5e1; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 32px 36px; box-shadow: 0 8px 30px rgba(15,41,66,0.08); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #15803d; padding-bottom: 16px; }
    .brand h1 { margin: 0; font-size: 22px; color: #0f2942; }
    .brand p { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .qtn-meta { text-align: right; }
    .qtn-type { font-size: 11px; font-weight: 800; letter-spacing: 0.1em; color: #15803d; text-transform: uppercase; }
    .qtn-no { font-size: 18px; font-weight: 800; color: #0f2942; margin: 2px 0; }
    .qtn-date { font-size: 11px; color: #64748b; margin-top: 2px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 18px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 12px; line-height: 1.5; }
    .box h3 { margin: 0 0 6px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
    .box p { margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
    th { text-align: left; background: #0f2942; color: #fff; padding: 9px 10px; font-size: 11px; font-weight: 700; }
    td { border-bottom: 1px solid #e2e8f0; padding: 10px; vertical-align: top; }
    .idx { width: 32px; color: #64748b; }
    .num { text-align: right; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .tag { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: #ecfdf5; color: #15803d; font-size: 10px; font-weight: 600; border: 1px solid #bbf7d0; }
    .muted { color: #64748b; font-size: 11px; margin-top: 2px; }
    .summary-grid { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 20px; margin-top: 20px; align-items: start; }
    .terms { font-size: 11px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; }
    .terms h3 { margin: 0 0 6px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #0f2942; }
    .terms ol { margin: 0; padding-left: 16px; line-height: 1.6; }
    .totals { border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; font-size: 12px; }
    .totals .row { display: flex; justify-content: space-between; padding: 8px 12px; border-bottom: 1px solid #e2e8f0; }
    .totals .row.grand { background: #0f2942; color: #fff; font-weight: 800; font-size: 14px; border-bottom: none; }
    .totals .row.adv { background: #ecfdf5; color: #065f46; font-weight: 700; font-size: 12px; }
    .totals .row.bal { background: #f8fafc; color: #334155; font-size: 11px; border-bottom: none; }
    .sign-row { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 34px; font-size: 11px; color: #475569; }
    .sign-box { border-top: 1px solid #94a3b8; padding-top: 6px; text-align: center; }
    .footer { margin-top: 22px; text-align: center; font-size: 10px; color: #94a3b8; }
    @media print {
      body { padding: 0; background: #fff; }
      .toolbar { display: none; }
      .sheet { border: none; border-radius: 0; box-shadow: none; padding: 10px 14px; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn btn-outline" onclick="window.close()">Close</button>
    <button class="btn" onclick="window.print()">Download / Print PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <h1>WoodCraft Furniture Manufacturing</h1>
        <p>Custom Furniture Order &amp; Production Management System</p>
        <p>Sales Department • Client Price Quotation</p>
      </div>
      <div class="qtn-meta">
        <div class="qtn-type">Product Price Quotation</div>
        <div class="qtn-no">${escapeHtml(qtnNo)}</div>
        <div class="qtn-date">Issued: <strong>${escapeHtml(fmtDate(issuedDate))}</strong></div>
        <div class="qtn-date">Valid Until: <strong>${escapeHtml(fmtDate(validDate))}</strong></div>
        ${orderId ? `<div class="qtn-date">Ref Order: <strong>${escapeHtml(orderId)}</strong></div>` : ''}
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>Prepared For (Client)</h3>
        <p><strong>${escapeHtml(customer.name || '—')}</strong></p>
        ${customer.mobile ? `<p>Mobile: ${escapeHtml(customer.mobile)}</p>` : ''}
        ${customer.email ? `<p>Email: ${escapeHtml(customer.email)}</p>` : ''}
        <p>${escapeHtml(
          [customer.address, customer.city, customer.state, customer.pinCode]
            .filter(Boolean)
            .join(', ') || '—'
        )}</p>
      </div>
      <div class="box">
        <h3>Delivery Details</h3>
        <p>${escapeHtml(deliveryAddress || 'Same as client address')}</p>
        <p style="margin-top:6px;"><strong>Expected Delivery Date:</strong> ${escapeHtml(fmtDate(requiredDeliveryDate))}</p>
        <p><strong>Prepared By:</strong> ${escapeHtml(preparedBy)}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="idx">#</th>
          <th>Furniture Description &amp; Specs</th>
          <th>Dimensions</th>
          <th class="num">Qty</th>
          <th class="num">Unit Price</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="summary-grid">
      <div class="terms">
        <h3>Terms &amp; Conditions</h3>
        <ol>${termLines}</ol>
      </div>
      <div class="totals">
        <div class="row"><span>Subtotal</span><strong>${escapeHtml(fmtCurrency(totals.subtotal))}</strong></div>
        ${
          totals.discountPercent > 0
            ? `<div class="row"><span>Discount (${escapeHtml(totals.discountPercent)}%)</span><span>- ${escapeHtml(fmtCurrency(totals.discountAmount))}</span></div>`
            : ''
        }
        <div class="row"><span>GST / Tax (${escapeHtml(totals.taxPercent)}%)</span><span>${escapeHtml(fmtCurrency(totals.taxAmount))}</span></div>
        ${
          totals.deliveryCharges > 0
            ? `<div class="row"><span>Delivery &amp; Installation</span><span>${escapeHtml(fmtCurrency(totals.deliveryCharges))}</span></div>`
            : ''
        }
        <div class="row grand"><span>Grand Total</span><span>${escapeHtml(fmtCurrency(totals.grandTotal))}</span></div>
        <div class="row adv"><span>Advance Required (${escapeHtml(totals.advancePercent)}%)</span><span>${escapeHtml(fmtCurrency(totals.advanceAmount))}</span></div>
        <div class="row bal"><span>Balance After QC Approval</span><span>${escapeHtml(fmtCurrency(totals.balanceAmount))}</span></div>
      </div>
    </div>

    <div class="sign-row">
      <div class="sign-box">Authorized WoodCraft Representative<br/>(${escapeHtml(preparedBy)})</div>
      <div class="sign-box">Client Acceptance Signature<br/>(${escapeHtml(customer.name || 'Client')})</div>
    </div>

    <div class="footer">
      This is a computer-generated price quotation from WoodCraft Furniture Manufacturing. Click "Download / Print PDF" and choose "Save as PDF".
    </div>
  </div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=900,height=920');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
  return Boolean(w);
}
