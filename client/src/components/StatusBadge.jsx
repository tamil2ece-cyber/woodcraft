export default function StatusBadge({ status }) {
  const s = (status || '').toLowerCase();
  const displayLabel =
    status === 'Submitted'
      ? 'Pending Admin Approval (M02)'
      : status === 'Approved'
        ? 'Approved • Awaiting Accounts (M03)'
        : status || 'N/A';

  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (status === 'Approved') {
    cls = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (
    s.includes('approved') ||
    s.includes('verified') ||
    s.includes('available') ||
    s.includes('ready') ||
    s.includes('cleared') ||
    s.includes('completed') ||
    s.includes('installed') ||
    s.includes('delivered') ||
    s.includes('authorized')
  ) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (
    s.includes('production') ||
    s.includes('scheduled') ||
    s.includes('progress') ||
    s.includes('created') ||
    s.includes('delivery')
  ) {
    cls = 'bg-blue-50 text-blue-700 border-blue-200';
  } else if (
    s.includes('submitted') ||
    s.includes('review') ||
    s.includes('hold') ||
    s.includes('partial') ||
    s.includes('pending')
  ) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (s.includes('return') || s.includes('rework')) {
    cls = 'bg-purple-50 text-purple-700 border-purple-200';
  } else if (s.includes('reject') || s.includes('shortage') || s.includes('fail') || s.includes('blocked')) {
    cls = 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {displayLabel}
    </span>
  );
}
