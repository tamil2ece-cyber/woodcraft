import Counter from '../models/Counter.js';
import Order from '../models/Order.js';
import Job from '../models/Job.js';
import Payment from '../models/Payment.js';

async function getMaxExistingSequence(Model, fieldName, prefix) {
  const docs = await Model.find({ [fieldName]: new RegExp(`^${prefix}\\d+$`) })
    .select(fieldName)
    .lean();
  let maxSeq = 0;
  for (const doc of docs) {
    const val = doc[fieldName] || '';
    const num = parseInt(val.slice(prefix.length), 10);
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return maxSeq;
}

async function generateSequentialId(Model, fieldName, counterPrefix, idPrefix) {
  const year = new Date().getFullYear();
  const prefix = `${idPrefix}-${year}-`;
  const key = `${counterPrefix}-${year}`;

  // Ensure counter exists and is at least equal to the highest existing ID (handles seeded data safely)
  const existingCounter = await Counter.findOne({ key }).lean();
  if (!existingCounter) {
    const maxSeq = await getMaxExistingSequence(Model, fieldName, prefix);
    await Counter.findOneAndUpdate(
      { key },
      { $setOnInsert: { seq: maxSeq } },
      { upsert: true, new: true }
    );
  }

  // Atomic increment guarantees uniqueness under concurrent requests
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${prefix}${String(counter.seq).padStart(3, '0')}`;
}

export async function generateOrderId() {
  return generateSequentialId(Order, 'orderId', 'order', 'ORD');
}

export async function generateJobId() {
  return generateSequentialId(Job, 'jobId', 'job', 'JOB');
}

export async function generateInvoiceNumber() {
  return generateSequentialId(Payment, 'invoiceNumber', 'invoice', 'INV');
}

export async function generateReceiptNumber() {
  return generateSequentialId(Payment, 'receiptNumber', 'receipt', 'RECP');
}

export async function generateQuotationNumber() {
  return generateSequentialId(Order, 'quotation.quotationNumber', 'quotation', 'QTN');
}
