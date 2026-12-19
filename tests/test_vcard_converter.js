// Extracts the vCard converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'csv-to-vcard-converter.html'), 'utf8');
const m = html.match(/\/\* VCARD-CONVERTER-START \*\/([\s\S]*?)\/\* VCARD-CONVERTER-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const { csvToVcard } = new Function(m[1] + '; return { csvToVcard };')();

eq('basic card CRLF', csvToVcard('name,email,phone\nAnna A,anna@example.com,+84901234567\n').output,
   'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Anna A\r\nEMAIL;TYPE=INTERNET:anna@example.com\r\nTEL;TYPE=CELL:+84901234567\r\nEND:VCARD\r\n');
eq('company comma escaped', csvToVcard('name,company\nAnna,"Acme, Inc."\n').output.includes('ORG:Acme\\, Inc.'), true);
eq('semicolon + backslash + newline escaped',
   csvToVcard('name,notes\nAnna,"a;b\\c\nd"\n').output.includes('NOTE:a\\;b\\\\c\\nd'), true);
eq('first/last builds FN and N',
   csvToVcard('first_name,last_name,email\nAnna,Nguyen,anna@example.com\n').output
     .includes('FN:Anna Nguyen\r\nN:Nguyen;Anna;;;\r\n'), true);
eq('no name falls back to email + counted',
   csvToVcard('email,phone\nanna@example.com,+8490\n').output.includes('FN:anna@example.com') &&
   csvToVcard('email,phone\nanna@example.com,+8490\n').fallbackNames, 1);
eq('company-only row uses company as FN', csvToVcard('name,company\n,Acme\n').output.includes('FN:Acme'), true);
eq('row with nothing usable skipped', String(csvToVcard('name,loyalty_tier\n,gold\nAnna,silver\n').records) +
   csvToVcard('name,loyalty_tier\n,gold\nAnna,silver\n').skipped, '11');
eq('non-international phone warned',
   String(csvToVcard('name,phone\nAnna,0901234567\n').nonIntlPhones), '1');
eq('invalid email warned', String(csvToVcard('name,email\nAnna,not-an-email\n').invalidEmails), '1');
eq('second email/phone columns kept',
   (csvToVcard('name,email,email_2,phone,mobile\nAnna,a@example.com,b@example.com,+841,+842\n').output
     .match(/EMAIL;TYPE=INTERNET:/g) || []).length, 2);
eq('address assembled with empty components',
   csvToVcard('name,address,city,zip,country\nAnna,"1 Main St, Apt 2",Springfield,12345,US\n').output
     .includes('ADR;TYPE=WORK:;;1 Main St\\, Apt 2;Springfield;;12345;US'), true);
eq('iso birthday kept, other format skipped + counted',
   csvToVcard('name,birthday\nAnna,1990-05-01\nBen,01/05/1990\n').output.includes('BDAY:1990-05-01') &&
   !csvToVcard('name,birthday\nAnna,1990-05-01\nBen,01/05/1990\n').output.includes('01/05') &&
   csvToVcard('name,birthday\nAnna,1990-05-01\nBen,01/05/1990\n').badBirthdays, 1);
eq('unmapped column kept as X-CSV', csvToVcard('name,loyalty_tier\nAnna,gold\n').output
   .includes('X-CSV-LOYALTY-TIER:gold'), true);
eq('semicolon delimiter detected', csvToVcard('name;email\nAnna;anna@example.com\n').records, 1);
eq('quoted newline stays one contact',
   csvToVcard('name,notes\nAnna,"line1\nline2"\nBen,hi\n').records, 2);
const long = csvToVcard('name,notes\nAnna,' + 'x'.repeat(200) + '\n').output;
eq('long line folded <=75 octets',
   String(long.split('\r\n').every(l => Buffer.byteLength(l, 'utf8') <= 75)), 'true');
eq('unfold restores note', long.replace(/\r\n /g, '').includes('NOTE:' + 'x'.repeat(200)), true);
const uni = csvToVcard('name,notes\nNguyễn Văn A,' + 'ế'.repeat(60) + '\n').output;
eq('utf8 fold never exceeds 75 octets',
   String(uni.split('\r\n').every(l => Buffer.byteLength(l, 'utf8') <= 75)), 'true');
eq('utf8 unfold restores', uni.replace(/\r\n /g, '').includes('ế'.repeat(60)), true);
eq('header only empty', csvToVcard('name,email\n').output, '');
eq('bom stripped', csvToVcard('\ufeffname\nAnna\n').records, 1);
let t1 = false; try { csvToVcard('name\n"unclosed\n'); } catch (e) { t1 = true; }
eq('unclosed throws', String(t1), 'true');
eq('widget present', String(html.includes('data-vcard-converter')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`vcard_converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
