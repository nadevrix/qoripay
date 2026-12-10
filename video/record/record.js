// Records real screen clips of the live QoriPay app for the pitch video.
// Run through the Playwright MCP `browser_run_code_unsafe` tool (receives `page`).
async (page) => {
  const BASE = "https://qoripay-ten.vercel.app";
  const OUT = "/home/nadevrix/hackatones/dorahack/Aevum/video/public/rec";
  const browser = page.context().browser();

  // Visible cursor + click ripple, since headless recordings do not draw the pointer.
  const CURSOR = `
    (() => {
      const add = () => {
        if (document.getElementById('__cursor')) return;
        const c = document.createElement('div');
        c.id = '__cursor';
        c.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:28px;height:28px;pointer-events:none;transform:translate(-4px,-2px);transition:transform .08s';
        c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.6 L12 13.8 L19 13.8 Z" fill="white" stroke="#16133B" stroke-width="1.6" stroke-linejoin="round"/></svg>';
        document.body.appendChild(c);
        window.addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
        window.addEventListener('mousedown', e => {
          c.style.transform = 'translate(-4px,-2px) scale(.85)';
          const r = document.createElement('div');
          r.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;border:3px solid #F2B705;width:12px;height:12px;left:'+(e.clientX-6)+'px;top:'+(e.clientY-6)+'px;transition:all .45s ease-out;opacity:1';
          document.body.appendChild(r);
          requestAnimationFrame(() => { r.style.width='56px'; r.style.height='56px'; r.style.left=(e.clientX-28)+'px'; r.style.top=(e.clientY-28)+'px'; r.style.opacity='0'; });
          setTimeout(() => r.remove(), 500);
        }, true);
        window.addEventListener('mouseup', () => { c.style.transform = 'translate(-4px,-2px)'; }, true);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
    })();`;

  // `scale` > 1 renders a larger viewport and lets the recorder downscale it to 1080p, so dense screens
  // fit without scrolling while mouse coordinates stay exact (CSS zoom would skew them).
  const newClip = async (scale = 1) => {
    const ctx = await browser.newContext({
      viewport: { width: Math.round(1920 * scale), height: Math.round(1080 * scale) },
      recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
    });
    await ctx.addInitScript(() => localStorage.setItem("qoripay_lang", "en"));
    await ctx.addInitScript(CURSOR);
    const p = await ctx.newPage();
    let mx = 960, my = 540;
    const moveTo = async (loc) => {
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await p.mouse.move(x, y, { steps: 28 });
      mx = x; my = y;
      await p.waitForTimeout(250);
    };
    const click = async (loc) => {
      await moveTo(loc);
      await p.mouse.down();
      await p.waitForTimeout(90);
      await p.mouse.up();
    };
    const type = async (loc, text) => {
      await click(loc);
      await loc.fill("");
      await loc.pressSequentially(text, { delay: 70 });
    };
    const wait = (ms) => p.waitForTimeout(ms);
    const born = Date.now();
    let t0 = born;
    const start = () => { t0 = Date.now(); };
    // Wait until `sec` seconds after start(); actions are scheduled against the narration.
    const until = async (sec) => { const ms = t0 + sec * 1000 - Date.now(); if (ms > 0) await p.waitForTimeout(ms); };
    // A click lands ~0.8s after it starts (mouse travel + pause), so begin early.
    const clickAt = async (sec, loc) => { await until(sec - 0.8); await click(loc); };
    const offset = () => (t0 - born) / 1000;
    return { ctx, p, click, type, moveTo, wait, start, until, clickAt, offset };
  };

  const finish = async ({ ctx, p }, name) => {
    const v = p.video();
    await ctx.close();
    await v.saveAs(`${OUT}/${name}.webm`);
    await v.delete();
    return `${name}.webm`;
  };

  const ONLY = page.__ONLY__ ?? null; // set page.__ONLY__ = ["escrow"] in a previous run to record a subset
  const want = (n) => !ONLY || ONLY.includes(n);
  const out = {};

  // Warm-up: the first recording at a given viewport size can capture a broken (grey) surface,
  // so record and discard one at that size before the real clip.
  const warm = async (scale = 1) => {
    const w = await newClip(scale);
    await w.p.goto(BASE + "/", { waitUntil: "networkidle" });
    await w.wait(800);
    const v = w.p.video();
    await w.ctx.close();
    await v.delete();
  };
  await warm();
  // Voice starts 0.27s into each scene; targets below are narration keyword times + that lead.

  // demoLink: "creates" 2.1 · "sees" 5.2 · "pays" 6.8 · "receipt" 7.9
  if (want("checkout")) {
    const c = await newClip();
    await c.p.goto(BASE + "/checkout", { waitUntil: "networkidle" });
    await c.wait(600);
    c.start();
    await c.until(1.0);
    await c.type(c.p.locator('input[type="number"]').first(), "139.20");
    await c.clickAt(2.5, c.p.getByRole("button", { name: /Create payment link/i }));
    await c.until(4.7);
    await c.moveTo(c.p.getByText("Café Illimani").first());
    await c.clickAt(7.1, c.p.getByRole("button", { name: /Pay .* tUSD8 now/i }));
    await c.p.getByText("Payment received").waitFor();
    await c.until(12.5);
    out.checkout = c.offset();
    await finish(c, "checkout");
  }

  // demoEscrow: "locked" 3.5 · "QR" 6.0 · "recorded" 7.6 · "released" 9.0 · "refunded" 11.1
  if (want("escrow")) {
    const c = await newClip();
    await c.p.goto(BASE + "/ramp", { waitUntil: "networkidle" });
    await c.wait(600);
    c.start();
    await c.until(0.8);
    await c.moveTo(c.p.getByText("QR Simple").first());
    await c.clickAt(3.4, c.p.getByRole("button", { name: /Lock tUSD8/i }));
    await c.p.waitForURL(/orders\/demo_/);
    await c.p.getByText(/Bs receipt/i).first().waitFor();
    await c.until(5.8);
    await c.moveTo(c.p.locator("svg[shape-rendering]").last());
    await c.clickAt(7.1, c.p.getByRole("button", { name: /Submit Bs Reference/i }));
    await c.p.getByText(/Bs Reference Submitted/i).waitFor();
    await c.p.getByRole("button", { name: /Confirm Bs/i }).and(c.p.locator(":enabled")).waitFor();
    await c.clickAt(9.2, c.p.getByRole("button", { name: /Confirm Bs/i }));
    await c.p.getByText(/^Settled$/).waitFor();
    await c.until(14.0);
    out.escrow = c.offset();
    await finish(c, "escrow");
  }

  // demoAgents: "budget" 1.7 · "Fifteen" 3.0 · "Twenty-five" 4.4 · "unknown" 7.1 · "revokes" 9.3 · "fails" 10.8
  if (want("agents")) {
    const c = await newClip();
    await c.p.goto(BASE + "/agents", { waitUntil: "networkidle" });
    await c.wait(600);
    c.start();
    await c.clickAt(1.9, c.p.getByRole("button", { name: /Create mandate/i }));
    const pay = c.p.getByRole("button", { name: /Pay as agent/i }).first();
    const amount = c.p.locator('input[aria-label="Amount"]').first();
    const payee = c.p.locator('select[aria-label="Payee"]').first();
    await c.clickAt(3.3, pay);
    await c.until(3.9);
    await amount.fill("25");
    await c.clickAt(5.0, pay);
    await c.until(6.4);
    await payee.selectOption({ label: "Unknown account" });
    await amount.fill("5");
    await c.clickAt(7.6, pay);
    await c.clickAt(9.5, c.p.getByRole("button", { name: /Revoke now/i }).first());
    await c.until(10.1);
    await payee.selectOption({ label: "Molinos Andinos" });
    await c.clickAt(11.1, pay);
    await c.until(14.0);
    out.agents = c.offset();
    await finish(c, "agents");
  }

  return JSON.stringify(out);
}
