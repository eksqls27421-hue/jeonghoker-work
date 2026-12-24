/* 올리기 전에 돌린다: 모든 역할, 모든 화면을 PC와 휴대폰 폭으로 열어 왼쪽 줄과 오른쪽 줄이 제목과 맞는지 본다.
   npm run build && npx vite preview --port 4199 뒤에: node scripts/layout.cjs [주소] [캡처 폴더] */
const { chromium } = require("playwright");
const base = process.argv[2] || "http://localhost:4199/", out = process.argv[3];
const ROLES = ["ceo", "lead", "marketer", "designer", "manager", "captain", "staff", "parttime", "accountant"], SIZES = [[1920, 1000], [1366, 768], [390, 844]];
(async () => {
  const b = await chromium.launch(), bad = new Set(), opt = process.env.HTTPS_PROXY && /^https/.test(base) ? { proxy: { server: process.env.HTTPS_PROXY }, ignoreHTTPSErrors: true } : {};
  await Promise.all(SIZES.flatMap(([w, h]) => [0, 1, 2].map(async (k) => {
    for (const r of ROLES.filter((_, i) => i % 3 === k)) {
      const p = await (await b.newContext({ viewport: { width: w, height: h }, ...opt })).newPage(); p.on("pageerror", (e) => bad.add(`${r} ${w}: 오류 ${e.message}`));
      await p.goto(`${base}#/demo/${r}`); await p.waitForTimeout(700); const seen = new Set(), PAGES = [...new Set([...(await p.$$eval("nav a", (l) => l.map((e) => e.getAttribute("href").slice(2)))), "settings", "shops", "calendar/trials", "sales", "reports/by-" + ((await p.evaluate(() => { location.hash = "#/reports"; return new Promise((f) => setTimeout(() => f(document.querySelector(".past")?.hash.split("by-")[1] ?? ""), 900)); })))])];
      for (const x of PAGES) {
        await p.evaluate((q) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); location.hash = "#/" + q; }, x); await p.waitForTimeout(450);
        const got = await p.evaluate(() => {
          const m = document.querySelector("main"), head = m && m.querySelector(":scope > .head"), o = []; if (!m || !head) return null;
          if (document.documentElement.scrollWidth > innerWidth + 1 || m.scrollWidth > m.clientWidth + 1) o.push("화면이 옆으로 넘침");
          const a = head.getBoundingClientRect();
          for (const e of m.children) {
            const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (!r.width || !r.height || s.position === "fixed" || e.tagName === "DIALOG") continue;
            const name = `${e.tagName.toLowerCase()}.${e.className}`.slice(0, 40);
            if (Math.abs(r.left - a.left) > 1.5) o.push(`${name} 왼쪽 ${Math.round(r.left - a.left)}px`); else if (!/^(SELECT|BUTTON)$/.test(e.tagName) && Math.abs(r.right - a.right) > 1.5) o.push(`${name} 오른쪽 ${Math.round(r.right - a.right)}px`);
          }
          return { t: head.innerText.split("\n")[0], o };
        });
        if (!got) { bad.add(`${x} ${r} ${w}: 제목 없음`); continue; } 
        got.o.forEach((q) => bad.add(`${got.t} (${x}, ${r}) ${w}: ${q}`)); if (out) await p.screenshot({ path: `${out}/${w}_${r}_${(x || "home").replace(/\W/g, "-").slice(0, 20)}.png` });
      }
      await p.context().close();
    }
  })));
  console.log(bad.size ? [...bad].sort().join("\n") : "모두 맞음"); await b.close(); process.exit(bad.size ? 1 : 0);
})();
