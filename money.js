/* 金額一律用整數「分」(×100) 計算，避免小數誤差。 */
(function (root) {
'use strict';
var CUR = {
  TWD: { name: '台幣', unit: 100, ref: 1 },
  JPY: { name: '日圓', unit: 100, ref: 0.21 },
  KRW: { name: '韓元', unit: 100, ref: 0.023 },
  USD: { name: '美元', unit: 1, ref: 32 },
  MOP: { name: '澳門幣', unit: 1, ref: 4.0 },
  THB: { name: '泰銖', unit: 1, ref: 0.95 },
  SGD: { name: '新加坡幣', unit: 1, ref: 24 }
};
/* 把 total 按權重分配，以 unit 為最小單位；零頭依餘數大小分配，offset 決定平手時從誰開始。 */
function allocate(total, weights, unit, offset) {
  var ids = Object.keys(weights).filter(function (k) { return weights[k] > 0; });
  var sum = ids.reduce(function (a, k) { return a + weights[k]; }, 0);
  var out = {};
  if (!ids.length || !sum) return out;
  var units = Math.round(total / unit), used = 0;
  var list = ids.map(function (k, i) {
    var exact = units * weights[k] / sum, base = Math.floor(exact + 1e-9);
    used += base;
    return { k: k, base: base, frac: exact - base, order: (i - (offset || 0) % ids.length + ids.length) % ids.length };
  });
  list.sort(function (a, b) { return Math.abs(b.frac - a.frac) > 1e-9 ? b.frac - a.frac : a.order - b.order; });
  for (var i = 0; i < units - used; i++) list[i % list.length].base += 1;
  list.forEach(function (x) { out[x.k] = x.base * unit; });
  return out;
}
function baseTotal(e, base) {
  var unit = CUR[base].unit;
  return Math.round(e.amount * e.rate / unit) * unit;
}
function seed(str) { var h = 0; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h; }
function compute(book) {
  var paid = {}, share = {}, net = {}, unit = CUR[book.base].unit;
  book.people.forEach(function (p) { paid[p.id] = 0; share[p.id] = 0; net[p.id] = 0; });
  book.expenses.filter(function (e) { return !e.deleted; }).forEach(function (e) {
    var t = baseTotal(e, book.base);
    var py = allocate(t, e.payers, unit, seed(e.id));
    var sh = allocate(t, e.split, unit, seed(e.id));
    Object.keys(py).forEach(function (k) { paid[k] += py[k]; });
    Object.keys(sh).forEach(function (k) { share[k] += sh[k]; });
  });
  book.people.forEach(function (p) { net[p.id] = paid[p.id] - share[p.id]; });
  (book.repayments || []).forEach(function (r) { net[r.from] += r.amt; net[r.to] -= r.amt; });
  return { paid: paid, share: share, net: net };
}
function settle(net) {
  var d = [], c = [], out = [];
  Object.keys(net).forEach(function (k) {
    if (net[k] < 0) d.push({ id: k, amt: -net[k] });
    else if (net[k] > 0) c.push({ id: k, amt: net[k] });
  });
  function big(a, b) { return b.amt - a.amt; }
  d.sort(big); c.sort(big);
  for (var i = 0, j = 0; i < d.length && j < c.length;) {
    var t = Math.min(d[i].amt, c[j].amt);
    out.push({ from: d[i].id, to: c[j].id, amt: t });
    d[i].amt -= t; c[j].amt -= t;
    if (!d[i].amt) i++;
    if (!c[j].amt) j++;
  }
  return out;
}
var api = { CUR: CUR, allocate: allocate, baseTotal: baseTotal, compute: compute, settle: settle };
if (typeof module !== 'undefined') module.exports = api; else root.Money = api;
})(this);
