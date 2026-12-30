(function () {
'use strict';
var M = window.Money, CUR = M.CUR, KEY = 'splitbill-proto-v1';
var CATS = ['餐飲', '交通', '住宿', '門票', '購物', '其他'];
var $ = function (s) { return document.querySelector(s); };
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function today() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
function fmt(c) { return (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
function money(c, cur) { return cur + ' ' + fmt(c); }
function refRate(cur, base) { return Number((CUR[cur].ref / CUR[base].ref).toPrecision(4)); }
function toCents(v) { var n = Number(String(v).replace(/[,，\s]/g, '')); return isFinite(n) ? Math.round(n * 100) : NaN; }

function sample() {
  var p = ['我', '阿明', '小美', '阿傑'].map(function (n, i) { return { id: 'p' + (i + 1), name: n }; });
  var all = { p1: 1, p2: 1, p3: 1, p4: 1 };
  return { id: 'demo', name: '東京五天（範例）', base: 'TWD', people: p, me: 'p1', repayments: [], log: [], expenses: [
    { id: 'e1', title: '民宿兩晚', date: today(), cat: '住宿', amount: 4800000, cur: 'JPY', rate: 0.21, payers: { p1: 3000000, p2: 1800000 }, split: all, mode: 'equal' },
    { id: 'e2', title: '燒肉晚餐', date: today(), cat: '餐飲', amount: 1860000, cur: 'JPY', rate: 0.21, payers: { p3: 1860000 }, split: all, mode: 'equal' }] };
}
var data, saveOk = true;
try { data = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (!data || !data.books || !data.books.length) data = { books: [sample()], cur: 'demo' };
var tab = 'list', draft = null, error = '', toastT;
var Cloud = window.Cloud, fetched = {};
function syncFail(e) { toast(e && e.code === 'permission-denied' ? '沒有權限寫入，請確認 Firebase 規則。' : '同步失敗，請檢查網路後再試。'); }
/* 雲端帳本才上傳；單機帳本（含範例）只存在本機。 */
function push(method) { var b = book(); if (Cloud && b.cloud) Cloud[method].apply(null, [b.id].concat([].slice.call(arguments, 1))).catch(syncFail); }
function watch() {
  if (!Cloud) return;
  var b = book();
  if (!b.cloud) return Cloud.stop();
  Cloud.watch(b.id, function (patch) {
    Object.keys(patch).forEach(function (k) { b[k] = patch[k]; });
    save();
    if (book() !== b) return;
    /* 正在打字時不重畫，避免游標跳掉 */
    var a = document.activeElement;
    if (!(a && a.tagName === 'INPUT' && a.type !== 'checkbox' && $('#view').contains(a))) render();
  }, function (e) { toast(e && e.code === 'not-found' ? '找不到這本帳，請確認邀請連結是否完整。' : '讀取帳本失敗，請重新整理。'); });
}
/* 邀請連結：網址後面的 #b=帳本ID */
function openInvite() {
  var m = /^#b=([A-Za-z0-9]{20})$/.exec(location.hash);
  if (!m || !Cloud) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (!data.books.some(function (x) { return x.id === m[1]; })) {
    data.books.push({ id: m[1], cloud: true, name: '載入中…', base: 'TWD', people: [], me: '', expenses: [], repayments: [], log: [] });
    tab = 'people';
  }
  data.cur = m[1]; draft = null; save();
}
function inviteUrl() { return location.origin + location.pathname + '#b=' + book().id; }
/* 參考匯率：抓不到就沿用示意值，使用者永遠可以手動改。 */
function fetchRate(cur, base) {
  var key = base.toLowerCase();
  var p = fetched[key] || (fetched[key] = fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/' + key + '.min.json').then(function (r) { if (!r.ok) throw r; return r.json(); }));
  p.then(function (j) {
    var v = j[key][cur.toLowerCase()];
    if (!(v > 0) || !draft || draft.cur !== cur || draft.rateTouched || draft.id) return;
    draft.rate = Number((1 / v).toPrecision(5)); draft.rateDate = /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : '';
    var el = $('#f-rate'); if (el) { el.value = draft.rate; $('#rateSrc').textContent = '參考匯率（' + j.date + '），可改成你實際換匯的匯率。'; conv(); }
  }).catch(function () { delete fetched[key]; });
}
function book() { return data.books.filter(function (b) { return b.id === data.cur; })[0] || data.books[0]; }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch (e) { if (saveOk) toast('這個瀏覽器無法儲存，關閉頁面後資料會消失。'); saveOk = false; }
}
function toast(m) { var t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 5000); }
function nm(id) { var p = book().people.filter(function (x) { return x.id === id; })[0]; return p ? p.name : '（未知）'; }
function log(text) {
  var b = book(), item = { id: uid(), ts: Date.now(), at: new Date().toLocaleString('zh-TW', { hour12: false }), who: nm(b.me), text: text };
  b.log.unshift(item); b.log.length = Math.min(b.log.length, 100); push('put', 'log', item);
}

function newDraft(e) {
  var b = book(), d = { id: null, title: '', date: today(), cat: '餐飲', amount: '', cur: b.base, rate: 1, mode: 'equal', payers: {}, vals: {}, on: {} };
  b.people.forEach(function (p) { d.on[p.id] = true; });
  d.payers[b.me] = '';
  if (e) {
    d.id = e.id; d.title = e.title; d.date = e.date; d.cat = e.cat; d.amount = String(e.amount / 100); d.cur = e.cur; d.rate = e.rate; d.mode = e.mode;
    d.payers = {}; Object.keys(e.payers).forEach(function (k) { d.payers[k] = String(e.payers[k] / 100); });
    d.on = {}; Object.keys(e.split).forEach(function (k) { d.on[k] = true; d.vals[k] = e.mode === 'exact' ? String(e.split[k] / 100) : String(e.split[k]); });
  }
  return d;
}
/* 驗證並轉成要儲存的格式；有錯回傳字串。 */
function build(d) {
  var amount = toCents(d.amount), payers = {}, split = {}, sum = 0, keys = Object.keys(d.payers);
  if (!(amount > 0) || amount > 1e12) return '請輸入大於 0 的金額。';
  if (!(Number(d.rate) > 0)) return '匯率要大於 0。';
  if (!keys.length) return '請至少選一位付款人。';
  if (keys.length === 1) payers[keys[0]] = amount;
  else {
    for (var i = 0; i < keys.length; i++) { var v = toCents(d.payers[keys[i]] || 0); if (!(v > 0)) return '請填每位付款人實付的金額。'; payers[keys[i]] = v; sum += v; }
    if (sum !== amount) return '付款人加總是 ' + fmt(sum) + '，和總金額 ' + fmt(amount) + ' 差 ' + fmt(Math.abs(amount - sum)) + '。';
  }
  var people = book().people.filter(function (p) { return d.on[p.id]; });
  if (!people.length) return '請至少選一位分攤的人。';
  var s = 0;
  for (var j = 0; j < people.length; j++) {
    var id = people[j].id, raw = d.vals[id];
    if (d.mode === 'equal') split[id] = 1;
    else if (d.mode === 'exact') { var c = toCents(raw || 0); if (!(c >= 0)) return '分攤金額格式不正確。'; split[id] = c; s += c; }
    else { var w = raw === undefined || raw === '' ? 1 : Number(raw); if (!(w >= 0)) return '份數要是 0 以上的數字。'; split[id] = w; s += w; }
  }
  if (d.mode === 'exact' && s !== amount) return '分攤加總是 ' + fmt(s) + '，和總金額 ' + fmt(amount) + ' 差 ' + fmt(Math.abs(amount - s)) + '。';
  if (d.mode === 'shares' && !s) return '份數不能全部是 0。';
  return { id: d.id || uid(), title: d.title.trim() || d.cat, date: d.date || today(), cat: d.cat, amount: amount, cur: d.cur, rate: Number(d.rate), payers: payers, split: split, mode: d.mode };
}

function opts(list, sel, label) { return list.map(function (v) { return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(label ? label(v) : v) + '</option>'; }).join(''); }
function curLabel(c) { return CUR[c].name + ' ' + c; }

function viewList() {
  var b = book(), live = b.expenses.filter(function (e) { return !e.deleted; }), gone = b.expenses.filter(function (e) { return e.deleted; });
  live.sort(function (a, c) { return c.date.localeCompare(a.date); });
  var h = live.map(function (e) {
    return '<article class="card"><div class="row"><h2>' + esc(e.title) + '</h2><span class="num">' + money(e.amount, e.cur) + '</span></div>' +
      '<div class="sub">' + esc(e.date) + ' · ' + esc(e.cat) + (e.cur !== b.base ? ' · 約 ' + money(M.baseTotal(e, b.base), b.base) + '（匯率 ' + e.rate + '）' : '') +
      '<br>' + esc(Object.keys(e.payers).map(nm).join('、')) + ' 付款，' + Object.keys(e.split).filter(function (k) { return e.split[k] > 0; }).length + ' 人分攤</div>' +
      '<div class="row"><button type="button" data-act="edit" data-id="' + e.id + '">修改</button><button type="button" data-act="del" data-id="' + e.id + '">刪除</button></div></article>';
  }).join('') || '<p class="card">還沒有帳目。到「記一筆」新增第一筆費用。</p>';
  if (gone.length) h += '<h2>已刪除</h2>' + gone.map(function (e) { return '<div class="card row gone"><span>' + esc(e.title) + ' ' + money(e.amount, e.cur) + '</span><button type="button" data-act="restore" data-id="' + e.id + '">復原</button></div>'; }).join('');
  if (b.log.length) h += '<h2>異動紀錄</h2><div class="card">' + b.log.slice(0, 20).map(function (l) { return '<div class="sub">' + esc(l.at + '　' + l.who + ' ' + l.text) + '</div>'; }).join('') + '</div>';
  return h;
}
function viewForm() {
  if (!book().me) return '<p class="card">請先到「成員」選「我是誰」。</p>';
  var b = book(), d = draft || (draft = newDraft()), many = Object.keys(d.payers).length > 1;
  var payers = b.people.map(function (p) {
    var on = d.payers[p.id] !== undefined;
    return '<label class="who"><input type="checkbox" id="pay-' + p.id + '" data-payer="' + p.id + '"' + (on ? ' checked' : '') + '><span>' + esc(p.name) + '</span>' +
      (on && many ? '<input inputmode="decimal" id="payamt-' + p.id + '" data-payamt="' + p.id + '" value="' + esc(d.payers[p.id]) + '" placeholder="實付" aria-label="' + esc(p.name) + ' 實付金額">' : '<span></span>') + '</label>';
  }).join('');
  var split = b.people.map(function (p) {
    var on = !!d.on[p.id];
    return '<label class="who"><input type="checkbox" id="on-' + p.id + '" data-on="' + p.id + '"' + (on ? ' checked' : '') + '><span>' + esc(p.name) + '</span>' +
      (on && d.mode !== 'equal' ? '<input inputmode="decimal" id="val-' + p.id + '" data-val="' + p.id + '" value="' + esc(d.vals[p.id] || '') + '" placeholder="' + (d.mode === 'exact' ? '金額' : '1 份') + '" aria-label="' + esc(p.name) + (d.mode === 'exact' ? ' 分攤金額' : ' 份數') + '">' : '<span></span>') + '</label>';
  }).join('');
  return '<form id="form" novalidate><div class="card">' +
    '<label class="f">項目<input id="f-title" data-f="title" maxlength="40" value="' + esc(d.title) + '" placeholder="例如：晚餐"></label>' +
    '<div class="two"><label class="f">日期<input type="date" id="f-date" data-f="date" value="' + esc(d.date) + '"></label><label class="f">分類<select id="f-cat" data-f="cat">' + opts(CATS, d.cat) + '</select></label></div>' +
    '<div class="two"><label class="f">幣別<select id="f-cur" data-f="cur">' + opts(Object.keys(CUR), d.cur, curLabel) + '</select></label><label class="f">金額<input id="f-amount" data-f="amount" inputmode="decimal" value="' + esc(d.amount) + '"></label></div>' +
    (d.cur !== b.base ? '<label class="f">匯率（1 ' + d.cur + ' = 多少 ' + b.base + '）<input id="f-rate" data-f="rate" inputmode="decimal" value="' + esc(d.rate) + '"></label><p class="sub" id="rateSrc">' + (d.rateDate ? '參考匯率（' + esc(d.rateDate) + '），可改成你實際換匯的匯率。' : '目前是預估匯率，可改成你實際換匯的匯率。') + '</p><p class="sub" id="conv"></p>' : '') +
    '</div><div class="card"><h2>誰付的（可多選）</h2>' + payers + '</div>' +
    '<div class="card"><h2>怎麼分</h2><div class="row">' + [['equal', '均分'], ['exact', '指定金額'], ['shares', '按份數']].map(function (m) { return '<button type="button" data-act="mode" data-id="' + m[0] + '" aria-pressed="' + (d.mode === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' + split + '</div>' +
    (error ? '<p class="err" role="alert">' + esc(error) + '</p>' : '') +
    '<button class="main" type="submit">' + (d.id ? '儲存修改' : '加入這筆') + '</button>' + (d.id ? '<button type="button" data-act="cancel">取消</button>' : '') + '</form>';
}
function resultText() {
  var b = book(), tx = M.settle(M.compute(b).net);
  return b.name + ' 分帳結算\n' + (tx.length ? tx.map(function (t) { return nm(t.from) + ' → ' + nm(t.to) + '：' + money(t.amt, b.base); }).join('\n') : '大家已結清。');
}
function viewSettle() {
  var b = book(), r = M.compute(b), tx = M.settle(r.net);
  var h = (tx.length ? tx.map(function (t, i) {
    return '<div class="card ticket"><div class="row"><span>' + esc(nm(t.from)) + ' 付給 ' + esc(nm(t.to)) + '</span><span class="num">' + money(t.amt, b.base) + '</span></div><button type="button" data-act="repay" data-id="' + i + '">標記已還款</button></div>';
  }).join('') : '<p class="card">大家已結清，不用轉帳。</p>');
  if (b.repayments.length) h += '<h2>已還款</h2>' + b.repayments.map(function (x) { return '<div class="card row"><span>' + esc(nm(x.from)) + ' → ' + esc(nm(x.to)) + ' ' + money(x.amt, b.base) + '</span><button type="button" data-act="unrepay" data-id="' + x.id + '">取消</button></div>'; }).join('');
  h += '<h2>每個人（' + b.base + '）</h2><div class="card">' + b.people.map(function (p) {
    var n = r.net[p.id];
    return '<div><div class="row"><span>' + esc(p.name) + '</span><span class="num ' + (n > 0 ? 'pos' : n < 0 ? 'neg' : '') + '">' + (n > 0 ? '應收 ' + fmt(n) : n < 0 ? '應付 ' + fmt(-n) : '已結清') + '</span></div><div class="sub">已付 ' + fmt(r.paid[p.id]) + '　應分攤 ' + fmt(r.share[p.id]) + '</div></div>';
  }).join('') + '</div>';
  return h + '<div class="row"><a class="btn" target="_blank" rel="noopener" href="https://line.me/R/msg/text/?' + encodeURIComponent(resultText()) + '">用 LINE 傳結果</a><button type="button" data-act="copy">複製結算文字</button></div>';
}
function viewPeople() {
  var b = book();
  if (b.cloud && !b.ready && !b.people.length) return '<p class="card">帳本載入中…</p>';
  var invite = b.cloud && !b.synced ? '<p class="card">帳本上傳中，完成後會出現邀請連結。</p>' : b.cloud ? '<div class="card"><h2>邀請朋友</h2><p class="sub">拿到連結的人都能看和改這本帳，請只傳給同行的人。</p><div class="row"><a class="btn" target="_blank" rel="noopener" href="https://line.me/R/msg/text/?' + encodeURIComponent('一起記「' + b.name + '」的帳：\n' + inviteUrl()) + '">用 LINE 邀請</a><button type="button" data-act="link">複製連結</button></div></div>'
    : '<p class="sub">這是單機帳本，只存在這支裝置。' + (Cloud ? '要和朋友共用，請建立新帳本。' : '') + '</p>';
  return '<div class="card"><label class="f">我是誰<select id="me">' + (b.me ? '' : '<option value="" selected>請選擇你的名字</option>') + opts(b.people.map(function (p) { return p.id; }), b.me, nm) + '</select></label></div>' +
    '<div class="card"><h2>成員</h2>' + b.people.map(function (p, i) { return '<input id="name-' + p.id + '" data-name="' + p.id + '" maxlength="12" value="' + esc(p.name) + '" aria-label="第 ' + (i + 1) + ' 位成員">'; }).join('') +
    '<button type="button" data-act="addperson">新增成員</button></div>' + invite;
}
function viewNewBook() {
  return '<form id="bookform" class="card"><h2>新帳本</h2><label class="f">名稱<input id="b-name" maxlength="30" placeholder="例如：首爾跨年"></label>' +
    '<label class="f">結算幣別<select id="b-base">' + opts(Object.keys(CUR), 'TWD', curLabel) + '</select></label>' +
    '<label class="f">成員（用逗號分開，至少 2 位）<input id="b-people" placeholder="我，阿明，小美"></label>' +
    (error ? '<p class="err" role="alert">' + esc(error) + '</p>' : '') + '<button class="main" type="submit">建立帳本</button></form>';
}
function conv() {
  var el = $('#conv'); if (!el || !draft) return;
  var a = toCents(draft.amount), r = Number(draft.rate), b = book();
  el.textContent = a > 0 && r > 0 ? '約 ' + money(M.baseTotal({ amount: a, rate: r }, b.base), b.base) : '';
}
function render() {
  var b = book(); data.cur = b.id;
  watch();
  $('#bookSel').innerHTML = opts(data.books.map(function (x) { return x.id; }), b.id, function (id) { return data.books.filter(function (x) { return x.id === id; })[0].name; });
  var total = b.expenses.filter(function (e) { return !e.deleted; }).reduce(function (a, e) { return a + M.baseTotal(e, b.base); }, 0);
  $('#hero').innerHTML = '<p class="total">' + money(total, b.base) + '</p><p class="sub">總支出 · ' + b.people.length + ' 人</p>';
  $('#tabs').innerHTML = [['list', '帳目'], ['form', '記一筆'], ['settle', '結算'], ['people', '成員']].map(function (t) { return '<button type="button" data-act="tab" data-id="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
  $('#view').innerHTML = { list: viewList, form: viewForm, settle: viewSettle, people: viewPeople, newbook: viewNewBook }[tab]();
  conv();
}
function go(t) { tab = t; error = ''; render(); }

document.addEventListener('click', function (ev) {
  var t = ev.target.closest('[data-act]'); if (!t) return;
  var a = t.dataset.act, id = t.dataset.id, b = book();
  var e = b.expenses.filter(function (x) { return x.id === id; })[0];
  if (a === 'tab') { if (id === 'form' && draft && draft.id) draft = null; go(id); }
  else if (a === 'newbook') go('newbook');
  else if (a === 'edit') { draft = newDraft(e); go('form'); }
  else if (a === 'cancel') { draft = null; go('list'); }
  else if (a === 'del' || a === 'restore') { e.deleted = a === 'del'; push('put', 'expenses', e); log((e.deleted ? '刪除了 ' : '復原了 ') + e.title); save(); render(); }
  else if (a === 'mode') { draft.mode = id; draft.vals = {}; error = ''; render(); }
  else if (a === 'repay') { var x = M.settle(M.compute(b).net)[Number(id)]; x.id = [x.from, x.to, x.amt, b.repayments.length].join('_'); b.repayments.push(x); push('put', 'repayments', x); log('標記 ' + nm(x.from) + ' 已還 ' + nm(x.to) + ' ' + money(x.amt, b.base)); save(); render(); }
  else if (a === 'unrepay') { b.repayments = b.repayments.filter(function (r) { return r.id !== id; }); push('remove', 'repayments', id); log('取消一筆還款'); save(); render(); }
  else if (a === 'addperson') { if (b.people.length >= 20) return toast('最多 20 人。'); var np = { id: uid(), name: '朋友' + (b.people.length + 1) }; b.people.push(np); push('person', np, Date.now()); draft = null; log('新增了一位成員'); save(); render(); }
  else if (a === 'link') {
    try { navigator.clipboard.writeText(inviteUrl()).then(function () { toast('已複製邀請連結。'); }, function () { toast(inviteUrl()); }); } catch (er) { toast(inviteUrl()); }
  }
  else if (a === 'copy') {
    var fail = function () { toast('無法自動複製，請改用 LINE 傳送。'); };
    try { navigator.clipboard.writeText(resultText()).then(function () { toast('已複製結算文字。'); }, fail); } catch (er) { fail(); }
  }
});
document.addEventListener('input', function (ev) {
  var t = ev.target, k = t.dataset;
  if (k.name) { var p = book().people.filter(function (x) { return x.id === k.name; })[0]; p.name = t.value.trim() || '未命名'; save(); return; }
  if (!draft) return;
  if (k.f) draft[k.f] = t.value;
  if (k.f === 'rate') { draft.rateTouched = true; draft.rateDate = ''; }
  if (k.payamt) draft.payers[k.payamt] = t.value;
  if (k.val) draft.vals[k.val] = t.value;
  conv();
});
document.addEventListener('change', function (ev) {
  var t = ev.target, k = t.dataset;
  if (t.id === 'bookSel') { data.cur = t.value; draft = null; save(); go('list'); }
  else if (t.id === 'me') { book().me = t.value; draft = null; save(); }
  else if (k.name) {
    var i = book().people.map(function (x) { return x.id; }).indexOf(k.name);
    push('person', book().people[i], book().people[i].order !== undefined ? book().people[i].order : i); render();
  }
  else if (k.f === 'cur') { draft.cur = t.value; draft.rate = refRate(t.value, book().base); draft.rateDate = ''; draft.rateTouched = false; render(); if (t.value !== book().base) fetchRate(t.value, book().base); }
  else if (k.payer) { if (t.checked) draft.payers[k.payer] = ''; else delete draft.payers[k.payer]; render(); }
  else if (k.on) { draft.on[k.on] = t.checked; render(); }
});
document.addEventListener('submit', function (ev) {
  ev.preventDefault();
  if (ev.target.id === 'bookform') {
    var names = $('#b-people').value.split(/[,，、]/).map(function (s) { return s.trim().slice(0, 12); }).filter(Boolean);
    if (names.length < 2 || names.length > 20) {
      var el = ev.target.querySelector('.err') || ev.target.appendChild(document.createElement('p'));
      el.className = 'err'; el.textContent = '成員要 2 到 20 位。'; return;
    }
    var people = names.map(function (n) { return { id: uid(), name: n }; });
    var nb = { id: uid(), name: $('#b-name').value.trim() || '新帳本', base: $('#b-base').value, people: people, me: people[0].id, expenses: [], repayments: [], log: [] };
    if (Cloud) { nb.id = Cloud.newId(); nb.cloud = true; nb.ready = true; }
    data.books.push(nb); data.cur = nb.id; draft = null; save();
    if (Cloud) Cloud.create(nb).catch(syncFail);
    go(Cloud ? 'people' : 'list'); return;
  }
  var r = build(draft), b = book();
  if (typeof r === 'string') { error = r; render(); return; }
  var i = b.expenses.map(function (e) { return e.id; }).indexOf(r.id);
  if (i < 0) b.expenses.push(r); else { r.deleted = !!b.expenses[i].deleted; b.expenses[i] = r; }
  push('put', 'expenses', r);
  log((i < 0 ? '新增了 ' : '修改了 ') + r.title);
  draft = null; save(); go('list');
});
openInvite();
window.addEventListener('hashchange', function () { openInvite(); render(); });
render();
})();
