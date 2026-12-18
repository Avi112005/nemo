/**
 * A realistic sample bank statement PDF (fictional "Harbor Bank") so anyone can
 * try statement import without their own PDF. Clearly marked as a sample.
 */
import PDFDocument from 'pdfkit';
export function generateSamplePdf(month: string): Promise<Buffer> {
const [Y, M] = month.split('-').map(Number);
const d = (day: number) => `${String(day).padStart(2, '0')}/${String(M).padStart(2, '0')}/${Y}`;

type Row = [number, string, number, 'dr' | 'cr'];
const rows: Row[] = [
  [1, 'NEFT CR-ACME TECHNOLOGIES PVT LTD-SALARY', 85000, 'cr'],
  [1, 'IMPS/RENT/MR RAJESH KUMAR/FLAT 302', 22000, 'dr'],
  [2, 'UPI/SWIGGY/swiggy@icici/Order 88213', 486, 'dr'],
  [3, 'UPI/BIGBASKET/bbinstant@hdfc', 2140, 'dr'],
  [3, 'ACH/NETFLIX COM/SUBSCRIPTION', 649, 'dr'],
  [4, 'UPI/UBER INDIA/uber@axis', 312, 'dr'],
  [5, 'BIL/BESCOM ELECTRICITY/ACCT 2231', 1860, 'dr'],
  [5, 'ACH/HDFC BANK PERSONAL LOAN EMI', 8500, 'dr'],
  [6, 'UPI/ZOMATO/zomato@hdfc', 725, 'dr'],
  [7, 'POS/DMART MARATHAHALLI', 3215, 'dr'],
  [8, 'UPI/SPOTIFY INDIA/spotify@icici', 119, 'dr'],
  [9, 'UPI/AMAZON PAY/amazon@apl', 2899, 'dr'],
  [10, 'UPI/AIRTEL POSTPAID/airtel@ybl', 999, 'dr'],
  [11, 'UPI/OLA CABS/ola@ybl', 268, 'dr'],
  [12, 'UPI/STARBUCKS COFFEE/starbucks@hdfc', 540, 'dr'],
  [13, 'UPI/MYNTRA/myntra@icici', 3499, 'dr'],
  [14, 'UPI/BOOKMYSHOW/bms@icici', 820, 'dr'],
  [15, 'UPI/APOLLO PHARMACY/apollo@axis', 645, 'dr'],
  [15, 'NEFT CR-UPWORK ESCROW-FREELANCE INV 1042', 12000, 'cr'],
  [16, 'UPI/BLINKIT/blinkit@ybl', 1180, 'dr'],
  [17, 'UPI/SWIGGY/swiggy@icici/Order 90311', 612, 'dr'],
  [18, 'ACH/YOUTUBE PREMIUM/GOOGLE', 149, 'dr'],
  [19, 'UPI/INDIAN OIL PETROL/iocl@sbi', 2000, 'dr'],
  [20, 'UPI/ZEPTO/zepto@ybl', 960, 'dr'],
  [21, 'UPI/CULT FIT/cultfit@hdfc', 1499, 'dr'],
  [22, 'UPI/ZOMATO/zomato@hdfc', 890, 'dr'],
  [23, 'UPI/FLIPKART/flipkart@axis', 1799, 'dr'],
  [24, 'ACH/CHATGPT OPENAI SUBSCRIPTION', 1950, 'dr'],
  [25, 'UPI/UBER INDIA/uber@axis', 455, 'dr'],
  [26, 'UPI/DMART/dmart@icici', 2730, 'dr'],
  [27, 'UPI/PVR CINEMAS/pvr@hdfc', 760, 'dr'],
  [28, 'UPI/SWIGGY/swiggy@icici/Order 93120', 540, 'dr'],
  [28, 'INTEREST CREDIT SAVINGS', 212, 'cr'],
  [29, 'UPI/AMAZON/amazon@apl', 1249, 'dr'],
];

const opening = 41250.75;
const doc = new PDFDocument({ size: 'A4', margin: 40 });
const chunks: Buffer[] = [];
doc.on('data', (c: Buffer) => chunks.push(c));
const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));

doc.rect(0, 0, 595, 70).fill('#0E3B43');
doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text('Harbor Bank', 40, 24);
doc.fontSize(9).font('Helvetica').text('Savings Account Statement  ·  SAMPLE DOCUMENT FOR DEMO', 40, 46);
doc.fillColor('#111111').fontSize(9);
doc.text('Account holder: Aarav Mehta', 40, 88);
doc.text('Account no: XXXX XXXX 4821', 40, 102);
doc.text(`Statement period: ${d(1)} to ${d(new Date(Y, M, 0).getDate())}`, 300, 88);
doc.text('Currency: INR', 300, 102);
doc.font('Helvetica-Bold').text(`Opening Balance: ${opening.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 40, 124);

const cols = { date: 40, desc: 112, dr: 360, cr: 430, bal: 500 };
let y = 150;
const header = () => {
  doc.rect(40, y - 4, 515, 18).fill('#E9F3F2');
  doc.fillColor('#0E3B43').font('Helvetica-Bold').fontSize(8.5);
  doc.text('Date', cols.date, y);
  doc.text('Narration', cols.desc, y);
  doc.text('Withdrawal', cols.dr, y, { width: 62, align: 'right' });
  doc.text('Deposit', cols.cr, y, { width: 62, align: 'right' });
  doc.text('Balance', cols.bal, y, { width: 55, align: 'right' });
  y += 20;
  doc.fillColor('#111111').font('Helvetica').fontSize(8.5);
};
header();
let bal = opening;
const f = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
for (const [day, narr, amt, dir] of rows) {
  bal = dir === 'cr' ? bal + amt : bal - amt;
  if (y > 780) {
    doc.addPage();
    y = 50;
    header();
  }
  doc.text(d(day), cols.date, y);
  doc.text(narr, cols.desc, y, { width: 240, lineBreak: false, ellipsis: true });
  if (dir === 'dr') doc.text(f(amt), cols.dr, y, { width: 62, align: 'right' });
  else doc.text(f(amt), cols.cr, y, { width: 62, align: 'right' });
  doc.text(f(bal), cols.bal, y, { width: 55, align: 'right' });
  y += 16;
}
y += 10;
doc.font('Helvetica-Bold').text(`Closing Balance: ${f(bal)}`, 40, y);
doc.end();
return done;
}
