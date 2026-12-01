// Browser front end for the billing module. It runs the same Billing, Matter and
// TimeEntry classes that the tests cover. Data lives in memory: reloading the page clears it.

import {
  Billing,
  Matter,
  TimeEntry,
  RATES_CENTS,
  ValidationError,
  type Invoice,
  type Role,
} from "./billing.js";

const ROLES = Object.keys(RATES_CENTS) as Role[];
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatMoney = (cents: number): string => money.format(cents / 100);

// ----- state -----
const ledger = new Billing();
const matters: Matter[] = [];
const entries: TimeEntry[] = [];
const invoices: Invoice[] = [];
let sequence = 0;
const nextId = (prefix: string): string => `${prefix}${++sequence}`;

// ----- DOM helpers -----
function $<T extends HTMLElement = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element: ${selector}`);
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function cell(content: string | Node): HTMLTableCellElement {
  const td = el("td");
  if (typeof content === "string") td.textContent = content;
  else td.append(content);
  return td;
}

function row(cells: Array<string | Node>): HTMLTableRowElement {
  const tr = el("tr");
  tr.append(...cells.map((c) => cell(c)));
  return tr;
}

function button(label: string, onClick: () => void, variant = "secondary"): HTMLButtonElement {
  const b = el("button", label);
  b.type = "button";
  b.className = `btn ${variant}`;
  b.addEventListener("click", onClick);
  return b;
}

function fillBody(selector: string, rows: HTMLTableRowElement[], emptyText: string, columns: number): void {
  const body = $<HTMLTableSectionElement>(selector);
  if (rows.length === 0) {
    const tr = el("tr");
    const td = el("td", emptyText);
    td.colSpan = columns;
    tr.append(td);
    body.replaceChildren(tr);
  } else {
    body.replaceChildren(...rows);
  }
}

function showMessage(text: string, kind: "ok" | "error"): void {
  const box = $<HTMLDivElement>("#message");
  box.textContent = text;
  box.className = `message ${kind}`;
  box.hidden = false;
}

// Runs one user action. Shows the result or the validation/state message, then redraws.
function attempt(action: () => string): void {
  try {
    showMessage(action(), "ok");
  } catch (err) {
    showMessage(err instanceof Error ? err.message : String(err), "error");
  }
  renderAll();
}

// ----- input helpers -----

// "12.5" -> 1250 cents. Only dollars and up to two cents digits are accepted.
function dollarsToCents(text: string, label: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new ValidationError(`${label} must be an amount in dollars, such as 400 or 375.50`);
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (cents <= 0) throw new ValidationError(`${label} must be more than zero`);
  return cents;
}

function today(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function resetForm(form: HTMLFormElement): void {
  form.reset();
  form.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach((input) => {
    input.value = today();
  });
}

function matterById(id: string): Matter {
  const found = matters.find((m) => m.id === id);
  if (!found) throw new ValidationError("Choose a matter first. Add one under Matters if none exist yet.");
  return found;
}

// ----- rendering -----
function refillMatterSelects(): void {
  for (const selector of ["#entry-matter", "#invoice-matter"]) {
    const select = $<HTMLSelectElement>(selector);
    const previous = select.value;
    select.replaceChildren(...matters.map((m) => new Option(m.name, m.id)));
    if (matters.some((m) => m.id === previous)) select.value = previous;
  }
}

function renderMatters(): void {
  fillBody(
    "#matters-body",
    matters.map((m) =>
      row([
        m.name,
        m.billing === "flat" ? `Flat fee ${formatMoney(m.flatFeeCents ?? 0)}` : "Hourly",
        String(entries.filter((e) => e.matter === m && e.invoice === null).length),
        formatMoney(ledger.billedCents(m)),
      ]),
    ),
    "No matters yet. Add one above.",
    4,
  );
}

function editEntry(entry: TimeEntry): void {
  const answer = window.prompt(`New minutes for ${entry.person} on ${entry.date}:`, String(entry.minutes));
  if (answer === null) return;
  attempt(() => {
    entry.update({ minutes: Number(answer) });
    return `Updated to ${entry.minutes} minutes.`;
  });
}

function renderEntries(): void {
  fillBody(
    "#entries-body",
    entries.map((e) =>
      row([
        e.date,
        e.matter.name,
        e.person,
        e.role,
        `${e.minutes} min (${(e.billableTenths / 10).toFixed(1)} h billed)`,
        e.description,
        e.invoice ? `On ${e.invoice.number}` : "Unbilled",
        e.invoice ? "" : button("Edit", () => editEntry(e)),
      ]),
    ),
    "No time logged yet.",
    8,
  );
}

function lineDetails(inv: Invoice): HTMLDetailsElement {
  const details = el("details");
  details.append(el("summary", `Lines (${inv.lines.length})`));
  const list = el("ul");
  for (const line of inv.lines) {
    const amount = formatMoney(line.amountCents);
    const text =
      line.tenths === undefined
        ? `${line.description}: ${amount}`
        : `${line.date} · ${line.person} (${line.role}) · ${(line.tenths / 10).toFixed(1)} h · ${line.description}: ${amount}`;
    list.append(el("li", text));
  }
  details.append(list);
  return details;
}

function voidInvoice(invoice: Invoice): void {
  if (!window.confirm(`Void ${invoice.number}? Its entries will become billable again.`)) return;
  attempt(() => {
    ledger.void(invoice);
    return `Voided ${invoice.number}. Its entries can be billed again.`;
  });
}

function renderInvoices(): void {
  fillBody(
    "#invoices-body",
    invoices.map((inv) => {
      const number = el("div");
      number.append(inv.number, lineDetails(inv));
      return row([
        number,
        inv.matter.name,
        inv.issueDate,
        formatMoney(inv.subtotalCents),
        `${inv.discountPercent}% (${formatMoney(inv.discountCents)})`,
        formatMoney(inv.totalCents),
        inv.status === "finalized" ? "Final" : "Voided",
        inv.status === "finalized" ? button("Void", () => voidInvoice(inv), "danger") : "",
      ]);
    }),
    "No invoices yet.",
    8,
  );
}

function renderInvoiceChoices(): void {
  const list = $<HTMLDivElement>("#invoice-entries");
  const matter = matters.find((m) => m.id === $<HTMLSelectElement>("#invoice-matter").value);
  if (!matter) {
    list.replaceChildren(el("p", "Choose a matter."));
    return;
  }
  const open = entries.filter((e) => e.matter === matter && e.invoice === null);
  if (open.length === 0) {
    list.replaceChildren(
      el(
        "p",
        matter.billing === "flat"
          ? "No unbilled entries. A flat-fee matter can still be invoiced with no entries."
          : "No unbilled entries for this matter.",
      ),
    );
    return;
  }
  list.replaceChildren(
    ...open.map((e) => {
      const label = el("label");
      label.className = "check";
      const box = el("input");
      box.type = "checkbox";
      box.value = e.id;
      label.append(box, ` ${e.date} · ${e.person} · ${e.minutes} min · ${e.description}`);
      return label;
    }),
  );
}

function renderSummary(): void {
  const billed = matters.reduce((sum, m) => sum + ledger.billedCents(m), 0);
  const unbilled = entries.filter((e) => e.invoice === null).length;
  const active = invoices.filter((i) => i.status === "finalized").length;
  $("#summary-billed").textContent = formatMoney(billed);
  $("#summary-unbilled").textContent = String(unbilled);
  $("#summary-invoices").textContent = String(active);
}

function renderAll(): void {
  refillMatterSelects();
  renderMatters();
  renderEntries();
  renderInvoices();
  renderInvoiceChoices();
  renderSummary();
}

// ----- form handlers -----
$<HTMLSelectElement>("#matter-billing").addEventListener("change", (event) => {
  const isFlat = (event.currentTarget as HTMLSelectElement).value === "flat";
  $<HTMLLabelElement>("#flat-fee-field").hidden = !isFlat;
});

$<HTMLFormElement>("#matter-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  attempt(() => {
    const billingType = String(data.get("billing")) === "flat" ? "flat" : "hourly";
    const flatText = String(data.get("flatFee") ?? "").trim();
    if (billingType === "hourly" && flatText !== "") {
      throw new ValidationError("A flat fee only applies to flat-fee matters. Change Billing to Flat fee or clear the fee.");
    }
    const flatFeeCents = billingType === "flat" ? dollarsToCents(flatText, "Flat fee") : null;

    const overrides: Partial<Record<Role, number>> = {};
    for (const role of ROLES) {
      const text = String(data.get(`rate-${role}`) ?? "").trim();
      if (text !== "") overrides[role] = dollarsToCents(text, `${role} rate`);
    }

    const matter = new Matter({
      id: nextId("M"),
      name: String(data.get("name") ?? ""),
      billing: billingType,
      flatFeeCents,
      rateOverridesCents: overrides,
    });
    matters.push(matter);
    resetForm(form);
    $<HTMLLabelElement>("#flat-fee-field").hidden = true;
    return `Added matter "${matter.name}".`;
  });
});

$<HTMLFormElement>("#entry-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  attempt(() => {
    const matter = matterById(String(data.get("matter")));
    const entry = new TimeEntry({
      id: nextId("E"),
      matter,
      person: String(data.get("person") ?? ""),
      role: String(data.get("role")) as Role,
      date: String(data.get("date") ?? ""),
      minutes: Number(data.get("minutes")),
      description: String(data.get("description") ?? ""),
    });
    entries.push(entry);
    resetForm(form);
    return `Logged ${entry.minutes} minutes for ${entry.person}.`;
  });
});

$<HTMLSelectElement>("#invoice-matter").addEventListener("change", () => renderInvoiceChoices());

$<HTMLFormElement>("#invoice-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  attempt(() => {
    const matter = matterById(String(data.get("matter")));
    const chosenIds = new Set<string>();
    form.querySelectorAll<HTMLInputElement>("#invoice-entries input:checked").forEach((box) => {
      chosenIds.add(box.value);
    });
    const discountText = String(data.get("discount") ?? "").trim();
    const invoice = ledger.invoice({
      matter,
      entries: entries.filter((e) => chosenIds.has(e.id)),
      issueDate: String(data.get("issueDate") ?? ""),
      discountPercent: discountText === "" ? 0 : Number(discountText),
    });
    invoices.push(invoice);
    resetForm(form);
    return `Created ${invoice.number} for ${formatMoney(invoice.totalCents)}.`;
  });
});

// ----- start -----
resetForm($<HTMLFormElement>("#entry-form"));
resetForm($<HTMLFormElement>("#invoice-form"));
renderAll();
