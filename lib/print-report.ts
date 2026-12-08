/**
 * Generates and opens a self-contained print-ready HTML report
 * for exam results in a new browser tab.
 */

export interface PrintResult {
  id: string;
  student_name: string;
  student_username: string | null;
  score: number;
  total_points: number;
  submitted_at: string;
  sections: { name: string } | null;
  exams: { title: string } | null;
}

export interface PrintOptions {
  results: PrintResult[];
  sectionName: string | null; // null = all sections
  siteTitle: string;
}

export function printReport({ results, sectionName, siteTitle }: PrintOptions) {
  if (results.length === 0) return;

  // Sort by score descending for the printed report
  const sorted = [...results].sort((a, b) => {
    const aPct = a.score / a.total_points;
    const bPct = b.score / b.total_points;
    return bPct - aPct;
  });

  const examTitle = sorted[0].exams?.title ?? '—';
  const total = sorted.length;
  const passed = sorted.filter((r) => r.score / r.total_points >= 0.75).length;
  const failed = total - passed;
  const avg = (sorted.reduce((s, r) => s + (r.score / r.total_points) * 100, 0) / total).toFixed(1);
  const highest = Math.round((sorted[0].score / sorted[0].total_points) * 100);
  const lowest = Math.round((sorted[sorted.length - 1].score / sorted[sorted.length - 1].total_points) * 100);

  const now = new Date().toLocaleString('en-PH', {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  const rows = sorted.map((r, i) => {
    const pct = Math.round((r.score / r.total_points) * 100);
    const passed = pct >= 75;
    return `
      <tr class="${i % 2 === 0 ? 'even' : 'odd'}">
        <td class="rank">${i + 1}</td>
        <td class="name">${esc(r.student_name)}</td>
        <td class="username">${esc(r.student_username ?? '—')}</td>
        <td class="section">${esc(r.sections?.name ?? '—')}</td>
        <td class="score">${r.score} / ${r.total_points}</td>
        <td class="pct ${passed ? 'pass' : 'fail'}">${pct}%</td>
        <td class="status ${passed ? 'pass' : 'fail'}">${passed ? 'PASSED' : 'FAILED'}</td>
        <td class="date">${new Date(r.submitted_at).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
      </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${esc(examTitle)} — ${esc(sectionName ?? 'All Sections')}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 11pt;
    color: #111;
    background: #fff;
    padding: 24px 32px;
  }

  /* ── Header ── */
  .header {
    border-bottom: 2.5px solid #1d4ed8;
    padding-bottom: 14px;
    margin-bottom: 20px;
  }
  .header .institution { font-size: 10pt; color: #555; margin-bottom: 2px; }
  .header h1 { font-size: 17pt; font-weight: 700; color: #1d4ed8; line-height: 1.2; }
  .header .sub {
    display: flex; gap: 24px; margin-top: 6px; font-size: 9.5pt; color: #444;
  }
  .header .sub span { display: flex; align-items: center; gap: 4px; }
  .header .sub strong { color: #111; }

  /* ── Summary cards ── */
  .summary {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 10px;
    margin-bottom: 22px;
  }
  .card {
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 10px 12px;
    text-align: center;
  }
  .card .val { font-size: 18pt; font-weight: 700; color: #111; line-height: 1; }
  .card .lbl { font-size: 8pt; color: #666; margin-top: 3px; text-transform: uppercase; letter-spacing: .04em; }
  .card.pass .val { color: #16a34a; }
  .card.fail .val { color: #dc2626; }
  .card.avg  .val { color: #1d4ed8; }

  /* ── Table ── */
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.5pt;
  }
  thead tr {
    background: #1d4ed8;
    color: #fff;
  }
  thead th {
    padding: 8px 10px;
    text-align: left;
    font-weight: 600;
    white-space: nowrap;
  }
  thead th.rank, thead th.score, thead th.pct, thead th.status { text-align: center; }

  tbody tr.even { background: #f8fafc; }
  tbody tr.odd  { background: #fff; }
  tbody tr:last-child td { border-bottom: 1px solid #e5e7eb; }

  td {
    padding: 7px 10px;
    border-top: 1px solid #e5e7eb;
    vertical-align: middle;
  }
  td.rank, td.score, td.pct, td.status { text-align: center; }
  td.name   { font-weight: 600; }
  td.username { color: #6b7280; font-size: 8.5pt; }
  td.date   { color: #6b7280; font-size: 8pt; white-space: nowrap; }

  td.pct.pass, td.status.pass { color: #16a34a; font-weight: 700; }
  td.pct.fail, td.status.fail { color: #dc2626; font-weight: 700; }

  /* ── Footer ── */
  .footer {
    margin-top: 20px;
    border-top: 1px solid #e5e7eb;
    padding-top: 10px;
    font-size: 8.5pt;
    color: #9ca3af;
    display: flex;
    justify-content: space-between;
  }

  /* ── Print specifics ── */
  @media print {
    body { padding: 0; }
    @page { margin: 15mm 12mm; size: A4 landscape; }
    .no-print { display: none !important; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; page-break-after: auto; }
    thead { display: table-header-group; }
  }

  /* ── Print button (screen only) ── */
  .print-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #1d4ed8;
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 8px 18px;
    font-size: 10pt;
    font-weight: 600;
    cursor: pointer;
    margin-bottom: 20px;
  }
  .print-btn:hover { background: #1e40af; }
</style>
</head>
<body>

<button class="print-btn no-print" onclick="window.print()">
  🖨 Print / Save as PDF
</button>

<div class="header">
  <div class="institution">${esc(siteTitle)}</div>
  <h1>${esc(examTitle)}</h1>
  <div class="sub">
    <span>Section: <strong>${esc(sectionName ?? 'All Sections')}</strong></span>
    <span>Generated: <strong>${now}</strong></span>
    <span>Total students: <strong>${total}</strong></span>
  </div>
</div>

<div class="summary">
  <div class="card"><div class="val">${total}</div><div class="lbl">Students</div></div>
  <div class="card avg"><div class="val">${avg}%</div><div class="lbl">Average</div></div>
  <div class="card pass"><div class="val">${passed}</div><div class="lbl">Passed</div></div>
  <div class="card fail"><div class="val">${failed}</div><div class="lbl">Failed</div></div>
  <div class="card"><div class="val">${highest}%</div><div class="lbl">Highest</div></div>
  <div class="card"><div class="val">${lowest}%</div><div class="lbl">Lowest</div></div>
</div>

<table>
  <thead>
    <tr>
      <th class="rank">#</th>
      <th>Full Name</th>
      <th>Username</th>
      <th>Section</th>
      <th class="score">Score</th>
      <th class="pct">%</th>
      <th class="status">Result</th>
      <th>Submitted</th>
    </tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>

<div class="footer">
  <span>${esc(siteTitle)} — Exam Record</span>
  <span>Printed on ${now}</span>
</div>

</body>
</html>`;

  const win = window.open('', '_blank');
  if (!win) {
    alert('Pop-up was blocked. Please allow pop-ups for this site and try again.');
    return;
  }
  win.document.write(html);
  win.document.close();
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
