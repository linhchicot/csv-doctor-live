// Extracts the converter functions shipped in both guide pages and tests them.
const fs = require('fs'); const path = require('path');
let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want)); }
}
for (const page of ['csv-to-json-online.html', 'json-to-csv-online.html']) {
  const html = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  const m = html.match(/\/\* JSON-CONVERTER-START \*\/([\s\S]*?)\/\* JSON-CONVERTER-END \*\//);
  if (!m) { fail++; console.log('FAIL no converter block in', page); continue; }
  const { csvToJson, jsonToCsv } = new Function(m[1] + '; return { csvToJson, jsonToCsv };')();
  eq(page+' basic typed', csvToJson('name,qty\nAna,12\n').output,
     '[\n  {\n    "name": "Ana",\n    "qty": 12\n  }\n]\n');
  eq(page+' leading zero stays string', JSON.parse(csvToJson('code\n007\n').output)[0].code, '007');
  eq(page+' long int stays string', JSON.parse(csvToJson('id\n1234567890123456\n').output)[0].id, '1234567890123456');
  eq(page+' bool+null typed', JSON.stringify(JSON.parse(csvToJson('a,b\ntrue,\n').output)), '[{"a":true,"b":null}]');
  eq(page+' untyped keeps text', JSON.stringify(JSON.parse(csvToJson('a,b\n12,\n', {typed:false}).output)), '[{"a":"12","b":""}]');
  eq(page+' quoted comma+newline', JSON.parse(csvToJson('name,note\n"Ana, A.","l1\nl2"\n').output)[0].note, 'l1\nl2');
  eq(page+' dup header renamed', JSON.stringify(Object.keys(JSON.parse(csvToJson('a,a\n1,2\n').output)[0])), '["a","a_2"]');
  eq(page+' blank header named', JSON.stringify(Object.keys(JSON.parse(csvToJson('a,\n1,2\n').output)[0])), '["a","column_2"]');
  eq(page+' ragged counted', String(csvToJson('a,b\n1\n').ragged), '1');
  eq(page+' ragged missing null', JSON.stringify(JSON.parse(csvToJson('a,b\n1\n').output)), '[{"a":1,"b":null}]');
  eq(page+' json basic', jsonToCsv('[{"name":"Ana","qty":12}]').output, 'name,qty\nAna,12\n');
  eq(page+' json union keys', jsonToCsv('[{"a":1},{"b":2}]').output, 'a,b\n1,\n,2\n');
  eq(page+' json single object', jsonToCsv('{"a":1}').output, 'a\n1\n');
  eq(page+' json nested kept', jsonToCsv('[{"a":{"x":1}}]').output, 'a\n"{""x"":1}"\n');
  eq(page+' json nested counted', String(jsonToCsv('[{"a":[1,2]}]').nested), '1');
  eq(page+' json comma quoted', jsonToCsv('[{"name":"Ana, A."}]').output, 'name\n"Ana, A."\n');
  eq(page+' json null empty', jsonToCsv('[{"a":null,"b":true}]').output, 'a,b\n,true\n');
  eq(page+' ndjson', jsonToCsv('{"a":1}\n{"a":2}\n').output, 'a\n1\n2\n');
  eq(page+' array of arrays', jsonToCsv('[["a","b"],[1,2]]').output, 'a,b\n1,2\n');
  eq(page+' primitive array', jsonToCsv('[1,2]').output, 'value\n1\n2\n');
  eq(page+' roundtrip', jsonToCsv(csvToJson('name,qty\n"Ana, A.",12\n').output).output,
     'name,qty\n"Ana, A.",12\n');
  let t1 = false; try { jsonToCsv('{oops'); } catch (e) { t1 = true; }
  eq(page+' invalid json throws', String(t1), 'true');
  let t2 = false; try { csvToJson('a\n"unclosed\n'); } catch (e) { t2 = true; }
  eq(page+' unclosed throws', String(t2), 'true');
  let t3 = false; try { jsonToCsv('[]'); } catch (e) { t3 = true; }
  eq(page+' empty array throws', String(t3), 'true');
  eq(page+' widget present', String(html.includes('data-json-converter')), 'true');
  eq(page+' no innerHTML', String(!html.includes('innerHTML')), 'true');
}
console.log(`json_converter: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
