// Extracts the phone normalizer shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'normalize-phone-numbers-csv.html'), 'utf8');
const m = html.match(/\/\* PHONE-NORMALIZER-START \*\/([\s\S]*?)\/\* PHONE-NORMALIZER-END \*\//);
if (!m) { console.log('FAIL no normalizer block'); process.exit(1); }
const P = new Function(m[1] + '; return MicroCsvPhone;')();
const n = P.normalizePhone;

eq('VN trunk zero', n('0901 234 567', '84').e164, '+84901234567');
eq('already E.164', n('+84901234567', '84').status, 'already E.164');
eq('plus with punctuation', n('+84 902-345-678', '').e164, '+84902345678');
eq('00 prefix', n('0084 901 234 567', '').e164, '+84901234567');
eq('UAE trunk', n('050 123 4567', '971').e164, '+971501234567');
eq('US parens local assumed', n('(415) 555-0132', '1').e164, '+14155550132');
eq('cc present plus added', n('84901234567', '84').e164, '+84901234567');
eq('local no trunk assumed', n('901234567', '84').e164, '+84901234567');
eq('too short flagged', /too short/.test(n('12345', '84').status), true);
eq('too long flagged', /too long/.test(n('+1234567890123456', '').status), true);
eq('local without cc flagged, not guessed', n('0901234567', '').e164, '');
eq('no cc at all flagged', /no country code/.test(n('901234567', '').status), true);
eq('extension flagged', /extension/.test(n('+1 415 555 0132 ext 9', '1').status), true);
eq('two numbers flagged', /two numbers/.test(n('0901234567 / 0902345678', '84').status), true);
eq('letters flagged', /letters/.test(n('0901-CALL-ME', '84').status), true);
eq('scientific notation flagged', /scientific/.test(n('8.49012E+10', '84').status), true);
eq('trailing .0 flagged', /spreadsheet/.test(n('84901234567.0', '84').status), true);
eq('blank stays blank', n('  ', '84').status, 'blank');
eq('plus zero country flagged', /cannot start with 0/.test(n('+0901234567', '').status), true);

const r = P.normalizeCsv('name,phone\nAna,0901 234 567\nBen,+84901234567\nCy,12345\nDee,\n', '84', '');
eq('csv stats normalized', r.stats.normalized, 1);
eq('csv stats already', r.stats.already, 1);
eq('csv stats flagged', r.stats.flagged, 1);
eq('csv stats blank', r.stats.blank, 1);
eq('duplicate after normalize counted', r.stats.duplicateE164, 1);
eq('output header', r.csv.split('\n')[0], 'name,phone,phone_e164,phone_status');
eq('flagged row keeps original, empty e164', /Cy,12345,,flagged/.test(r.csv), true);
eq('semicolon file detected', P.normalizeCsv('name;mobile\nAna;0901234567\n', '84', '').stats.normalized, 1);
eq('named column wins', P.normalizeCsv('phone,backup\n0901234567,0902345678\n', '84', 'backup').column, 'backup');
eq('column by number', P.normalizeCsv('a,b\nx,0901234567\n', '84', '2').columnIndex, 1);
eq('missing column is error', typeof P.normalizeCsv('a,b\nx,y\n', '84', '').error, 'string');
eq('bad cc is error', typeof P.normalizeCsv('phone\n0901234567\n', '084', '').error, 'string');
eq('quoted comma cell preserved', /"Ana, A",0901234567,\+84901234567/.test(P.normalizeCsv('name,phone\n"Ana, A",0901234567\n', '84', '').csv), true);
eq('ragged row padded + counted', (() => { const x = P.normalizeCsv('name,phone,city\nAna,0901234567\n', '84', ''); return x.stats.ragged + ':' + /Ana,0901234567,,\+84901234567/.test(x.csv); })(), '1:true');

console.log(pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
