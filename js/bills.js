// Bill proposals page: data/bills.json (from scripts/fetch_knesset_bills.py).
//  - a stage pipeline (how far each bill got), which also filters
//  - search by name, filters by the main sponsor's party, kind of law, and new vs. re-tabled
//  - the most active main sponsors, within the current filters
// Uses esc, fmtDate, partyColor, shortParty, lawNumber, billItem and showItem from government.js.

const PAGE = 30;

// Legislative stages in order, matched on the Knesset's own status text.
const STAGES = [
  { key: "tabled", label: "הונחה על שולחן הכנסת", test: (s) => /הונחה על שולחן הכנסת לדיון מוקדם/.test(s) },
  { key: "prelim", label: "בקריאה טרומית", test: (s) => /דיון מוקדם|קביעת הוועדה המטפלת/.test(s) },
  { key: "first", label: "לקראת קריאה ראשונה", test: (s) => /קריאה ראשונה/.test(s) },
  { key: "final", label: "לקראת קריאה שנייה-שלישית", test: (s) => /שנייה|שלישית/.test(s) && !/התקבלה/.test(s) },
  { key: "passed", label: "התקבלו כחוק", test: (s) => /התקבלה בקריאה שלישית/.test(s) },
];
const STOPPED = { key: "stopped", label: "נעצרו", test: (s) => /נעצרה|הוסרה|נדחתה|לא אושרה/.test(s) };
function stageOf(b) {
  if (STOPPED.test(b.status)) return "stopped";
  return (STAGES.find((st) => st.test(b.status)) || STAGES[1]).key;
}

// Kind of law, from the bill's official name.
const KINDS = [
  { key: "basic", label: "חוק-יסוד", test: (n) => /חוק[- ]יסוד/.test(n) },
  { key: "repeal", label: "ביטול חוק", test: (n) => /\(ביטול\)|ביטול החוק/.test(n) },
  { key: "temp", label: "הוראת שעה", test: (n) => /הוראת שעה/.test(n) },
  { key: "amend", label: "תיקון לחוק קיים", test: (n) => /\(תיקון/.test(n) },
  { key: "new", label: "חוק חדש", test: () => true },
];
const kindOf = (b) => KINDS.find((k) => k.test(b.name)).key;

async function renderBills() {
  const list = document.getElementById("bill-list");
  if (!list) return;
  const data = await (await fetch("data/bills.json?v=20261220k")).json();
  const { bills, people, meta } = data;
  bills.forEach((b) => {
    if (b.prev && !Array.isArray(b.prev)) b.prev = null; // older data format
    b._stage = stageOf(b);
    b._kind = kindOf(b);
  });
  const mainId = (b) => (b.sponsors[0] != null ? String(b.sponsors[0]) : null);
  const mainParty = (b) => people[mainId(b)]?.party || "";
  document.getElementById("bill-collected").textContent = fmtDate(meta.collected);

  const q = document.getElementById("bill-q");
  const partySel = document.getElementById("bill-party");
  const kindSel = document.getElementById("bill-kind");
  const originSel = document.getElementById("bill-origin");
  let stage = null;
  let sponsor = null;
  // bills.html?date=YYYY-MM-DD (from the home page chart) shows the bills tabled that day.
  let day = new URLSearchParams(location.search).get("date");
  let shown = PAGE;

  // Dropdown options, with counts.
  const tally = (fn) => bills.reduce((m, b) => ((m[fn(b)] = (m[fn(b)] || 0) + 1), m), {});
  const parties = tally(mainParty);
  Object.entries(parties)
    .filter(([p]) => p)
    .sort((a, b) => b[1] - a[1])
    .forEach(([p, n]) => partySel.insertAdjacentHTML("beforeend", `<option value="${esc(p)}">${esc(shortParty(p))} (${n})</option>`));
  const kinds = tally((b) => b._kind);
  KINDS.filter((k) => kinds[k.key]).forEach((k) =>
    kindSel.insertAdjacentHTML("beforeend", `<option value="${k.key}">${k.label} (${kinds[k.key]})</option>`)
  );
  const prevCount = bills.filter((b) => b.prev).length;
  originSel.insertAdjacentHTML(
    "beforeend",
    `<option value="new">חדשות (${bills.length - prevCount})</option><option value="prev">הוגשו מחדש (${prevCount})</option>`
  );

  // Everything except the stage, so the pipeline counts follow the other filters.
  function baseFiltered(ignoreSponsor = false) {
    const words = q.value.trim().split(/\s+/).filter(Boolean);
    return bills.filter(
      (b) =>
        words.every((w) => b.name.includes(w)) &&
        (!partySel.value || mainParty(b) === partySel.value) &&
        (!kindSel.value || b._kind === kindSel.value) &&
        (!originSel.value || (originSel.value === "prev" ? !!b.prev : !b.prev)) &&
        (ignoreSponsor || !sponsor || mainId(b) === sponsor) &&
        (!day || b.date === day)
    );
  }

  function drawPipeline(rows) {
    const n = (key) => rows.filter((b) => b._stage === key).length;
    const step = (st) => `<button class="pl-step${n(st.key) ? "" : " is-zero"}" data-stage="${st.key}" aria-pressed="${stage === st.key}">
        <b>${n(st.key)}</b><span>${st.label}</span>
      </button>`;
    document.getElementById("pipeline").innerHTML = `
      <div class="pl-flow">${STAGES.map(step).join('<span class="pl-arrow" aria-hidden="true">←</span>')}</div>
      <div class="pl-side">${step(STOPPED)}</div>`;
    document.querySelectorAll(".pl-step").forEach((b) =>
      b.addEventListener("click", () => {
        stage = stage === b.dataset.stage ? null : b.dataset.stage;
        shown = PAGE;
        draw();
      })
    );
  }

  // Most active main sponsors within the current filters; "X חדשות" separates new bills from re-tabled ones.
  function drawTopSponsors(rows) {
    const by = {};
    rows.forEach((b) => {
      const id = mainId(b);
      if (!id) return;
      by[id] ||= { all: 0, fresh: 0 };
      by[id].all++;
      if (!b.prev) by[id].fresh++;
    });
    let top = Object.entries(by).sort((a, b) => b[1].all - a[1].all).slice(0, 8);
    if (sponsor && !top.some(([id]) => id === sponsor) && by[sponsor]) top = [[sponsor, by[sponsor]], ...top.slice(0, 7)];
    document.getElementById("top-sponsors").innerHTML = top
      .map(([id, c]) => {
        const p = people[id] || {};
        return `<button class="ts" data-id="${id}" aria-pressed="${sponsor === id}" style="--party:${partyColor(p.party)}">
          <b>${c.all}</b>
          <span class="ts-name">${esc(p.name)}</span>
          <span class="ts-party">${esc(shortParty(p.party) || "")}</span>
          <span class="ts-fresh">${c.fresh === c.all ? "כולן חדשות" : c.fresh === 0 ? "כולן הוגשו מחדש" : `${c.fresh} חדשות · ${c.all - c.fresh} הוגשו מחדש`}</span>
        </button>`;
      })
      .join("");
    document.querySelectorAll(".ts").forEach((b) =>
      b.addEventListener("click", () => {
        sponsor = sponsor === b.dataset.id ? null : b.dataset.id;
        shown = PAGE;
        draw();
      })
    );
  }

  function row(b) {
    const it = billItem(b, people, meta);
    const [main, ...rest] = it.sponsorList;
    return `<li><button class="bill-row" data-id="${b.id}">
      <span class="br-top">
        <span class="br-stage st-${b._stage}">${esc(b.status)}</span>
        <span class="br-num">${lawNumber(b.num)}</span>
        ${b.date ? `<span class="br-date">${fmtDate(b.date)}</span>` : ""}
        ${b.prev ? `<span class="br-prev" title="הוגשה כבר בכנסת ה-${b.prev.map((p) => p.knesset).join(" וה-")}">↺ הוגשה מחדש</span>` : ""}
      </span>
      <span class="br-name">${esc(it.short)}</span>
      ${
        main
          ? `<span class="br-by">${esc(main.name)} <span class="ptag" style="--party:${partyColor(main.party)}">${esc(
              shortParty(main.party) || "מפלגה לא ברשומה"
            )}</span>${rest.length ? ` <span class="dy-more">ועוד ${rest.length}</span>` : ""}</span>`
          : ""
      }
    </button></li>`;
  }

  // A bar that says exactly what is filtered, with a ✕ on each filter and a "clear all".
  // It sticks to the top while scrolling, so it's clear the numbers above follow the filter.
  function drawActive(rows) {
    const chips = [];
    if (q.value.trim()) chips.push(["q", `חיפוש: "${q.value.trim()}"`]);
    if (sponsor) chips.push(["sponsor", `יוזם/ת: ${people[sponsor]?.name || ""}`]);
    if (partySel.value) chips.push(["party", `מפלגה: ${shortParty(partySel.value)}`]);
    if (kindSel.value) chips.push(["kind", `סוג: ${KINDS.find((k) => k.key === kindSel.value).label}`]);
    if (originSel.value) chips.push(["origin", originSel.value === "prev" ? "הוגשו מחדש" : "חדשות"]);
    if (stage) chips.push(["stage", `שלב: ${[...STAGES, STOPPED].find((x) => x.key === stage).label}`]);
    if (day) chips.push(["day", `הונחו ב-${fmtDate(day)}`]);
    const bar = document.getElementById("active-bar");
    bar.hidden = !chips.length;
    if (!chips.length) return;
    const again = rows.filter((b) => b.prev).length;
    bar.innerHTML = `<div class="ab-summary"><b>${rows.length}</b> מתוך ${bills.length} הצעות${
      again ? ` · ${again} הוגשו מחדש` : ""
    }</div>
      <div class="ab-chips">${chips
        .map(([k, label]) => `<button class="ab-chip" data-k="${k}" aria-label="הסרת הסינון ${esc(label)}">${esc(label)}<span aria-hidden="true">✕</span></button>`)
        .join("")}</div>
      <button class="ab-clear" id="ab-clear">נקה הכל</button>`;
    bar.querySelectorAll(".ab-chip").forEach((c) =>
      c.addEventListener("click", () => {
        const k = c.dataset.k;
        if (k === "q") q.value = "";
        if (k === "sponsor") sponsor = null;
        if (k === "party") partySel.value = "";
        if (k === "kind") kindSel.value = "";
        if (k === "origin") originSel.value = "";
        if (k === "stage") stage = null;
        if (k === "day") {
          day = null;
          history.replaceState(null, "", "bills.html");
        }
        shown = PAGE;
        draw();
      })
    );
    document.getElementById("ab-clear").addEventListener("click", clearAll);
  }

  // Briefly highlight the numbers that changed, so a new filter is noticed.
  let lastPipeline = "";
  function flashIfChanged() {
    const now = [...document.querySelectorAll(".pl-step b")].map((b) => b.textContent).join(",");
    if (lastPipeline && now !== lastPipeline) {
      document.querySelectorAll(".pl-step").forEach((el) => {
        el.classList.remove("is-flash");
        void el.offsetWidth;
        el.classList.add("is-flash");
      });
    }
    lastPipeline = now;
  }

  function draw() {
    const base = baseFiltered();
    const rows = stage ? base.filter((b) => b._stage === stage) : base;
    drawPipeline(base);
    flashIfChanged();
    drawActive(rows);
    document.getElementById("pl-title").textContent =
      base.length === bills.length ? "שלבי החקיקה – כל ההצעות" : `שלבי החקיקה – ${base.length} ההצעות שבסינון`;
    // The sponsor grid ignores the sponsor choice itself, so the others stay there to switch to.
    const forSponsors = baseFiltered(true);
    drawTopSponsors(stage ? forSponsors.filter((b) => b._stage === stage) : forSponsors);
    list.innerHTML = rows.length
      ? rows.slice(0, shown).map(row).join("")
      : `<li class="bill-empty">לא נמצאו הצעות חוק. נסו מילה אחרת או נקו את הסינון.</li>`;
    list.querySelectorAll(".bill-row").forEach((el) =>
      el.addEventListener("click", () => {
        const b = bills.find((x) => String(x.id) === el.dataset.id);
        const it = billItem(b, people, meta);
        showItem(it, data);
      })
    );
    const active = q.value.trim() || partySel.value || kindSel.value || originSel.value || sponsor || stage || day;
    document.getElementById("bill-count").textContent = active
      ? `${rows.length} מתוך ${bills.length} הצעות${day ? ` · הונחו ב-${fmtDate(day)}` : ""}`
      : `${bills.length} הצעות, מהחדשה לישנה`;
    const more = document.getElementById("bill-more");
    const left = rows.length - Math.min(shown, rows.length);
    more.hidden = left <= 0;
    more.textContent = `הצג עוד ${Math.min(PAGE, left)} (נותרו ${left})`;
  }

  let t;
  q.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      shown = PAGE;
      draw();
    }, 150);
  });
  [partySel, kindSel, originSel].forEach((el) =>
    el.addEventListener("change", () => {
      shown = PAGE;
      draw();
    })
  );
  document.getElementById("bill-more").addEventListener("click", () => {
    shown += PAGE;
    draw();
  });
  function clearAll() {
    q.value = "";
    partySel.value = kindSel.value = originSel.value = "";
    sponsor = stage = day = null;
    history.replaceState(null, "", "bills.html");
    shown = PAGE;
    draw();
  }
  draw();
}

renderBills();
