// Extracts the formula-injection scanner shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-formula-injection-checker.html'), 'utf8');
const m = html.match(/\/\* FORMULA-SCAN-START \*\/([\s\S]*?)\/\* FORMULA-SCAN-END \*\//);
if (!m) { console.log('FAIL no scanner block'); process.exit(1); }
const { scanFormulaInjection } = new Function(m[1] + '; return { scanFormulaInjection };')();

const r = scanFormulaInjection('name,comment,amount\nAna,=2+5,-5\nBen,@SUM(1+1),+3.14\nCara,normal,+84 901 234 567\n');
eq('danger count', String(r.danger), '2');
eq('phone review', String(r.review), '1');
eq('negative number untouched', String(r.csv.includes(',-5')), 'true');
eq('plus decimal untouched', String(r.csv.includes(',+3.14')), 'true');
eq('equals neutralised', String(r.csv.includes("'=2+5")), 'true');
eq('at-sum neutralised', String(r.csv.includes("'@SUM(1+1)")), 'true');
eq('report names row+column', String(r.report.includes('DANGER row 2, comment')), 'true');
eq('leading space stripped then flagged', String(scanFormulaInjection('a\n"  =HYPERLINK(""x"")"\n').danger), '1');
eq('leading tab flagged', String(scanFormulaInjection('a\n"\t+2+2"\n').danger), '1');
eq('plus letter formula danger', String(scanFormulaInjection('a\n+A1+B1\n').danger), '1');
eq('minus letter formula danger', String(scanFormulaInjection('a\n-SUM(A1)\n').danger), '1');
eq('at username review not danger', String(scanFormulaInjection('a\n@ana\n').review), '1');
eq('plain text clean', String(scanFormulaInjection('a,b\nx,y\n').danger), '0');
eq('clean report says so', String(scanFormulaInjection('a,b\nx,y\n').report.includes('No formula-like')), 'true');
eq('semicolon preserved', String(scanFormulaInjection('a;b\n=1;2\n').csv.includes("'=1;2")), 'true');
eq('quoted comma kept', String(scanFormulaInjection('a,b\n"Ana, A.",=1\n').csv.includes('"Ana, A."')), 'true');
eq('scientific number safe', String(scanFormulaInjection('a\n-1.2e3\n').danger + scanFormulaInjection('a\n-1.2e3\n').review), '0');
let t1 = false; try { scanFormulaInjection(''); } catch (e) { t1 = true; }
eq('empty throws', String(t1), 'true');
let t2 = false; try { scanFormulaInjection('a\n"unclosed\n'); } catch (e) { t2 = true; }
eq('unclosed quote throws', String(t2), 'true');
eq('widget present', String(html.includes('data-formula-scan')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`formula_scan: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
