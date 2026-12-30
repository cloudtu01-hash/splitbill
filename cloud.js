/* Firestore 同步。每筆帳、還款、紀錄各自一份文件，多人同時記帳不會互相覆蓋。 */
(function () {
'use strict';
var cfg = window.FIREBASE_CONFIG;
if (!cfg || !window.firebase) { window.Cloud = null; return; }
firebase.initializeApp(cfg);
var auth = firebase.auth(), db = firebase.firestore();
if (window.FIREBASE_EMULATOR) { auth.useEmulator('http://127.0.0.1:9099'); db.useEmulator('127.0.0.1', 8080); }
else db.enablePersistence({ synchronizeTabs: true }).catch(function () {});
var ready = auth.signInAnonymously(), stops = [], watching = null, creating = {};
function ref(id) { return db.collection('books').doc(id); }
/* 雲端資料可能是任何拿到連結的人寫的，會放進畫面的欄位先檢查格式，不合格就丟掉。 */
function okId(k) { return /^[\w-]{1,80}$/.test(k); }
function okCur(c) { return Object.prototype.hasOwnProperty.call(window.Money.CUR, c); }
function num(v) { return typeof v === 'number' && isFinite(v) && v >= 0; }
function okMap(m) { return !!m && Object.keys(m).every(function (k) { return okId(k) && num(m[k]); }); }
var CHECK = {
  expenses: function (x) { return okCur(x.cur) && num(x.amount) && num(x.rate) && okMap(x.payers) && okMap(x.split) && typeof x.date === 'string'; },
  repayments: function (x) { return okId(x.from) && okId(x.to) && num(x.amt); },
  log: function () { return true; }
};
function docs(snap, coll) { return snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }).filter(function (x) { return okId(x.id) && CHECK[coll](x); }); }
window.Cloud = {
  newId: function () { return db.collection('books').doc().id; },
  create: function (book) {
    var people = {};
    book.people.forEach(function (p, i) { people[p.id] = { name: p.name, order: i }; });
    return (creating[book.id] = ready.then(function () { return ref(book.id).set({ name: book.name, base: book.base, people: people }); }));
  },
  put: function (bookId, coll, item) { return ready.then(function () { return ref(bookId).collection(coll).doc(item.id).set(item); }); },
  remove: function (bookId, coll, id) { return ready.then(function () { return ref(bookId).collection(coll).doc(id).delete(); }); },
  /* 只更新單一成員欄位，兩個人同時新增或改名不會互蓋。 */
  person: function (bookId, p, order) {
    var u = {}; u['people.' + p.id] = { name: p.name, order: order };
    return ready.then(function () { return ref(bookId).update(u); });
  },
  watch: function (bookId, onData, onError) {
    if (watching === bookId) return;
    stops.forEach(function (s) { s(); }); stops = []; watching = bookId;
    /* 自己剛建立的帳本，等寫入確認後才訂閱，避免讀到寫入前的舊結果。 */
    (creating[bookId] || ready).then(function () {
      if (watching !== bookId) return;
      var tries = 0, unsub;
      /* 連結比帳本早到時，重新訂閱幾次再判定找不到。 */
      function listen() {
        unsub = ref(bookId).onSnapshot(function (s) {
        if (!s.exists) {
          if (s.metadata.fromCache) return;
          if (tries++ >= 5) return onError({ code: 'not-found' });
          unsub();
          setTimeout(function () { if (watching === bookId) listen(); }, 2000);
          return;
        }
        var x = s.data();
        if (!okCur(x.base)) return;
        var people = Object.keys(x.people || {}).filter(okId).map(function (k) { return { id: k, name: x.people[k].name, order: x.people[k].order }; })
          .sort(function (a, b) { return a.order - b.order || (a.id < b.id ? -1 : 1); });
        onData({ name: x.name, base: x.base, people: people, ready: true, synced: true });
        }, onError);
      }
      listen();
      stops.push(function () { unsub(); });
      stops.push(ref(bookId).collection('expenses').onSnapshot(function (s) { onData({ expenses: docs(s, 'expenses') }); }, onError));
      stops.push(ref(bookId).collection('repayments').onSnapshot(function (s) { onData({ repayments: docs(s, 'repayments') }); }, onError));
      stops.push(ref(bookId).collection('log').orderBy('ts', 'desc').limit(100).onSnapshot(function (s) { onData({ log: docs(s, 'log') }); }, onError));
    }).catch(onError);
  },
  stop: function () { stops.forEach(function (s) { s(); }); stops = []; watching = null; }
};
})();
