// Shared header and footer, injected on every page so they stay identical.
// Each page sets <body data-page="home|government|ministries|about">.
(function () {
  // Simple line icons, shown in the phone's bottom tab bar.
  const svg = (d) =>
    `<svg class="nav-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const NAV = [
    { id: "home", href: "index.html", label: "ראשי", icon: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>') },
    { id: "government", href: "government.html", label: "פעילות", icon: svg('<path d="M3 9l9-5 9 5"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9"/><path d="M3 20h18"/>') },
    { id: "cabinet", href: "cabinet.html", label: "הרכב", icon: svg('<circle cx="12" cy="7" r="3"/><circle cx="5.5" cy="10" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M7 20c0-3 2.2-5 5-5s5 2 5 5"/><path d="M1.8 19c0-2.2 1.6-3.8 3.7-3.8 1 0 1.9.3 2.5.9M22.2 19c0-2.2-1.6-3.8-3.7-3.8-1 0-1.9.3-2.5.9"/>') },
    { id: "bills", href: "bills.html", label: "הצעות חוק", icon: svg('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h5"/>') },
    { id: "ministries", href: "ministries.html", label: "משרדים", icon: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>') },
    { id: "about", href: "about.html", label: "אודות", icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>') },
  ];
  const current = document.body.dataset.page;

  const links = NAV.map(
    (n) => `<a href="${n.href}"${n.id === current ? ' aria-current="page"' : ""}>${n.icon}<span>${n.label}</span></a>`
  ).join("");

  document.body.insertAdjacentHTML(
    "afterbegin",
    `<header class="site-header">
      <div class="container">
        <a class="brand" href="index.html">מה הממשלה עושה?</a>
        <nav class="nav" aria-label="ניווט ראשי">${links}</nav>
      </div>
    </header>`
  );

  document.body.insertAdjacentHTML(
    "beforeend",
    `<footer class="site-footer">
      <div class="container">
        <span>אתר לקריאה בלבד. כל המידע מגיע ממקורות רשמיים בלבד. <span id="last-updated"></span></span>
        <span>אתר עצמאי, לא אתר ממשלתי. <a href="about.html">אודות</a> · <a href="https://github.com/zejj42/gov-visibility" target="_blank" rel="noopener">קוד פתוח ↗</a></span>
      </div>
    </footer>`
  );

  // "Last updated", written by the nightly data refresh (scripts/update.py) in Israel time.
  fetch("data/updated.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => {
      const m = u && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(u.updatedAt);
      if (m) document.getElementById("last-updated").textContent = `עודכן לאחרונה: ${+m[3]}.${+m[2]}.${m[1]}, ${m[4]}.`;
    })
    .catch(() => {});
})();
