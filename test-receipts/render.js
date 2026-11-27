import { CASES, GROUPS } from "./cases.mjs";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

const SLIPS = {
  "slip-match": { items: [["Paneer Tikka", "₹220.00"], ["Butter Naan x2", "₹80.00"], ["Dal Makhani", "₹150.00"]], lines: [["Subtotal", "₹450.00"], ["GST 18%", "₹81.00"]], total: ["TOTAL", "₹531.00"], foot: "Paid by card · Thank you" },
  "slip-forgot-tax": { items: [["Paneer Tikka", "₹220.00"], ["Butter Naan x2", "₹80.00"], ["Dal Makhani", "₹150.00"]], lines: [["Subtotal", "₹450.00"], ["GST 18%", "₹81.00"]], total: ["TOTAL", "₹531.00"], foot: "Paid by card · Thank you" },
  "slip-usd": { items: [["Club sandwich", "$18.00"], ["Cheeseburger", "$21.00"], ["Milkshake x2", "$15.00"]], lines: [["Subtotal", "$54.00"], ["Service 20%", "$10.80"]], total: ["TOTAL", "$64.80"], foot: "Thank you! Visit again" },
};

function terminal(c, fx) {
  const lcdClass = "lcd" + (fx === "glare" ? " fx-glare" : "") + (c.screen === "dcc" || c.screen === "tip" ? " white" : "");
  const merchant = `<div class="top">${esc(c.merchant)}</div>`;
  let body;
  switch (c.screen) {
    case "refund": body = `${merchant}<div><div class="kind">REFUND</div><div class="amt">${esc(c.amount)}</div></div><div class="foot">Insert, tap or swipe card</div>`; break;
    case "tip": body = `${merchant}<div><div class="kind">ADD TIP?</div><div class="amt">${esc(c.amount)}</div></div><div class="choices"><span>10%</span><span>15%</span><span>NO TIP</span></div>`; break;
    case "dcc": body = `${merchant}<div><div class="kind">PAY IN</div><div class="amt" style="font-size:.78em">${esc(c.amount)} USD</div></div><div class="choices"><span>${esc(c.alt)} INR</span><span>${esc(c.amount)} USD</span></div>`; break;
    case "declined": body = `${merchant}<div><div class="status bad">DECLINED</div><div class="amt">${esc(c.amount)}</div></div><div class="foot">Try another card</div>`; break;
    case "approved": body = `${merchant}<div><div class="status good">APPROVED</div><div class="amt">${esc(c.amount)}</div></div><div class="foot">Thank you</div>`; break;
    case "pin": body = `${merchant}<div><div class="kind">ENTER PIN</div><div class="amt">* * * *</div></div><div class="foot">Press green to confirm</div>`; break;
    default: body = `${merchant}<div><div class="kind">SALE</div><div class="amt">${esc(c.amount)}</div></div><div class="foot">Tap, insert or swipe card</div>`;
  }
  const finger = fx === "finger" ? `<div class="finger" style="left:17%;top:33%"></div>` : "";
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => `<i>${k}</i>`).join("") + `<i class="r">X</i><i>0</i><i class="g">OK</i>`;
  return `<div class="machine"><div class="brand">PAYPOINT 5000</div><div class="${lcdClass}">${body}</div>${finger}<div class="keys">${keys}</div></div>`;
}

function slip(c) {
  const s = SLIPS[c.id] || SLIPS["slip-match"];
  const row = ([a, b]) => `<div class="r"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
  return `<div class="slip"><h3>${esc(c.merchant)}</h3><div class="c">12 MG Road · Table 7</div><hr>${s.items.map(row).join("")}<hr>${s.lines.map(row).join("")}<div class="tot r"><span>${esc(s.total[0])}</span><span>${esc(s.total[1])}</span></div><div class="c">${esc(s.foot)}</div><div class="bar"></div></div>`;
}

export function renderCase(c) {
  const fx = c.fx || "";
  return `<div class="rig${fx ? " fx-" + fx : ""}">${c.screen === "slip" ? slip(c) : terminal(c, fx)}</div>`;
}

export function caseById(id) { return CASES.find((c) => c.id === id) || CASES[0]; }
export { CASES, GROUPS };
