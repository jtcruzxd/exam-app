/**
 * Print helpers for the exam admin panel.
 *
 * Class record  → Legal portrait  (8.5 × 14 in)
 * Answer papers → Legal landscape (14 × 8.5 in), 3-column question grid
 *                 Designed to fit one page per student.
 *                 Very long exams (60+ questions) may spill to 2 pages.
 */

// ─────────────────────────────────────────────────────────────
// Shared types
// ─────────────────────────────────────────────────────────────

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

export interface BreakdownItem {
  number: number;
  questionId: string;
  questionText: string;
  questionType: string;
  choices: string[] | null;
  correctAnswer: string;
  studentAnswer: string;
  correct: boolean;
  points: number;
  earned: number;
}

export interface StudentPaperData {
  id: string;
  studentName: string;
  sectionName: string;
  examTitle: string;
  score: number;
  totalPoints: number;
  submittedAt: string;
  breakdown: BreakdownItem[];
}

// ─────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openWindow(html: string) {
  const win = window.open('', '_blank');
  if (!win) {
    alert('Pop-up was blocked. Please allow pop-ups for this site and try again.');
    return;
  }
  win.document.write(html);
  win.document.close();
}

const stamp = () =>
  new Date().toLocaleString('en-PH', {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

// ─────────────────────────────────────────────────────────────
// 1. CLASS RECORD  —  Legal portrait summary table
// ─────────────────────────────────────────────────────────────

export interface PrintOptions {
  results: PrintResult[];
  sectionName: string | null;
  siteTitle: string;
}

export function printReport({ results, sectionName, siteTitle }: PrintOptions) {
  if (results.length === 0) return;

  const sorted = [...results].sort((a, b) =>
    b.score / b.total_points - a.score / a.total_points
  );

  const examTitle = sorted[0].exams?.title ?? '—';
  const total     = sorted.length;
  const passed    = sorted.filter(r => r.score / r.total_points >= 0.75).length;
  const failed    = total - passed;
  const avg       = (sorted.reduce((s, r) => s + (r.score / r.total_points) * 100, 0) / total).toFixed(1);
  const highest   = Math.round((sorted[0].score / sorted[0].total_points) * 100);
  const lowest    = Math.round((sorted[sorted.length - 1].score / sorted[sorted.length - 1].total_points) * 100);
  const printedOn = stamp();

  const rows = sorted.map((r, i) => {
    const pct    = Math.round((r.score / r.total_points) * 100);
    const ok     = pct >= 75;
    const date   = new Date(r.submitted_at).toLocaleString('en-PH', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
    return `<tr class="${i % 2 === 0 ? 'even' : ''}">
      <td class="ctr">${i + 1}</td>
      <td class="bold">${esc(r.student_name)}</td>
      <td class="muted">${esc(r.student_username ?? '—')}</td>
      <td>${esc(r.sections?.name ?? '—')}</td>
      <td class="ctr">${r.score}/${r.total_points}</td>
      <td class="ctr ${ok ? 'pass' : 'fail'}">${pct}%</td>
      <td class="ctr ${ok ? 'pass' : 'fail'}">${ok ? 'PASSED' : 'FAILED'}</td>
      <td class="muted small">${date}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>${esc(examTitle)} — ${esc(sectionName ?? 'All Sections')}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:9.5pt;color:#111;background:#fff;padding:18px 22px}
.hdr{border-bottom:2.5px solid #1d4ed8;padding-bottom:10px;margin-bottom:14px}
.hdr .inst{font-size:8.5pt;color:#555}
.hdr h1{font-size:14pt;font-weight:700;color:#1d4ed8;line-height:1.2}
.hdr .meta{display:flex;gap:20px;margin-top:5px;font-size:8.5pt;color:#444}
.hdr .meta strong{color:#111}
.cards{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:16px}
.card{border:1px solid #e5e7eb;border-radius:6px;padding:7px 10px;text-align:center}
.card .v{font-size:15pt;font-weight:700;line-height:1}
.card .l{font-size:7pt;color:#666;margin-top:2px;text-transform:uppercase;letter-spacing:.04em}
.pass .v{color:#16a34a} .fail .v{color:#dc2626} .avg .v{color:#1d4ed8}
table{width:100%;border-collapse:collapse;font-size:8.5pt}
thead tr{background:#1d4ed8;color:#fff}
thead th{padding:6px 8px;text-align:left;font-weight:600;white-space:nowrap}
.ctr{text-align:center}
tbody tr.even{background:#f8fafc}
td{padding:5px 8px;border-top:1px solid #e5e7eb;vertical-align:middle}
.bold{font-weight:600} .muted{color:#6b7280} .small{font-size:7.5pt}
td.pass{color:#16a34a;font-weight:700} td.fail{color:#dc2626;font-weight:700}
.ftr{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:8px;font-size:7.5pt;color:#9ca3af;display:flex;justify-content:space-between}
@media print{
  body{padding:0}
  @page{margin:12mm 10mm;size:8.5in 14in portrait}
  .no-print{display:none!important}
  table{page-break-inside:auto}
  tr{page-break-inside:avoid}
  thead{display:table-header-group}
}
.pbtn{display:inline-flex;align-items:center;gap:5px;background:#1d4ed8;color:#fff;border:none;border-radius:7px;padding:7px 16px;font-size:9.5pt;font-weight:600;cursor:pointer;margin-bottom:16px}
.pbtn:hover{background:#1e40af}
</style></head><body>
<button class="pbtn no-print" onclick="window.print()">🖨 Print / Save as PDF</button>
<div class="hdr">
  <div class="inst">${esc(siteTitle)}</div>
  <h1>${esc(examTitle)}</h1>
  <div class="meta">
    <span>Section: <strong>${esc(sectionName ?? 'All Sections')}</strong></span>
    <span>Generated: <strong>${printedOn}</strong></span>
    <span>Total students: <strong>${total}</strong></span>
  </div>
</div>
<div class="cards">
  <div class="card"><div class="v">${total}</div><div class="l">Students</div></div>
  <div class="card avg"><div class="v">${avg}%</div><div class="l">Average</div></div>
  <div class="card pass"><div class="v">${passed}</div><div class="l">Passed</div></div>
  <div class="card fail"><div class="v">${failed}</div><div class="l">Failed</div></div>
  <div class="card"><div class="v">${highest}%</div><div class="l">Highest</div></div>
  <div class="card"><div class="v">${lowest}%</div><div class="l">Lowest</div></div>
</div>
<table>
  <thead><tr>
    <th class="ctr">#</th><th>Full Name</th><th>Username</th>
    <th>Section</th><th class="ctr">Score</th>
    <th class="ctr">%</th><th class="ctr">Result</th><th>Submitted</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="ftr">
  <span>${esc(siteTitle)} — Exam Record</span>
  <span>Printed on ${printedOn}</span>
</div>
</body></html>`;

  openWindow(html);
}

// ─────────────────────────────────────────────────────────────
// 2. INDIVIDUAL ANSWER PAPER
//    Layout: Legal landscape (14 × 8.5 in), 3-column question grid
//    Target: 1 page per student for exams up to ~65 questions
// ─────────────────────────────────────────────────────────────

/** CSS shared by single-paper and all-papers documents. */
const PAPER_CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:7pt;color:#111;background:#fff;padding:5mm}

/* ── header row ── */
.hdr{border-bottom:1.5px solid #1d4ed8;padding-bottom:4px;margin-bottom:5px;
     display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.hdr-left .inst{font-size:6pt;color:#555}
.hdr-left h1{font-size:9pt;font-weight:700;color:#1d4ed8;white-space:nowrap;line-height:1.2}
.hdr-right{display:flex;gap:3px;flex-shrink:0}
.mbox{border:1px solid #d1d5db;border-radius:3px;padding:2px 6px;min-width:80px}
.ml{font-size:5.5pt;color:#888;text-transform:uppercase;letter-spacing:.04em}
.mv{font-size:7pt;font-weight:700;color:#111;margin-top:1px;white-space:nowrap}
/* score box reuses .mbox but coloured */
.sbox{border-radius:3px;padding:3px 8px;color:#fff;min-width:100px}
.sbox .ml{color:rgba(255,255,255,.75)}
.sbox .sc{font-size:10pt;font-weight:800;line-height:1;color:#fff}
.sbox .inf{font-size:6pt;color:rgba(255,255,255,.85);margin-top:1px}
.bpass{background:#16a34a} .bfail{background:#dc2626}

/* ── 3-column question grid ── */
.qgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px 4px;align-items:start}

/* ── single question card ── */
.q{border:1px solid #e5e7eb;border-radius:3px;padding:2px 4px;break-inside:avoid;page-break-inside:avoid}
.q-ok{border-left:3px solid #16a34a}
.q-err{border-left:3px solid #dc2626}

/* question header row */
.qh{display:flex;align-items:center;gap:3px;margin-bottom:2px}
.qn{background:#1d4ed8;color:#fff;font-size:5.5pt;font-weight:700;
    width:13px;height:13px;border-radius:50%;
    display:flex;align-items:center;justify-content:center;flex-shrink:0}
.qt{font-size:5pt;color:#6b7280;background:#f3f4f6;border-radius:2px;padding:0 3px}
.qp{font-size:5.5pt;margin-left:auto;white-space:nowrap}
.pt-ok{color:#16a34a;font-weight:700} .pt-err{color:#dc2626;font-weight:700}
.qv{font-size:5.5pt;font-weight:700;white-space:nowrap}
.v-ok{color:#16a34a} .v-err{color:#dc2626}

/* question text */
.qtxt{font-size:6.5pt;font-weight:600;line-height:1.3;margin-bottom:3px;word-break:break-word}

/* MC: 2-column micro grid */
.opts{display:grid;grid-template-columns:1fr 1fr;gap:1px 3px;list-style:none}
.opts li{display:flex;align-items:flex-start;gap:2px;font-size:5.5pt;
         color:#374151;padding:1px 2px;border-radius:2px;line-height:1.25;word-break:break-word}
.opt-cor{background:#dcfce7;color:#15803d;font-weight:700}
.opt-stu{background:#fee2e2;color:#b91c1c;font-weight:700;text-decoration:line-through}
.mk{width:8px;text-align:center;font-weight:800;flex-shrink:0;font-size:6pt;margin-top:1px}

/* TF: horizontal chips */
.tf-row{display:flex;gap:3px}
.tf-opt{display:flex;align-items:center;gap:2px;
        font-size:5.5pt;padding:1px 4px;border-radius:2px;color:#374151}
.opt-cor.tf-opt{background:#dcfce7;color:#15803d;font-weight:700}
.opt-stu.tf-opt{background:#fee2e2;color:#b91c1c;font-weight:700;text-decoration:line-through}

/* SA */
.sa{font-size:5.5pt;margin-top:2px;line-height:1.3;word-break:break-word}
.sa-lbl{color:#6b7280}
.cor-txt{color:#16a34a;font-weight:700}
.err-txt{color:#dc2626;font-weight:700;text-decoration:line-through}

/* footer */
.ftr{margin-top:4px;border-top:1px solid #e5e7eb;padding-top:3px;
     font-size:5.5pt;color:#9ca3af;display:flex;justify-content:space-between}

/* page break between students */
.paper{page-break-after:always}
.paper:last-child{page-break-after:auto}

/* print */
@media print{
  body{padding:0}
  @page{margin:5mm;size:14in 8.5in landscape}
  .no-print{display:none!important}
  .q{break-inside:avoid;page-break-inside:avoid}
  .paper{page-break-after:always}
  .paper:last-child{page-break-after:auto}
}

/* screen btn */
.pbtn{display:inline-flex;align-items:center;gap:5px;background:#1d4ed8;color:#fff;
      border:none;border-radius:7px;padding:7px 16px;font-size:9.5pt;
      font-weight:600;cursor:pointer;margin-bottom:14px}
.pbtn:hover{background:#1e40af}
`;

/** Build one student's paper HTML fragment. */
function buildPaperBody(data: StudentPaperData, siteTitle: string): string {
  const pct       = Math.round((data.score / data.totalPoints) * 100);
  const isPassed  = pct >= 75;
  const printedOn = stamp();
  const submittedOn = new Date(data.submittedAt).toLocaleString('en-PH', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  const qCards = data.breakdown.map(item => {
    const typeBadge = item.questionType === 'mc' ? 'MC'
      : item.questionType === 'tf' ? 'T/F' : 'SA';

    let body = '';

    if (item.questionType === 'mc' && item.choices) {
      body = `<ul class="opts">` + item.choices.map(c => {
        const isStu = c === item.studentAnswer;
        const isCor = c === item.correctAnswer;
        const cls   = isCor ? 'opt-cor' : isStu ? 'opt-stu' : '';
        const mark  = isCor ? '✓' : isStu ? '✗' : '·';
        return `<li class="${cls}"><span class="mk">${mark}</span>${esc(c)}</li>`;
      }).join('') + `</ul>`;
    }

    if (item.questionType === 'tf') {
      body = `<div class="tf-row">` + ['True', 'False'].map(c => {
        const isStu = c === item.studentAnswer;
        const isCor = c === item.correctAnswer;
        const cls   = isCor ? 'opt-cor' : isStu ? 'opt-stu' : '';
        const mark  = isCor ? '✓' : isStu ? '✗' : '·';
        return `<span class="tf-opt ${cls}"><span class="mk">${mark}</span>${esc(c)}</span>`;
      }).join('') + `</div>`;
    }

    if (item.questionType === 'sa') {
      const ans = item.studentAnswer || '(no answer)';
      body = `<div class="sa"><span class="sa-lbl">Ans: </span><span class="${item.correct ? 'cor-txt' : 'err-txt'}">${esc(ans)}</span>${!item.correct ? `<span class="sa-lbl"> ✓ </span><span class="cor-txt">${esc(item.correctAnswer)}</span>` : ''}</div>`;
    }

    return `<div class="q ${item.correct ? 'q-ok' : 'q-err'}">
<div class="qh"><span class="qn">${item.number}</span><span class="qt">${typeBadge}</span><span class="qp ${item.correct ? 'pt-ok' : 'pt-err'}">${item.earned}/${item.points}pt</span><span class="qv ${item.correct ? 'v-ok' : 'v-err'}">${item.correct ? '✓' : '✗'}</span></div>
<p class="qtxt">${esc(item.questionText)}</p>
${body}</div>`;
  }).join('');

  return `<div class="paper">
<div class="hdr">
  <div class="hdr-left">
    <div class="inst">${esc(siteTitle)}</div>
    <h1>${esc(data.examTitle)} — Answer Paper</h1>
  </div>
  <div class="hdr-right">
    <div class="mbox"><div class="ml">Student</div><div class="mv">${esc(data.studentName)}</div></div>
    <div class="mbox"><div class="ml">Section</div><div class="mv">${esc(data.sectionName)}</div></div>
    <div class="mbox"><div class="ml">Submitted</div><div class="mv">${submittedOn}</div></div>
    <div class="mbox sbox ${isPassed ? 'bpass' : 'bfail'}">
      <div class="ml">Score</div>
      <div class="sc">${data.score}/${data.totalPoints}</div>
      <div class="inf">${pct}% · ${isPassed ? 'PASSED' : 'FAILED'}</div>
    </div>
  </div>
</div>
<div class="qgrid">${qCards}</div>
<div class="ftr">
  <span>${esc(siteTitle)} — Answer Paper · ${esc(data.studentName)} · ${esc(data.sectionName)}</span>
  <span>Printed on ${printedOn}</span>
</div>
</div>`;
}

/** Print a single student's answer paper. */
export function printStudentPaper(data: StudentPaperData, siteTitle: string) {
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>Answer Paper — ${esc(data.studentName)}</title>
<style>${PAPER_CSS}</style></head>
<body>
<button class="pbtn no-print" onclick="window.print()">🖨 Print / Save as PDF</button>
${buildPaperBody(data, siteTitle)}
</body></html>`;
  openWindow(html);
}

/** Print all students' answer papers — one page per student. */
export function printAllPapers(papers: StudentPaperData[], siteTitle: string) {
  if (papers.length === 0) return;
  const bodies = papers.map(p => buildPaperBody(p, siteTitle)).join('\n');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>All Answer Papers — ${esc(siteTitle)}</title>
<style>${PAPER_CSS}</style></head>
<body>
<button class="pbtn no-print" onclick="window.print()">🖨 Print All (${papers.length} papers) / Save as PDF</button>
${bodies}
</body></html>`;
  openWindow(html);
}
