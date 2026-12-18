/* CSV Doctor Live core logic. Runs 100% client-side; also require()-able for tests.
   Mirrors oss-csv-cleanup rules: dedupe first-wins, validate, never invent data,
   every rejected row gets a human-readable reason. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CsvDoctor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Excel in many locales exports ';'-separated CSV, Sheets paste is tab-separated.
  // Pick the delimiter used most in the header line (outside quotes); comma wins ties.
  function detectDelimiter(text) {
    var firstLine = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)[0] || '';
    var counts = { ',': 0, ';': 0, '\t': 0, '|': 0 }, inQuotes = false, i, c;
    for (i = 0; i < firstLine.length; i++) {
      c = firstLine[i];
      if (c === '"') {
        if (inQuotes && firstLine[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && c in counts) counts[c]++;
    }
    var best = ',', bestCount = 0;
    [',', ';', '\t', '|'].forEach(function (d) {
      if (counts[d] > bestCount) { best = d; bestCount = counts[d]; }
    });
    return best;
  }

  function parseCsv(text, delimiter) {
    var rows = [], row = [], field = '', inQuotes = false, i, c;
    delimiter = delimiter || detectDelimiter(text);
    text = String(text || '').replace(/^\uFEFF/, '');
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === delimiter) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = ''; rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  var MAX_ROWS = 1000;

  function toCsv(headers, rows) {
    function esc(v) {
      v = String(v == null ? '' : v);
      if (/^[=@\t\r]/.test(v) || /^[+\-](?![0-9])/.test(v)) v = "'" + v; // formula guard; +1555… phones stay intact
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }
    return [headers.map(esc).join(',')]
      .concat(rows.map(function (r) { return headers.map(function (h) { return esc(r[h]); }).join(','); }))
      .join('\n') + '\n';
  }

  function normHeader(h) {
    return String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function parseDate(v) {
    v = String(v || '').trim();
    var m;
    if ((m = v.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)))
      return iso(m[1], m[2], m[3]);
    if ((m = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)))
      return iso(m[3], m[2], m[1]); // day-first, matching the Python toolkit
    return null;
    function iso(y, mo, d) {
      mo = +mo; d = +d;
      var dt = new Date(Date.UTC(+y, mo - 1, d));
      if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
      return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
  }

  function parseAmount(v) {
    var cleaned = String(v || '').replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    var n = Number(cleaned);
    return isFinite(n) ? Math.round(n * 100) / 100 : null;
  }

  var ORDER_ALIASES = {
    order_id: ['order_id', 'id', 'order_no', 'order_number'],
    customer: ['customer', 'name', 'customer_name'],
    email: ['email', 'mail', 'e_mail'],
    order_date: ['order_date', 'date', 'ordered_at'],
    amount: ['amount', 'total', 'price', 'amount_usd'],
    status: ['status', 'state']
  };

  function cleanOrders(headers, dataRows) {
    var normed = {};
    headers.forEach(function (h, idx) { normed[normHeader(h)] = idx; });
    var col = {}, missing = [];
    Object.keys(ORDER_ALIASES).forEach(function (canon) {
      var hit = ORDER_ALIASES[canon].filter(function (a) { return a in normed; })[0];
      if (hit) col[canon] = normed[hit]; else missing.push(canon);
    });
    if (missing.length) {
      return { error: 'Missing required column(s): ' + missing.join(', ') +
        '. Found columns: ' + headers.join(', ') +
        '. Rename your columns to match the sample — nothing was guessed.' };
    }
    var seen = {}, clean = [], rejected = [];
    dataRows.forEach(function (r, i) {
      function get(c) { return String(r[col[c]] == null ? '' : r[col[c]]).trim(); }
      var oid = get('order_id'), label = oid || ('line ' + (i + 2));
      if (!oid) { rejected.push({ label: label, reason: 'missing order_id' }); return; }
      if (seen[oid]) { rejected.push({ label: label, reason: 'duplicate order_id — kept first occurrence' }); return; }
      seen[oid] = true;
      var email = get('email').toLowerCase();
      var amount = parseAmount(get('amount')), date = parseDate(get('order_date'));
      if (!get('customer')) { rejected.push({ label: label, reason: 'missing customer name' }); return; }
      if (!EMAIL_RE.test(email)) { rejected.push({ label: label, reason: 'invalid email' }); return; }
      if (amount === null) { rejected.push({ label: label, reason: 'invalid amount' }); return; }
      if (!date) { rejected.push({ label: label, reason: 'invalid date' }); return; }
      clean.push({
        order_id: oid,
        customer: get('customer').replace(/\s+/g, ' '),
        email: email,
        order_date: date,
        amount_usd: amount.toFixed(2),
        status: get('status').toLowerCase()
      });
    });
    var paid = clean.filter(function (r) { return r.status === 'paid'; })
      .reduce(function (s, r) { return s + Number(r.amount_usd); }, 0);
    return {
      mode: 'orders',
      headers: ['order_id', 'customer', 'email', 'order_date', 'amount_usd', 'status'],
      input: dataRows.length, clean: clean, rejected: rejected,
      paidTotal: Math.round(paid * 100) / 100
    };
  }

  var CUSTOMER_ALIASES = {
    customer_id: ['customer_id', 'id', 'customer_no'],
    full_name: ['full_name', 'name', 'customer', 'customer_name'],
    phone: ['phone', 'mobile', 'telephone', 'phone_number'],
    city: ['city', 'town'],
    signup_date: ['signup_date', 'date', 'joined', 'created_at'],
    plan: ['plan', 'tier', 'package']
  };

  function titleCase(v) {
    return String(v || '').trim().replace(/\s+/g, ' ').toLowerCase()
      .replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); });
  }

  function cleanCustomers(headers, dataRows) {
    var normed = {};
    headers.forEach(function (h, idx) { normed[normHeader(h)] = idx; });
    var col = {}, missing = [];
    Object.keys(CUSTOMER_ALIASES).forEach(function (canon) {
      var hit = CUSTOMER_ALIASES[canon].filter(function (a) { return a in normed; })[0];
      if (hit) col[canon] = normed[hit]; else missing.push(canon);
    });
    if (missing.length) {
      return { error: 'Missing required column(s): ' + missing.join(', ') +
        '. Found columns: ' + headers.join(', ') +
        '. Rename your columns to match the sample — nothing was guessed.' };
    }
    var seen = {}, clean = [], rejected = [], warnings = [];
    dataRows.forEach(function (r, i) {
      function get(c) { return String(r[col[c]] == null ? '' : r[col[c]]).trim(); }
      var cid = get('customer_id'), label = cid || ('line ' + (i + 2));
      if (!cid) { rejected.push({ label: label, reason: 'missing customer_id' }); return; }
      if (seen[cid]) { rejected.push({ label: label, reason: 'duplicate customer_id — kept first occurrence' }); return; }
      seen[cid] = true;
      if (!get('full_name')) { rejected.push({ label: label, reason: 'missing full_name' }); return; }
      var date = parseDate(get('signup_date'));
      if (!date) { rejected.push({ label: label, reason: 'invalid signup_date' }); return; }
      var rawPhone = get('phone');
      var phone = rawPhone ? (rawPhone.charAt(0) === '+' ? '+' : '') + rawPhone.replace(/\D/g, '') : '';
      if (!phone) warnings.push({ label: label, reason: 'missing phone (kept blank)' });
      clean.push({
        customer_id: cid, full_name: titleCase(get('full_name')), phone: phone,
        city: titleCase(get('city')), signup_date: date, plan: titleCase(get('plan'))
      });
    });
    return {
      mode: 'customers',
      headers: ['customer_id', 'full_name', 'phone', 'city', 'signup_date', 'plan'],
      input: dataRows.length, clean: clean, rejected: rejected, warnings: warnings, paidTotal: null
    };
  }

  function cleanGeneric(headers, dataRows) {
    var counts = {};
    var outHeaders = headers.map(function (h, idx) {
      var name = normHeader(h) || ('column_' + (idx + 1));
      if (counts[name]) { counts[name]++; name = name + '_' + counts[name]; }
      else counts[name] = 1;
      return name;
    });
    var seen = {}, clean = [], rejected = [];
    dataRows.forEach(function (r, i) {
      var vals = outHeaders.map(function (_, idx) { return String(r[idx] == null ? '' : r[idx]).trim(); });
      if (vals.every(function (v) { return v === ''; })) {
        rejected.push({ label: 'line ' + (i + 2), reason: 'blank row' }); return;
      }
      var key = vals.join('\u0001');
      if (seen[key]) { rejected.push({ label: vals[0] || ('line ' + (i + 2)), reason: 'fully-duplicate row — kept first occurrence' }); return; }
      seen[key] = true;
      var obj = {};
      outHeaders.forEach(function (h, idx) { obj[h] = vals[idx]; });
      clean.push(obj);
    });
    return { mode: 'generic', headers: outHeaders, input: dataRows.length, clean: clean, rejected: rejected, paidTotal: null };
  }

  function clean(text) {
    var delimiter = detectDelimiter(text);
    var rows = parseCsv(text, delimiter).filter(function (r, i, a) {
      return !(i === a.length - 1 && r.length === 1 && r[0] === '');
    });
    if (rows.length < 2) return { error: 'That file has no data rows under a header. Try the messy sample to see the format.' };
    var headers = rows[0], data = rows.slice(1);
    if (data.length > MAX_ROWS) {
      return { error: 'This free demo handles up to ' + MAX_ROWS.toLocaleString('en-US') +
        ' rows per file (yours has ' + data.length.toLocaleString('en-US') +
        '). The $19 Toolkit runs the same rules offline with no row limit.' };
    }
    var normed = headers.map(normHeader);
    function has(aliases) { return normed.some(function (h) { return aliases.indexOf(h) >= 0; }); }
    var looksOrders = has(ORDER_ALIASES.order_id) && has(ORDER_ALIASES.email);
    var looksCustomers = has(['customer_id', 'customer_no']) &&
      (has(CUSTOMER_ALIASES.phone) || has(CUSTOMER_ALIASES.plan));
    var result = looksOrders ? cleanOrders(headers, data)
      : looksCustomers ? cleanCustomers(headers, data)
      : cleanGeneric(headers, data);
    if (!result.error) {
      result.delimiter = delimiter;
      result.beforeHeaders = headers;
      result.before = data.map(function (r) {
        var obj = {};
        headers.forEach(function (h, idx) { obj[h] = r[idx] == null ? '' : r[idx]; });
        return obj;
      });
      result.warnings = result.warnings || [];
    }
    return result;
  }

  function report(result) {
    var lines = ['# CSV Doctor report', '',
      '- Input rows: ' + result.input,
      '- Clean rows: ' + result.clean.length,
      '- Rejected rows: ' + result.rejected.length];
    if (result.paidTotal !== null)
      lines.push('- Paid total (clean rows only): $' + result.paidTotal.toFixed(2));
    lines.push('', '## Rejected rows', '');
    lines = lines.concat(result.rejected.length
      ? result.rejected.map(function (r) { return '- ' + r.label + ': ' + r.reason; })
      : ['- (none)']);
    if (result.warnings && result.warnings.length) {
      lines.push('', '## Warnings (row kept)', '');
      lines = lines.concat(result.warnings.map(function (w) { return '- ' + w.label + ': ' + w.reason; }));
    }
    lines.push('', 'Rejected rows were excluded, not repaired. Missing values were flagged, never invented.');
    return lines.join('\n') + '\n';
  }

  return { parseCsv: parseCsv, detectDelimiter: detectDelimiter, toCsv: toCsv, clean: clean, report: report, parseDate: parseDate, parseAmount: parseAmount, MAX_ROWS: MAX_ROWS };
});
