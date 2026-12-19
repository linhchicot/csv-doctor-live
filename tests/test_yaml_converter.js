// Extracts the YAML converter shipped in the guide page and tests it.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
const html = fs.readFileSync(path.join(__dirname, '..', 'convert-csv-to-yaml.html'), 'utf8');
const m = html.match(/\/\* YAML-CONVERTER-START \*\/([\s\S]*?)\/\* YAML-CONVERTER-END \*\//);
if (!m) { console.log('FAIL no converter block'); process.exit(1); }
const { csvToYaml } = new Function(m[1] + '; return { csvToYaml };')();

eq('basic typed', csvToYaml('name,plan,code\nAna,Pro,00123\n').output,
   '- name: Ana\n  plan: Pro\n  code: "00123"\n');
eq('norway NO quoted', csvToYaml('country\nNO\n').output, '- country: "NO"\n');
eq('yes/no/on/off quoted', csvToYaml('a,b,c,d\nyes,no,on,off\n').output,
   '- a: "yes"\n  b: "no"\n  c: "on"\n  d: "off"\n');
eq('null word quoted, empty is null', csvToYaml('a,b\nnull,\n').output, '- a: "null"\n  b: null\n');
eq('numbers typed', csvToYaml('qty,price\n12,12.50\n').output, '- qty: 12\n  price: 12.5\n');
eq('long int stays string', csvToYaml('id\n1234567890123456\n').output, '- id: "1234567890123456"\n');
eq('bool typed', csvToYaml('active\ntrue\n').output, '- active: true\n');
eq('time quoted', csvToYaml('at\n12:30\n').output, '- at: "12:30"\n');
eq('date quoted', csvToYaml('day\n2026-12-19\n').output, '- day: "2026-12-19"\n');
eq('colon note quoted', csvToYaml('note\n"meet: noon"\n').output, '- note: "meet: noon"\n');
eq('hash note quoted', csvToYaml('note\n"a #b"\n').output, '- note: "a #b"\n');
eq('leading dash quoted', csvToYaml('note\n- item\n').output, '- note: "- item"\n');
eq('quoted comma+newline escaped', csvToYaml('name,note\n"Ana, A.","l1\nl2"\n').output,
   '- name: "Ana, A."\n  note: "l1\\nl2"\n');
eq('untyped keeps text', csvToYaml('a,b\n12,\n', { typed: false }).output, '- a: "12"\n  b: ""\n');
eq('dup header renamed', csvToYaml('a,a\n1,2\n').output, '- a: 1\n  a_2: 2\n');
eq('blank header named', csvToYaml('a,\n1,2\n').output, '- a: 1\n  column_2: 2\n');
eq('ragged counted', String(csvToYaml('a,b\n1\n').ragged), '1');
eq('ragged missing null', csvToYaml('a,b\n1\n').output, '- a: 1\n  b: null\n');
eq('header only empty list', csvToYaml('a,b\n').output, '[]\n');
eq('quoted count', String(csvToYaml('code,country\n00123,NO\n').quoted), '2');
eq('two records', csvToYaml('a\n1\n2\n').output, '- a: 1\n- a: 2\n');
let t1 = false; try { csvToYaml('a\n"unclosed\n'); } catch (e) { t1 = true; }
eq('unclosed throws', String(t1), 'true');
eq('widget present', String(html.includes('data-yaml-converter')), 'true');
eq('no innerHTML', String(!html.includes('innerHTML')), 'true');
console.log(`yaml_converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
