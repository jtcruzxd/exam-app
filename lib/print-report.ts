/**
 * Print helpers for the exam admin panel.
 * All documents target US Legal (8.5 × 14 in) paper.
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
// Utility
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

const now = () =>
  new Date().toLocaleString('en-PH', {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

// ─────────────────────────────────────────────────────────────
// 1. CLASS RECORD  (results summary table)
// ─────────────────────────────────────────────────────────────

export interface PrintOptions {
  results: PrintResult[];
  sectionName: string | null; // null = all sections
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
  const printedOn = now();

  const rows = sorted.map((r, i) => {
    const pct    = Math.round((r.score / r.total_points) * 100);
    const isPassed = pct >= 75;
    const date   = new Date(r.submitted_at).toLocaleString('en-PH', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
    return `
      <tr class="${i % 2 === 0 ? 'even' : 'odd'}">
        <td class="ctr">${i + 1}</td>
        <td class="bold">${esc(r.student_name)}</td>
        <td class="muted">${esc(r.student_username ?? '—')}</td>
        <td>${esc(r.sections?.name ?? '—')}</td>
        <td class="ctr">${r.score}/${r.total_points}</td>
        <td class="ctr ${isPassed ? 'pass' : 'fail'}">${pct}%</td>
        <td class="ctr ${isPassed ? 'pass' : 'fail'}">${isPassed ? 'PASSED' : 'FAILED'}</td>
        <td class="muted small">${date}</td>
      </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>${esc(examTitle)} — ${esc(sectionName ?? 'All Sections')}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:9.5pt;color:#111;background:#fff;padding:18px 22px}
/* header */
.hdr{border-bottom:2.5px solid #1d4ed8;padding-bottom:10px;margin-bottom:14px}
.hdr .inst{font-size:8.5pt;color:#555}
.hdr h1{font-size:14pt;font-weight:700;color:#1d4ed8;line-height:1.2}
.hdr .meta{display:flex;gap:20px;margin-top:5px;font-size:8.5pt;color:#444}
.hdr .meta strong{color:#111}
/* summary cards */
.cards{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:16px}
.card{border:1px solid #e5e7eb;border-radius:6px;padding:7px 10px;text-align:center}
.card .v{font-size:15pt;font-weight:700;line-height:1}
.card .l{font-size:7pt;color:#666;margin-top:2px;text-transform:uppercase;letter-spacing:.04em}
.pass .v{color:#16a34a} .fail .v{color:#dc2626} .avg .v{color:#1d4ed8}
/* table */
table{width:100%;border-collapse:collapse;font-size:8.5pt}
thead tr{background:#1d4ed8;color:#fff}
thead th{padding:6px 8px;text-align:left;font-weight:600;white-space:nowrap}
.ctr{text-align:center}
tbody tr.even{background:#f8fafc}
td{padding:5px 8px;border-top:1px solid #e5e7eb;vertical-align:middle}
.bold{font-weight:600} .muted{color:#6b7280} .small{font-size:7.5pt}
td.pass{color:#16a34a;font-weight:700} td.fail{color:#dc2626;font-weight:700}
/* footer */
.ftr{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:8px;font-size:7.5pt;color:#9ca3af;display:flex;justify-content:space-between}
/* print */
@media print{
  body{padding:0}
  @page{margin:12mm 10mm;size:8.5in 14in portrait}
  .no-print{display:none!important}
  table{page-break-inside:auto}
  tr{page-break-inside:avoid}
  thead{display:table-header-group}
}
/* screen btn */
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
// 2. INDIVIDUAL ANSWER PAPER  (single student)
// ─────────────────────────────────────────────────────────────

/** Renders one student's answer paper as an HTML string (no wrapping <html>). */
function buildPaperBody(data: StudentPaperData, siteTitle: string, isLast: boolean): string {
  const pct       = Math.round((data.score / data.totalPoints) * 100);
  const isPassed  = pct >= 75;
  const submittedOn = new Date(data.submittedAt).toLocaleString('en-PH', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  const qRows = data.breakdown.map(item => {
    const typeBadge = item.questionType === 'mc' ? 'MC'
      : item.questionType === 'tf' ? 'T/F' : 'SA';

    let body = '';

    if ((item.questionType === 'mc') && item.choices) {
      body = `<ul class="opts">` + item.choices.map(c => {
        const isStu = c === item.studentAnswer;
        const isCor = c === item.correctAnswer;
        const cls   = isCor ? 'opt-cor' : isStu ? 'opt-stu' : '';
        const mark  = isCor ? '✓' : isStu ? '✗' : '·';
        return `<li class="${cls}"><span class="mk">${mark}</span>${esc(c)}</li>`;
      }).join('') + `</ul>`;
    }

    if (item.questionType === 'tf') {
      body = `<div class="tf-row">` + ['True','False'].map(c => {
        const isStu = c === item.studentAnswer;
        const isCor = c === item.correctAnswer;
        const cls   = isCor ? 'opt-cor' : isStu ? 'opt-stu' : '';
        const mark  = isCor ? '✓' : isStu ? '✗' : '·';
        return `<span class="tf-opt ${cls}"><span class="mk">${mark}</span>${esc(c)}</span>`;
      }).join('') + `</div>`;
    }

    if (item.questionType === 'sa') {
      const ans = item.studentAnswer || '(no answer)';
      body = `<div class="sa">
        <span class="sa-lbl">Answered:</span>
        <span class="${item.correct ? 'cor-txt' : 'err-txt'}">${esc(ans)}</span>
        ${!item.correct ? `<span class="sa-lbl" style="margin-left:12px">Correct:</span><span class="cor-txt">${esc(item.correctAnswer)}</span>` : ''}
      </div>`;
    }

    return `<div class="q ${item.correct ? 'q-ok' : 'q-err'}">
      <div class="qh">
        <span class="qn">${item.number}</span>
        <span class="qt">${typeBadge}</span>
        <span class="qp ${item.correct ? 'pt-ok' : 'pt-err'}">${item.earned}/${item.points}pt</span>
        <span class="qv ${item.correct ? 'v-ok' : 'v-err'}">${item.correct ? '✓ Correct' : '✗ Wrong'}</span>
      </div>
      <p class="qtxt">${esc(item.questionText)}</p>
      ${body}
    </div>`;
  }).join('');

  const printedOn = now();

  return `<div class="paper${isLast ? '' : ' page-break'}">
<div class="hdr">
  <div class="inst">${esc(siteTitle)}</div>
  <h1>${esc(data.examTitle)} — Answer Paper</h1>
  <div class="meta-row">
    <div class="mbox"><div class="ml">Student</div><div class="mv">${esc(data.studentName)}</div></div>
    <div class="mbox"><div class="ml">Section</div><div class="mv">${esc(data.sectionName)}</div></div>
    <div class="mbox"><div class="ml">Submitted</div><div class="mv sm">${submittedOn}</div></div>
  </div>
</div>
<div class="banner ${isPassed ? 'bpass' : 'bfail'}">
  <div><div class="big">${data.score} / ${data.totalPoints}</div>
    <div class="bsub">${pct}% · ${data.breakdown.length} questions</div></div>
  <div class="bv">${isPassed ? '🎉 PASSED' : '📝 FAILED'}</div>
</div>
<div class="qs">${qRows}</div>
<div class="ftr">
  <span>${esc(siteTitle)} — Individual Answer Paper · ${esc(data.studentName)}</span>
  <span>Printed on ${printedOn}</span>
</div>
</div>`;
}

/** Shared CSS for individual paper documents. */
const PAPER_CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',Arial,sans-serif;font-size:9pt;color:#111;background:#fff;padding:16px 20px}
/* header */
.hdr{border-bottom:2px solid #1d4ed8;padding-bottom:10px;margin-bottom:12px}
.hdr .inst{font-size:8pt;color:#555}
.hdr h1{font-size:12pt;font-weight:700;color:#1d4ed8}
.meta-row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:8px}
.mbox{border:1px solid #e5e7eb;border-radius:5px;padding:5px 9px}
.ml{font-size:7pt;color:#888;text-transform:uppercase;letter-spacing:.04em}
.mv{font-size:10pt;font-weight:700;color:#111;margin-top:1px}
.mv.sm{font-size:8.5pt}
/* score banner */
.banner{display:flex;align-items:center;justify-content:space-between;border-radius:8px;padding:11px 16px;margin-bottom:14px;color:#fff}
.bpass{background:#16a34a} .bfail{background:#dc2626}
.big{font-size:20pt;font-weight:800;line-height:1}
.bsub{font-size:8.5pt;opacity:.85;margin-top:2px}
.bv{font-size:13pt;font-weight:700;opacity:.95}
/* questions */
.qs{display:flex;flex-direction:column;gap:7px}
.q{border:1px solid #e5e7eb;border-radius:6px;padding:8px 10px;page-break-inside:avoid}
.q-ok{border-left:3px solid #16a34a} .q-err{border-left:3px solid #dc2626}
.qh{display:flex;align-items:center;gap:7px;margin-bottom:5px;flex-wrap:wrap}
.qn{background:#1d4ed8;color:#fff;font-size:7.5pt;font-weight:700;width:19px;height:19px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.qt{font-size:7pt;color:#6b7280;background:#f3f4f6;border-radius:3px;padding:1px 5px}
.qp{font-size:7.5pt;color:#6b7280;margin-left:auto}
.pt-ok{color:#16a34a;font-weight:700} .pt-err{color:#dc2626;font-weight:700}
.qv{font-size:8pt;font-weight:700}
.v-ok{color:#16a34a} .v-err{color:#dc2626}
.qtxt{font-size:9pt;font-weight:600;line-height:1.4;margin-bottom:6px}
/* choices */
.opts{list-style:none;display:flex;flex-direction:column;gap:2px;padding-left:3px}
.tf-row{display:flex;gap:12px;padding-left:3px}
.opts li,.tf-opt{display:flex;align-items:center;gap:5px;font-size:8.5pt;color:#374151;padding:2px 7px;border-radius:4px}
.tf-opt{padding:3px 10px;border-radius:4px}
.opt-cor{background:#dcfce7;color:#15803d;font-weight:700}
.opt-stu{background:#fee2e2;color:#b91c1c;font-weight:700;text-decoration:line-through}
.mk{width:12px;text-align:center;font-weight:800;flex-shrink:0}
/* SA */
.sa{display:flex;align-items:baseline;gap:5px;font-size:8.5pt;flex-wrap:wrap;margin-top:3px}
.sa-lbl{color:#6b7280;white-space:nowrap}
.cor-txt{color:#16a34a;font-weight:700}
.err-txt{color:#dc2626;font-weight:700;text-decoration:line-through}
/* footer */
.ftr{margin-top:12px;border-top:1px solid #e5e7eb;padding-top:8px;font-size:7pt;color:#9ca3af;display:flex;justify-content:space-between}
/* page break between papers */
.page-break{page-break-after:always}
/* print */
@media print{
  body{padding:0}
  @page{margin:10mm 9mm;size:8.5in 14in portrait}
  .no-print{display:none!important}
  .q{page-break-inside:avoid}
  .paper{page-break-after:always}
  .paper:last-child{page-break-after:auto}
}
/* screen btn */
.pbtn{display:inline-flex;align-items:center;gap:5px;background:#1d4ed8;color:#fff;border:none;border-radius:7px;padding:7px 16px;font-size:9.5pt;font-weight:600;cursor:pointer;margin-bottom:16px}
.pbtn:hover{background:#1e40af}
`;

/** Print a single student's answer paper. */
export function printStudentPaper(data: StudentPaperData, siteTitle: string) {
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>Answer Paper — ${esc(data.studentName)}</title>
<style>${PAPER_CSS}</style></head>
<body>
<button class="pbtn no-print" onclick="window.print()">🖨 Print / Save as PDF</button>
${buildPaperBody(data, siteTitle, true)}
</body></html>`;
  openWindow(html);
}

/** Print all students' answer papers in one document, one page per student. */
export function printAllPapers(papers: StudentPaperData[], siteTitle: string) {
  if (papers.length === 0) return;
  const bodies = papers.map((p, i) => buildPaperBody(p, siteTitle, i === papers.length - 1)).join('\n');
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
