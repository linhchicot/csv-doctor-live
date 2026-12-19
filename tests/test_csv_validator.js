// Extracts the CSV validator shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'validate-csv-structure.html'), 'utf8');
const m = html.match(/\/\* CSV-VALIDATOR-START \*\/([\s\S]*?)\/\* CSV-VALIDATOR-END \*\//);
if (!m) { console.log('FAIL no validator block'); process.exit(1); }
const V = new Function(m[1] + '; return MicroCsvValidate;')();
const v = V.validateCsv;

eq('clean file is VALID', v('id,name\n1,Ana\n2,Ben\n').verdict, 'VALID');
eq('clean file counts', v('id,name\n1,Ana\n2,Ben\n').dataRows, 2);
eq('ragged short row is error with line', (() => { const r = v('id,name,city\n1,Ana,Hanoi\n2,Ben\n'); return r.verdict + ':' + r.issues[0].line; })(), 'INVALID:3');
eq('ragged long row counted', v('id,name\n1,Ana,extra\n').ragged, 1);
eq('unclosed quote error at opening line', (() => { const r = v('id,note\n1,"never closes\n2,x\n'); return r.errors > 0 && r.issues.some(i => /Unclosed quote/.test(i.message) && i.line === 2); })(), true);
eq('quoted newline is one record, next line numbers physical', (() => { const r = v('id,note\n1,"a\nb"\n2\n'); return r.dataRows + ':' + r.issues.filter(i => /Ragged/.test(i.message))[0].line; })(), '2:4');
eq('duplicate header error', v('email,email\na@x,b@x\n').errors, 1);
eq('duplicate header case-insensitive', v('Email,email\na@x,b@x\n').errors, 1);
eq('blank header error', v('id,,city\n1,Ana,Hanoi\n').errors, 1);
eq('header spaces warning', v('id, name\n1,Ana\n').warnings >= 1, true);
eq('blank row warning + counted', (() => { const r = v('id,name\n1,Ana\n\n2,Ben\n'); return r.blankRows + ':' + r.dataRows; })(), '1:2');
eq('semicolon detected, decimals not ragged', (() => { const r = v('id;price\n1;1,50\n'); return r.delimiter + r.verdict; })(), ';VALID');
eq('tab detected', v('id\tname\n1\tAna\n').delimiter, '\t');
eq('pipe detected', v('id|name\n1|Ana\n').delimiter, '|');
eq('formula cell warning', v('id,note\n1,=SUM(A1:A2)\n').formulaCells, 1);
eq('negative number is not formula', v('id,delta\n1,-5\n').formulaCells, 0);
eq('leading-zero ID warning', v('id,name\n00123,Ana\n').leadingZeroCells, 1);
eq('plain zero not leading-zero', v('id,name\n0,Ana\n').leadingZeroCells, 0);
eq('padded cell warning', v('id,name\n1, Ana\n').warnings >= 1, true);
eq('BOM warning', v('\uFEFFid,name\n1,Ana\n').warnings >= 1, true);
eq('mixed line endings warning', v('id,name\r\n1,Ana\n2,Ben\r\n').issues.some(i => /Mixed line endings/.test(i.message)), true);
eq('header only is error', v('id,name\n').errors >= 1, true);
eq('empty input is error object', typeof v('  \n').error, 'string');
eq('single column warning', v('name\nAna\nBen\n').warnings >= 1, true);
eq('report carries verdict + line', /Verdict: INVALID/.test(v('id,name\n1\n').report) && /line 2/.test(v('id,name\n1\n').report), true);
eq('escaped quotes inside quoted field ok', v('id,note\n1,"say ""hi"""\n').verdict, 'VALID');
eq('stray quote warning', v('id,note\n1,say "hi\n').issues.some(i => /Stray quote/.test(i.message)), true);

console.log(pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
