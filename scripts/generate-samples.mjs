import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';

const samplesDir = path.resolve(process.cwd(), 'samples');
fs.mkdirSync(samplesDir, { recursive: true });

// 1. Downloadable Blank/Sample Template
const templateRows = [
  ['Line Item (Metric)', 'FY2024', 'FY2025'],
  ['Net Income', 100, 120],
  ['Operating Cash Flow', 120, 90],
  ['Revenue', 850, 940],
  ['Depreciation & Amortization', 20, 20],
  ['Stock-Based Compensation', 0, 0],
  ['Deferred Income Taxes', 0, 0],
  ['CF Change in Receivables', -10, -40],
  ['CF Change in Inventory', -5, -15],
  ['CF Change in Payables', 5, 5],
  ['CF Other Working Capital', '', ''],
  ['CF Working Capital Subtotal', '', ''],
  ['Other Non-Cash / Operating Adjustments', '', ''],
  ['Accounts Receivable (Balance)', 95, 135],
  ['Inventory (Balance)', 70, 85],
  ['Accounts Payable (Balance)', 52, 57],
  ['Source Note', 'FY2024 Annual Report', 'FY2025 Annual Report, page 84'],
];

const wbTemplate = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbTemplate, XLSX.utils.aoa_to_sheet(templateRows), 'Financial Statements');
XLSX.writeFile(wbTemplate, path.join(samplesDir, 'earnings-quality-lab-template.xlsx'));

// 2. Sample Dataset 1: Meridian Precision Components Ltd. (XLSX, USD millions, Dec 31 FYE)
const meridianRows = [
  ['Line Item (Metric)', 'FY2021', 'FY2022', 'FY2023', 'FY2024', 'FY2025'],
  ['Revenue', 620, 710, 805, 910, 1040],
  ['Net Income', 58, 68, 82, 100, 124],
  ['Operating Cash Flow', 72, 80, 94, 120, 88],
  ['Depreciation & Amortization', 22, 24, 26, 28, 30],
  ['Stock-Based Compensation', '', '', '', 4, 5],
  ['Deferred Income Taxes', 3, 2, 3, 2, 3],
  ['CF Change in Receivables', '(8)', '(10)', '(12)', '(11)', '(54)'],
  ['CF Change in Inventory', '(6)', '(8)', '(9)', '(8)', '(24)'],
  ['CF Change in Payables', 3, 4, 4, 5, 4],
  ['Accounts Receivable (Balance)', 78, 88, 100, 111, 165],
  ['Inventory (Balance)', 64, 72, 81, 89, 113],
  ['Accounts Payable (Balance)', 45, 49, 53, 58, 62],
  [
    'Source Note',
    'Fictional Demo Dataset — FY2021',
    'Fictional Demo Dataset — FY2022',
    'Fictional Demo Dataset — FY2023',
    'Fictional Demo Dataset — FY2024',
    'Fictional Demo Dataset — FY2025',
  ],
];
const wbMeridian = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbMeridian, XLSX.utils.aoa_to_sheet(meridianRows), 'Financial Statements');
XLSX.writeFile(wbMeridian, path.join(samplesDir, 'meridian-precision-demo.xlsx'));

// 3. Sample Dataset 2: Vandenberg Logistics BV (CSV, EUR millions, Mar 31 FYE)
const vandenbergCsv = [
  'Line Item (Metric),FY2021,FY2022,FY2023,FY2024,FY2025',
  'Revenue,280,255,310,355,390',
  'Net Income,14,"(8)",12,24,30',
  'Operating Cash Flow,26,11,29,38,42',
  'Depreciation & Amortization,16,17,18,19,20',
  'Deferred Income Taxes,1,"(2)",1,1,1',
  'CF Change in Receivables,"(4)",6,"(5)","(6)","(7)"',
  'CF Change in Payables,1,"(1)",3,2,1',
  'CF Other Working Capital,"(2)",-,-,"(2)","(3)"',
  'Other Non-Cash / Operating Adjustments,-,"(1)",-,-,-',
  'Accounts Receivable (Balance),38,32,37,43,50',
  'Accounts Payable (Balance),24,23,26,28,29',
  'Source Note,Fictional Statutory FY2021,Fictional Statutory FY2022,Fictional Statutory FY2023,Fictional Statutory FY2024,Fictional Statutory FY2025',
].join('\n');

fs.writeFileSync(path.join(samplesDir, 'vandenberg-logistics-demo.csv'), vandenbergCsv, 'utf-8');
console.log('Generated sample datasets and template in samples/');
