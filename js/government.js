// Renders data/government.json:
//  - government.html: stats, a horizontal clickable timeline, a pop-up per item (incl. unpublished decision numbers), members
//  - index.html:      the latest items as short links
// Every item shows the official record it came from, with a link.

const KIND = {
  decision: { label: "החלטת ממשלה", cls: "kind-decision" },
  law: { label: "חוק בכנסת", cls: "kind-law" },
  event: { label: "אירוע", cls: "kind-event" },
  gap: { label: "לא פורסמה", cls: "kind-gap" },
  bill: { label: "הצעת חוק", cls: "kind-bill" },
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${+d}.${+m}.${y}`;
};
const fmtShort = (iso) => {
  const [, m, d] = iso.split("-");
  return `${+d}.${+m}`;
};

const itemNumber = (it) =>
  it.kind === "decision" ? `החלטה מס' ${it.number}` : it.kind === "law" ? lawNumber(it.number) : it.kind === "bill" ? lawNumber(it.num) : "";

// "פ/102/26": keep the Hebrew letter first and the digits in reading order.
function lawNumber(n) {
  const [letter, ...rest] = n.split("/");
  return `${esc(letter)}/<bdi dir="ltr">${esc(rest.join("/"))}</bdi>`;
}

function sourceLine(src) {
  return `<div class="source">
    <span class="badge badge-official">מקור רשמי</span>
    <a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.label)} ↗</a>
  </div>`;
}

function field(label, value) {
  return value ? `<div class="field"><span class="label">${esc(label)}</span><span class="value">${esc(value)}</span></div>` : "";
}

function head(it) {
  const k = KIND[it.kind];
  const num = itemNumber(it);
  return `<div class="item-head">
    <span class="kind ${k.cls}">${k.label}</span>
    <span class="muted small">${fmtDate(it.date)}${num ? " · " + num : ""}</span>
  </div>`;
}

// One fixed colour per party, everywhere on the site; parties not listed get a stable colour from the palette.
const PARTY_COLORS = {
  "ישר!": "#0f766e",
  "ביחד בראשות נפתלי בנט": "#1d4ed8",
  "ישראל ביתנו בראשות אביגדור ליברמן": "#c2410c",
  "הדמוקרטים": "#be123c",
  "יהדות התורה": "#334155",
};
const PALETTE = ["#7c3aed", "#15803d", "#a16207", "#0e7490", "#9d174d", "#4d7c0f", "#b45309", "#475569", "#0369a1", "#86198f"];
function partyColor(p) {
  if (!p) return "var(--ink-faint)";
  if (PARTY_COLORS[p]) return PARTY_COLORS[p];
  let h = 0;
  for (const ch of p) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
const shortParty = (p) => (p ? p.split(/ בראשות | בהנהגת /)[0] : null);

// ---------- Bills (data/bills.json) ----------
// "הצעת חוק X (תיקון – Y), התשפ"ז–2026" → "X (תיקון – Y)"
const shortBillName = (n) =>
  n.replace(/^הצעת\s+/, "").replace(/,?\s*התש[א-ת"״׳']+\s*[-–]\s*\d{4}\s*$/, "").trim();

// Turns a bill into an item for the timeline and the shared pop-up.
function billItem(b, people, meta) {
  return {
    id: `pb-${b.id}`,
    kind: "bill",
    date: b.date || meta.collected,
    num: b.num,
    short: shortBillName(b.name),
    title: b.name,
    status: b.status,
    sponsorList: b.sponsors.map((id) => ({ name: people[id]?.name || "", party: people[id]?.party || null })),
    history: Array.isArray(b.prev) ? { earlier: b.prev, now: b, url: meta.billUrl, note: meta.prevNote } : null,
    source: { label: "מאגר החקיקה הלאומי – הכנסת", url: meta.billUrl + b.id },
  };
}
let billsCache = null;
const loadBills = async () => (billsCache ||= await (await fetch("data/bills.json?v=20261220n")).json());

// Sponsors as "name · party" chips, main sponsor first.
function sponsorChips(list) {
  return `<div class="sponsor-chips">${list
    .map(
      (p, i) => `<span class="sc${i === 0 ? " sc-main" : ""}"><i class="pdot" style="--party:${partyColor(p.party)}"></i><span class="sc-name">${esc(
        p.name
      )}</span><small>${esc(shortParty(p.party) || "מפלגה לא ברשומה")}</small></span>`
    )
    .join("")}</div>`;
}

// Today's date in Israel (YYYY-MM-DD), whatever time zone the visitor's device is set to.
const SITE_TIMEZONE = "Asia/Jerusalem";
function israelTodayIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SITE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function loadData() {
  const res = await fetch("data/government.json");
  return res.json();
}

// ---------- Item pop-up (shared by the home and government pages) ----------
// opts.head / opts.foot: content pinned above and below a scrolling middle (for long lists).
function openDialog(bodyHtml, opts = {}) {
  const dlg = document.getElementById("popup");
  if (!dlg.dataset.ready) {
    // Clicking the dimmed background closes the pop-up.
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
    enableSwipeToClose(dlg);
    dlg.dataset.ready = "1";
  }
  const framed = !!(opts.head || opts.foot);
  dlg.classList.toggle("framed", framed);
  const back = opts.back ? `<button class="popup-back">→ ${esc(opts.back.label)}</button>` : "";
  if (back) bodyHtml = back + bodyHtml;
  dlg.innerHTML = framed
    ? `<article class="popup-body framed-body"><button class="popup-close" aria-label="סגירה">✕</button>
        <div class="pop-head">${opts.head || ""}</div>
        <div class="pop-scroll">${bodyHtml}</div>
        ${opts.foot ? `<div class="pop-foot">${opts.foot}</div>` : ""}
      </article>`
    : `<article class="popup-body"><button class="popup-close" aria-label="סגירה">✕</button>${bodyHtml}</article>`;
  dlg.querySelector(".popup-close").addEventListener("click", () => dlg.close());
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  dlg.querySelector(".pop-scroll")?.scrollTo(0, 0);
  if (opts.back) dlg.querySelector(".popup-back").addEventListener("click", opts.back.go);
  return dlg;
}

// On a phone the pop-up is a bottom sheet: dragging it down (from its top, or when its
// content is scrolled to the top) closes it; a short drag springs back.
function enableSwipeToClose(dlg) {
  let startY = null;
  let dy = 0;
  const scroller = () => dlg.querySelector(".pop-scroll") || dlg;
  dlg.addEventListener(
    "touchstart",
    (e) => {
      if (!window.matchMedia("(max-width: 720px)").matches) return;
      const inHead = e.target.closest(".pop-head") || e.target === dlg.querySelector(".popup-body");
      if (!inHead && scroller().scrollTop > 0) return;
      startY = e.touches[0].clientY;
      dy = 0;
      dlg.style.transition = "none";
    },
    { passive: true }
  );
  dlg.addEventListener(
    "touchmove",
    (e) => {
      if (startY === null) return;
      dy = e.touches[0].clientY - startY;
      if (dy > 0) {
        dlg.style.transform = `translateY(${dy}px)`;
        if (e.cancelable) e.preventDefault();
      }
    },
    { passive: false }
  );
  dlg.addEventListener("touchend", () => {
    if (startY === null) return;
    startY = null;
    dlg.style.transition = "transform .2s ease-out";
    if (dy > Math.min(140, dlg.offsetHeight * 0.25)) {
      dlg.style.transform = "translateY(100%)";
      setTimeout(() => {
        dlg.close();
        dlg.style.transform = "";
        dlg.style.transition = "";
      }, 200);
    } else {
      dlg.style.transform = "";
    }
  });
}

function showItem(it, data, opts = {}) {
  let body;
  if (it.kind === "gap") {
    body = `<div class="item-head"><span class="kind kind-gap">לא פורסמה</span><span class="muted small">החלטה מס' ${it.number}</span></div>
      <h2>${esc(it.short)}</h2>
      <p>${esc(data.gapNote)}</p>
      ${field("מועד משוער", it.dateRange)}
      ${field("נבדק לאחרונה", fmtDate(it.checked))}
      <div class="source">
        <span class="badge badge-gap">לא מופיעה במקור</span>
        <a href="${esc(it.source.url)}" target="_blank" rel="noopener">${esc(it.source.label)} ↗</a>
      </div>`;
  } else {
    body = `${head(it)}
      <h2>${esc(it.short)}</h2>
      ${it.summary ? `<p>${esc(it.summary)}</p>` : ""}
      ${field("תקציב", it.budget)}
      ${field("שם רשמי", it.title !== it.short ? it.title : null)}
      ${field("גורם מבצע", it.executor)}
      ${field("סטטוס", it.status)}
      ${field("תחילת תוקף", it.inForce && fmtDate(it.inForce))}
      ${field("פרסום ברשומות", it.publication)}
      ${
        it.sponsorList
          ? `<div class="field"><span class="label">יוזמים (היוזם/ת הראשי/ת ראשון/ה)</span>${sponsorChips(it.sponsorList)}</div>`
          : field("יוזמים", it.sponsors && it.sponsors.join(", "))
      }
      ${
        it.history
          ? `<div class="field"><span class="label">הוגשה מחדש – ההיסטוריה של ההצעה</span>
              <ol class="bill-history">${it.history.earlier
                .map(
                  (h) => `<li><b>הכנסת ה-${h.knesset}</b>
                    <span>${h.date ? `הוגשה ${fmtDate(h.date)} · ` : ""}<a href="${esc(it.history.url + h.id)}" target="_blank" rel="noopener">${lawNumber(h.num)} ↗</a></span>
                    <span class="muted">הגיעה עד: ${esc(h.status)}</span></li>`
                )
                .join("")}
                <li class="is-now"><b>הכנסת ה-26 · עכשיו</b><span>${it.history.now.date ? `הוגשה מחדש ${fmtDate(it.history.now.date)}` : "הוגשה מחדש"}</span>
                  <span class="muted">${esc(it.history.now.status)}</span></li>
              </ol>
              <span class="small muted">${esc(it.history.note)}</span></div>`
          : ""
      }
      ${sourceLine(it.source)}`;
  }
  openDialog(body, opts);
}

// A day's decisions (or laws) as a short list; each opens its own details, with a way back.
function showDayItems(day, its, data, scrollTo = 0) {
  const k = its[0].kind;
  const dlg = openDialog(
    `<ol class="day-bills">${its
      .map(
        (it) => `<li><button data-id="${it.id}"><span class="db-name">${
          k === "decision" ? `<span class="tl-num">${it.number}</span>` : ""
        }${esc(it.short)}</span>${it.executor ? `<span class="db-by">ביצוע: ${esc(it.executor)}</span>` : ""}</button></li>`
      )
      .join("")}</ol>`,
    {
      head: `<div class="item-head"><span class="kind ${KIND[k].cls}">${KIND[k].label}</span><span class="muted small">${fmtDate(day)}</span></div>
        <h2>${its.length} ${k === "decision" ? "החלטות ממשלה" : "חוקים"} ביום הזה</h2>`,
    }
  );
  dlg.querySelector(".pop-scroll").scrollTop = scrollTo;
  dlg.querySelectorAll(".day-bills button").forEach((btn) =>
    btn.addEventListener("click", () => {
      const pos = dlg.querySelector(".pop-scroll").scrollTop;
      showItem(its.find((i) => i.id === btn.dataset.id), data, {
        back: { label: `חזרה ל-${its.length} ${its[0].kind === "decision" ? "ההחלטות" : "החוקים"} מ-${fmtShort(day)}`, go: () => showDayItems(day, its, data, pos) },
      });
    })
  );
}

// All bills tabled on one day: the first few, and a link to the full list on the bills page.
function showDayBills(day, b, scrollTo = 0) {
  const list = b.bills.filter((x) => x.date === day);
  const again = list.filter((x) => Array.isArray(x.prev)).length;
  const FIRST = 12;
  const dlg = openDialog(
    `<ol class="day-bills">${list
      .slice(0, FIRST)
      .map((x) => {
        const main = b.people[x.sponsors[0]] || {};
        return `<li><button data-id="${x.id}"><span class="db-name">${esc(shortBillName(x.name))}</span>
          <span class="db-by">${esc(main.name || "")} · <span style="color:${partyColor(main.party)}">${esc(shortParty(main.party) || "")}</span>${
            Array.isArray(x.prev) ? ` · <span class="br-prev">↺ הוגשה מחדש</span>` : ""
          }</span></button></li>`;
      })
      .join("")}</ol>`,
    {
      head: `<div class="item-head"><span class="kind kind-bill">הצעות חוק</span><span class="muted small">${fmtDate(day)}</span></div>
        <h2>${list.length} הצעות חוק הונחו על שולחן הכנסת</h2>
        ${again ? `<p class="muted small">${again} מהן הוגשו מחדש מכנסת קודמת.</p>` : ""}`,
      foot: `<a class="btn" href="bills.html?date=${day}">${
        list.length > FIRST ? `לכל ${list.length} ההצעות מהיום הזה ←` : "לעמוד הצעות החוק ←"
      }</a>`,
    }
  );
  dlg.querySelector(".pop-scroll").scrollTop = scrollTo;
  dlg.querySelectorAll(".day-bills button").forEach((btn) =>
    btn.addEventListener("click", () => {
      const pos = dlg.querySelector(".pop-scroll").scrollTop;
      showItem(billItem(list.find((x) => String(x.id) === btn.dataset.id), b.people, b.meta), b, {
        back: { label: `חזרה ל-${list.length} ההצעות מ-${fmtShort(day)}`, go: () => showDayBills(day, b, pos) },
      });
    })
  );
}

// ---------- Government page ----------
async function renderGovernment() {
  if (!document.getElementById("timeline")) return;
  const data = await loadData();
  // Oldest first; within a day: events, then decisions by number (published or not), then laws.
  const RANK = { event: 0, decision: 1, gap: 1, law: 2, bill: 3 };
  const items = [...data.items].sort(
    (a, b) => a.date.localeCompare(b.date) || RANK[a.kind] - RANK[b.kind] || (a.number > b.number) - (a.number < b.number)
  );

  const count = (k) => items.filter((i) => i.kind === k).length;
  document.getElementById("stats").innerHTML = `
    <div class="stat"><div class="stat-num">${count("decision")}</div><div class="stat-label">החלטות ממשלה שפורסמו</div></div>
    <div class="stat stat-gap"><div class="stat-num">${count("gap")}</div><div class="stat-label">מספרי החלטות שלא פורסמו</div></div>
    <div class="stat"><div class="stat-num">${count("law")}</div><div class="stat-label">חוקים שעברו בכנסת</div></div>
    <a class="stat stat-link" href="cabinet.html"><div class="stat-num">${new Set(data.members.map((m) => m.name)).size}</div><div class="stat-label">שרים וסגני שרים ←</div></a>`;

  // ---------- Timeline ----------
  // A time range (past week / month / year / custom) decides how items are grouped:
  // one column per day, or per week for long ranges. About 7 columns fit on screen;
  // the strip scrolls sideways and opens on the newest column.
  const DAY = 86400000;
  const MAX_VISIBLE_ITEMS = 9; // busier columns scroll inside themselves
  const toDate = (iso) => new Date(iso + "T00:00:00");
  const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (d, n) => new Date(d.getTime() + n * DAY);
  const weekStart = (d) => addDays(d, -d.getDay()); // weeks start on Sunday
  const today = toDate(israelTodayIso());

  let kind = "all";
  let range = "month";
  // Bill proposals: hundreds of items, so they are their own view (not mixed in) and loaded only when chosen.
  let billItems = [];
  const allItems = () => (kind === "bill" ? billItems : items);
  const fromInput = document.getElementById("range-from");
  const toInput = document.getElementById("range-to");
  fromInput.value = items[0].date;
  toInput.value = toIso(today);

  function currentRange() {
    if (range === "week") return [addDays(today, -6), today];
    if (range === "month") return [addDays(today, -29), today];
    if (range === "year") return [addDays(today, -364), today];
    const f = toDate(fromInput.value || items[0].date);
    const t = toDate(toInput.value || toIso(today));
    return f <= t ? [f, t] : [t, f];
  }

  function drawTimeline() {
    const [from, to] = currentRange();
    const byWeek = (to - from) / DAY > 45;
    const list = allItems().filter((i) => {
      const d = toDate(i.date);
      const kindOk = kind === "all" || kind === "bill" || i.kind === kind || (kind === "decision" && i.kind === "gap");
      return kindOk && d >= from && d <= to;
    });

    // Group into columns (days, or weeks for long ranges). Empty days/weeks are skipped.
    const cols = new Map();
    for (const it of list) {
      const key = byWeek ? toIso(weekStart(toDate(it.date))) : it.date;
      if (!cols.has(key)) cols.set(key, []);
      cols.get(key).push(it);
    }

    const colHead = (key) => {
      const d = toDate(key);
      if (!byWeek) return fmtShort(key);
      const end = addDays(d, 6);
      return `<bdi dir="ltr">${d.getDate()}.${d.getMonth() + 1}–${fmtShort(toIso(end))}</bdi>`;
    };

    const nodeHtml = (it) => `<button class="tl-node ${KIND[it.kind].cls}" data-id="${it.id}" aria-haspopup="dialog">
        <span class="dot" aria-hidden="true"></span><span class="tl-title">${
          byWeek ? `<span class="tl-day">${fmtShort(it.date)}</span>` : ""
        }${it.kind === "decision" || it.kind === "gap" ? `<span class="tl-num" title="מספר החלטה">${it.number}</span>` : ""}${esc(
          it.kind === "gap" ? "לא פורסמה" : it.short
        )}</span>
      </button>`;

    const tl = document.getElementById("timeline");
    tl.innerHTML = cols.size
      ? [...cols]
          .map(
            ([key, its]) => `<div class="tl-col">
              <div class="tl-head">
                <div class="tl-pillrow"><div class="tl-date">${colHead(key)}</div></div>
                <div class="tl-sub">${its.length === 1 ? "פריט אחד" : `${its.length} פריטים`}</div>
              </div>
              <div class="tl-body ${its.length > MAX_VISIBLE_ITEMS ? "scrolly" : ""}">
                <div class="tl-nodes">${its.map(nodeHtml).join("")}</div>
                ${its.length > MAX_VISIBLE_ITEMS ? `<button class="tl-more" type="button"></button>` : ""}
              </div>
            </div>`
          )
          .join("")
      : `<div class="tl-empty">אין פריטים בטווח הזה.</div>`;

    tl.querySelectorAll(".tl-node").forEach((b) => b.addEventListener("click", () => openPopup(b.dataset.id)));
    tl.querySelectorAll(".tl-body.scrolly").forEach(setupInnerScroll);

    document.getElementById("tl-summary").textContent =
      `${list.length} פריטים · ${fmtDate(toIso(from))}–${fmtDate(toIso(to))}` + (byWeek ? " · מקובץ לפי שבועות" : "");

    // Open on the newest column.
    const sc = document.getElementById("tl-scroll");
    sc.scrollLeft = sc.scrollWidth;
    updateArrows();
  }

  // A busy column scrolls inside itself; the "+N נוספים" button says how many are hidden and scrolls to them.
  function setupInnerScroll(body) {
    const nodes = body.querySelector(".tl-nodes");
    const more = body.querySelector(".tl-more");
    const update = () => {
      const bottom = nodes.scrollTop + nodes.clientHeight;
      const hidden = [...nodes.children].filter((n) => n.offsetTop + n.offsetHeight / 2 > bottom).length;
      more.textContent = `+${hidden} נוספים ↓`;
      body.classList.toggle("at-end", hidden === 0);
    };
    nodes.addEventListener("scroll", update);
    more.addEventListener("click", () => nodes.scrollBy({ top: nodes.clientHeight * 0.8, behavior: "smooth" }));
    update();
  }

  // Sideways arrows: one screen of columns at a time; faded edges show there is more.
  const sc = document.getElementById("tl-scroll");
  const older = document.getElementById("tl-older");
  const newer = document.getElementById("tl-newer");
  function updateArrows() {
    const atStart = sc.scrollLeft <= 2;
    const atEnd = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2;
    older.disabled = atStart;
    newer.disabled = atEnd;
    sc.classList.toggle("fade-left", !atStart);
    sc.classList.toggle("fade-right", !atEnd);
  }
  sc.addEventListener("scroll", updateArrows);
  window.addEventListener("resize", updateArrows);
  older.addEventListener("click", () => sc.scrollBy({ left: -sc.clientWidth * 0.85, behavior: "smooth" }));
  newer.addEventListener("click", () => sc.scrollBy({ left: sc.clientWidth * 0.85, behavior: "smooth" }));

  // Range buttons; "טווח תאריכים" reveals the date inputs.
  const rangeBtns = document.querySelectorAll("#filter-range button");
  rangeBtns.forEach((b) =>
    b.addEventListener("click", () => {
      rangeBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      range = b.dataset.value;
      document.getElementById("custom-range").hidden = range !== "custom";
      drawTimeline();
    })
  );
  [fromInput, toInput].forEach((i) => i.addEventListener("change", drawTimeline));

  const openPopup = (id) => {
    const it = [...items, ...billItems].find((i) => i.id === id);
    if (it) showItem(it, data);
  };

  const chips = document.querySelectorAll("#filter-kind .chip");
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      chips.forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      kind = c.dataset.value;
      if (kind === "bill" && !billItems.length) {
        loadBills().then((b) => {
          billItems = b.bills.map((x) => billItem(x, b.people, b.meta)).sort((x, y) => x.date.localeCompare(y.date));
          drawTimeline();
        });
        return;
      }
      drawTimeline();
    })
  );
  drawTimeline();
  if (location.hash) openPopup(decodeURIComponent(location.hash.slice(1)));

  document.getElementById("collected").textContent = fmtDate(data.meta.collected);
}

// ---------- Cabinet page (הרכב הממשלה) ----------
async function renderCabinet() {
  if (!document.getElementById("members")) return;
  const data = await loadData();
  // Government tree: prime minister → acting/deputy PMs → ministers, each card listing its deputy ministers.
  // Built from the Knesset's position types: 45 PM, 51 acting PM, 50 deputy PM,
  // 39/57 minister, 40/59/285079/285080 deputy minister. Party and Knesset seat come from the 26th Knesset records.
  const POS = { pm: [45], acting: [51], deputyPm: [50], minister: [39, 57], deputyMin: [40, 59, 285079, 285080] };
  const has = (ids, m) => ids.includes(m.positionId);
  const info = (m) => data.people[m.personId] || {};

  const pm = data.members.find((m) => has(POS.pm, m));
  const seconds = [
    ...data.members.filter((m) => has(POS.acting, m)).map((m) => ({ m, role: "ממלא מקום ראש הממשלה" })),
    ...data.members.filter((m) => has(POS.deputyPm, m)).map((m) => ({ m, role: "סגן ראש הממשלה" })),
  ];
  const ministers = data.members.filter((m) => has(POS.minister, m));
  const deputies = data.members.filter((m) => has(POS.deputyMin, m));
  const deputiesOf = (ministry) => deputies.filter((d) => d.ministry === ministry);


  const seatNote = (i) =>
    i.isMK ? "חבר/ת כנסת מכהן/ת" : i.leftKnesset ? `לא חבר/ת כנסת (הכהונה הסתיימה ב-${fmtDate(i.leftKnesset)})` : "לא חבר/ת כנסת";
  const mkTag = (i) => (i.isMK ? ' <span class="mk" title="חבר/ת כנסת">ח״כ</span>' : "");

  const node = (m, role, cls = "", showParty = true) => {
    const i = info(m);
    const isMinisterLike = !has(POS.deputyMin, m) && !has(POS.acting, m) && !has(POS.deputyPm, m);
    const deps = isMinisterLike ? deputiesOf(m.ministry) : [];
    return `<div class="t-node ${cls}" data-party="${esc(i.party || "")}" style="--party:${partyColor(i.party)}" title="${esc(seatNote(i))}">
      <span class="t-name">${esc(m.name)}${mkTag(i)}</span>
      <span class="t-role">${esc(role)}</span>
      ${showParty ? `<span class="t-party-name">${i.party ? esc(shortParty(i.party)) : '<span class="gap-text">מפלגה – לא ברשומה</span>'}</span>` : ""}
      ${deps
        .map((d) => {
          const di = info(d);
          return `<span class="t-dep" data-party="${esc(di.party || "")}" style="--party:${partyColor(di.party)}" title="${esc(seatNote(di))}">
            <span class="party-dot"></span>סגן/ית: ${esc(d.name)}${mkTag(di)}</span>`;
        })
        .join("")}
    </div>`;
  };

  // Ministers grouped by party, biggest group first; unknown party last.
  const clusterMap = new Map();
  for (const m of ministers) {
    const p = info(m).party || "";
    if (!clusterMap.has(p)) clusterMap.set(p, []);
    clusterMap.get(p).push(m);
  }
  const clusters = [...clusterMap].sort((a, b) => (!a[0]) - (!b[0]) || b[1].length - a[1].length);

  const membersEl = document.getElementById("members");
  membersEl.className = "";
  membersEl.innerHTML = `
    <div class="t-legend">
      <span class="t-legend-mk"><span class="mk">ח״כ</span> מכהן/ת גם כחבר/ת כנסת</span>
    </div>
    <div class="tree">
      <div class="t-root">${pm ? node(pm, "ראש הממשלה", "t-pm") : ""}</div>
      <div class="t-level t-row">${seconds.map(({ m, role }) => node(m, role)).join("")}</div>
      <div class="t-level t-clusters">${clusters
        .map(
          ([party, ms]) => `<section class="t-cluster" data-party="${esc(party || "")}" style="--party:${partyColor(party)}">
            <h3 class="t-cluster-head"><span class="party-dot"></span>${
              party ? esc(shortParty(party)) : '<span class="gap-text">מפלגה – לא ברשומה</span>'
            }<span class="t-count">${ms.length} ${ms.length === 1 ? "תיק" : "תיקים"}</span></h3>
            <div class="t-grid">${ms.map((m) => node(m, m.ministry, "", false)).join("")}</div>
          </section>`
        )
        .join("")}</div>
    </div>`;

  document.getElementById("members-source").innerHTML = sourceLine(data.membersSource);
}

// ---------- Home page: numbers, daily activity chart, latest items ----------
async function renderLatest() {
  const root = document.getElementById("latest");
  if (!root) return;
  const data = await loadData();
  const count = (k) => data.items.filter((i) => i.kind === k).length;
  const toDate = (iso) => new Date(iso + "T00:00:00");
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = toDate(israelTodayIso());
  const start = toDate(data.meta.start);
  const day = Math.round((today - start) / 86400000) + 1;
  const people = new Set(data.members.map((m) => m.name)).size;

  // The four numbers, each in the colour of what it counts.
  const fig = (cls, n, label) => `<div class="pf ${cls}"><b>${n}</b><span>${label}</span></div>`;
  document.getElementById("hero-stats").innerHTML =
    fig("pf-days", day, "ימים בתפקיד") +
    fig("pf-decision", count("decision"), "החלטות ממשלה") +
    fig("pf-law", count("law"), "חוקים בכנסת") +
    `<a class="pf pf-people" href="cabinet.html"><b>${people}</b><span>שרים וסגני שרים</span></a>` +
    `<a class="pf pf-bills" href="bills.html"><b>…</b><span>הצעות חוק הונחו בכנסת</span></a>`;

  // Daily activity: one column per day; in it, one box per kind (decisions, laws, bills) with that day's count.
  const shown = data.items
    .filter((i) => i.kind === "decision" || i.kind === "law")
    .sort((a, b) => a.date.localeCompare(b.date) || (a.number > b.number) - (a.number < b.number));
  // From the day the Knesset opened (bills are tabled from then, before the government formed) to today,
  // shown two weeks at a time, opening on the latest two weeks.
  // Pages are fixed two-week blocks counted from the Knesset's opening, so they never overlap.
  // Two weeks per page on wide screens, one week on phones (so the boxes can be big).
  const DAY_MS = 86400000;
  const firstDay = toDate(data.meta.knessetStart || data.meta.start);
  const narrow = window.matchMedia("(max-width: 720px)");
  let PAGE_DAYS = narrow.matches ? 7 : 14;
  let lastPage = Math.floor((today - firstDay) / DAY_MS / PAGE_DAYS);
  let page = lastPage;
  narrow.addEventListener("change", () => {
    const shownDay = new Date(firstDay.getTime() + page * PAGE_DAYS * DAY_MS);
    PAGE_DAYS = narrow.matches ? 7 : 14;
    lastPage = Math.floor((today - firstDay) / DAY_MS / PAGE_DAYS);
    page = Math.min(lastPage, Math.floor((shownDay - firstDay) / DAY_MS / PAGE_DAYS));
    drawChart();
  });
  const pageDays = () =>
    Array.from({ length: PAGE_DAYS }, (_, i) => iso(new Date(firstDay.getTime() + (page * PAGE_DAYS + i) * DAY_MS)));
  const chart = document.getElementById("pulse-chart");
  const caption = document.getElementById("pulse-caption");
  const defaultCaption = caption.textContent;
  const older = document.getElementById("pc-older");
  const newer = document.getElementById("pc-newer");
  let billsData = null;

  const BOX = {
    decision: { one: "החלטת ממשלה אחת", many: (n) => `${n} החלטות ממשלה` },
    law: { one: "חוק אחד", many: (n) => `${n} חוקים` },
    bills: { one: "הצעת חוק אחת", many: (n) => `${n} הצעות חוק הונחו` },
  };
  const boxLabel = (kind, n) => (n === 1 ? BOX[kind].one : BOX[kind].many(n));

  function drawChart() {
    const bills = billsData;
    const days = pageDays();
    chart.style.setProperty("--days", days.length);
    document.getElementById("pc-range").textContent = `${fmtShort(days[0])}–${fmtShort(days[days.length - 1])}`;
    older.disabled = page <= 0;
    newer.disabled = page >= lastPage;
    chart.innerHTML = days
      .map((d) => {
        const dd = toDate(d);
        const nDec = shown.filter((i) => i.date === d && i.kind === "decision").length;
        const nLaw = shown.filter((i) => i.date === d && i.kind === "law").length;
        const nBills = bills ? bills.bills.filter((x) => x.date === d).length : 0;
        const boxes = [
          ["decision", nDec],
          ["law", nLaw],
          ["bills", nBills],
        ].filter(([, n]) => n); // only the kinds that happened that day
        const cls = [
          d === data.meta.start ? "is-start" : "",
          d === data.meta.knessetStart ? "is-knesset" : "",
          d === iso(today) ? "is-today" : "",
          toDate(d) > today ? "is-future" : "",
        ].join(" ");
        return `<div class="pc-day ${cls}" data-date="${d}">
          <div class="pc-stack">${boxes
            .map(([k, n]) => `<button class="pc-box pc-${k}" data-kind="${k}" aria-label="${fmtDate(d)}: ${boxLabel(k, n)}">${n}</button>`)
            .join("")}</div>
          <div class="pc-label">${dd.getDate()}.${dd.getMonth() + 1}</div>
        </div>`;
      })
      .join("");
    chart.querySelectorAll("button.pc-box").forEach((box) => {
      const day = box.closest(".pc-day").dataset.date;
      const kind = box.dataset.kind;
      const label = `${fmtDate(day)} · ${boxLabel(kind, +box.textContent)}`;
      box.addEventListener("mouseenter", () => (caption.textContent = label));
      box.addEventListener("focus", () => (caption.textContent = label));
      box.addEventListener("mouseleave", () => (caption.textContent = defaultCaption));
      box.addEventListener("click", () => {
        if (kind === "bills") return showDayBills(day, bills);
        const its = shown.filter((i) => i.date === day && i.kind === kind);
        if (its.length === 1) return showItem(its[0], data);
        showDayItems(day, its, data);
      });
    });
  }
  // Milestones: a slim line from the Knesset's opening to today. Clicking one moves the chart to that
  // day, highlights it, and shows what happened with its official source.
  function drawMilestones() {
    const el = document.getElementById("milestones");
    if (!el || !data.milestones) return;
    const span = Math.max(1, (today - firstDay) / DAY_MS);
    const pos = (d) => Math.min(100, Math.max(0, ((toDate(d) - firstDay) / DAY_MS / span) * 100));
    el.innerHTML = `<div class="ms-line">${data.milestones
      .map(
        (m, i) => `<button class="ms ${i % 2 ? "ms-low" : "ms-high"}" data-i="${i}" style="--x:${pos(m.date)}%">
          <span class="ms-dot"></span><span class="ms-text"><b>${fmtShort(m.date)}</b>${esc(m.title)}</span>
        </button>`
      )
      .join("")}<span class="ms ms-today ms-high" style="--x:100%"><span class="ms-dot"></span><span class="ms-text"><b>${fmtShort(
      iso(today)
    )}</b>היום</span></span></div>`;
    placeLabels(el);
    el.querySelectorAll("button.ms").forEach((b) =>
      b.addEventListener("click", () => {
        const m = data.milestones[+b.dataset.i];
        page = Math.min(lastPage, Math.max(0, Math.floor((toDate(m.date) - firstDay) / DAY_MS / PAGE_DAYS)));
        drawChart();
        const col = chart.querySelector(`.pc-day[data-date="${m.date}"]`);
        if (col) {
          col.classList.remove("is-flash");
          void col.offsetWidth; // restart the highlight animation
          col.classList.add("is-flash");
        }
        caption.innerHTML = `<b>${fmtDate(m.date)} · ${esc(m.title)}:</b> ${esc(m.detail)} <a href="${esc(m.source.url)}" target="_blank" rel="noopener">מקור ↗</a>`;
        el.querySelectorAll("button.ms").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        document.querySelector(".pulse-card").scrollIntoView({ behavior: "smooth", block: "nearest" });
      })
    );
  }
  // Put each label above or below the line, whichever side is free, so close days don't collide.
  function placeLabels(el) {
    if (narrow.matches) return; // on a phone the milestones are a vertical list
    const marks = [...el.querySelectorAll(".ms")].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const lastEnd = { high: -Infinity, low: -Infinity };
    for (const m of marks) {
      m.classList.remove("ms-high", "ms-low");
      m.classList.add("ms-high");
      const r = m.querySelector(".ms-text").getBoundingClientRect();
      const side = r.left > lastEnd.high + 28 ? "high" : r.left > lastEnd.low + 28 ? "low" : lastEnd.high <= lastEnd.low ? "high" : "low";
      m.classList.replace("ms-high", `ms-${side}`);
      lastEnd[side] = r.right;
    }
  }
  drawMilestones();
  window.addEventListener("resize", () => placeLabels(document.getElementById("milestones")));

  older.addEventListener("click", () => {
    page = Math.max(0, page - 1);
    drawChart();
  });
  newer.addEventListener("click", () => {
    page = Math.min(lastPage, page + 1);
    drawChart();
  });
  drawChart();
  loadBills().then((b) => {
    document.querySelector(".pf-bills b").textContent = b.bills.length;
    billsData = b;
    drawChart();
  });

  // Latest items: a dated vertical list (one date per day), opened in place.
  const MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
  const latest = [...shown].reverse().slice(0, 6);
  const byLine = (it) => {
    if (it.kind === "law" && it.sponsorList && it.sponsorList.length) {
      const [main, ...rest] = it.sponsorList;
      const dots = rest.map((p) => `<i class="pdot" style="--party:${partyColor(p.party)}" title="${esc(p.name)} · ${esc(shortParty(p.party) || "")}"></i>`).join("");
      return `<span class="dy-by">יוזמ/ת: ${esc(main.name)} <span class="ptag" style="--party:${partyColor(main.party)}">${esc(
        shortParty(main.party) || "מפלגה לא ברשומה"
      )}</span>${rest.length ? ` <span class="dy-more">ועוד ${rest.length}</span><span class="pdots">${dots}</span>` : ""}</span>`;
    }
    if (it.kind === "decision" && it.executor) return `<span class="dy-by">ביצוע: ${esc(it.executor)}</span>`;
    return "";
  };
  root.innerHTML = latest
    .map((it, i) => {
      const d = toDate(it.date);
      const newDay = i === 0 || latest[i - 1].date !== it.date;
      return `<li class="dy-row ${newDay ? "new-day" : ""}">
        <span class="dy-date">${newDay ? `<b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small>` : ""}</span>
        <button class="dy-item" data-id="${it.id}">
          <span class="dy-kind"><i class="sq sq-${it.kind}"></i>${KIND[it.kind].label}${it.kind === "decision" ? ` ${it.number}` : ""}</span>
          <span class="dy-title">${esc(it.short)}</span>
          ${byLine(it)}
        </button>
      </li>`;
    })
    .join("");
  root.querySelectorAll(".dy-item").forEach((b) =>
    b.addEventListener("click", () => showItem(shown.find((i) => i.id === b.dataset.id), data))
  );
}

renderGovernment();
renderCabinet();
renderLatest();
