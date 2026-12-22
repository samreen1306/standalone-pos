import { amounts, dayKey } from "./commerce";
import type { Entry } from "./commerce";

function xml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[<>&"']/g, (char) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char] || char);
}

function csv(value: string | number) {
  const text = String(value);
  const safe = typeof value === "string" && /^[\s]*[=@+\-\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function ledger(name: string, amount: number, party = false, reference?: string) {
  const sign = party || amount < 0 ? "Yes" : "No";
  return `<LEDGERENTRIES.LIST><LEDGERNAME>${xml(name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${sign}</ISDEEMEDPOSITIVE>` +
    (party ? "<ISPARTYLEDGER>Yes</ISPARTYLEDGER><ISLASTDEEMEDPOSITIVE>Yes</ISLASTDEEMEDPOSITIVE>" : "") +
    `<AMOUNT>${amount.toFixed(2)}</AMOUNT>` +
    (reference ? `<BILLALLOCATIONS.LIST><NAME>${xml(reference)}</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>${amount.toFixed(2)}</AMOUNT></BILLALLOCATIONS.LIST>` : "") +
    "</LEDGERENTRIES.LIST>";
}

export function salesXml(entries: Entry[]) {
  const vouchers = entries.map((entry) => {
    const total = amounts(entry.lines, entry.delivery, true);
    const credit = entry.method === "Credit";
    const party = credit ? entry.customer : entry.method === "Cash" ? "Cash" : entry.method === "UPI" ? "UPI Clearing" : "Card Clearing";
    return `<TALLYMESSAGE><VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${dayKey(entry.date).replaceAll("-", "")}</DATE>` +
      `<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${xml(entry.id)}</VOUCHERNUMBER>` +
      `<NARRATION>${xml(entry.customer)}</NARRATION><PARTYLEDGERNAME>${xml(party)}</PARTYLEDGERNAME>` +
      "<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW><ISINVOICE>No</ISINVOICE>" +
      ledger(party, -entry.total, true, credit ? entry.id : undefined) + ledger("Sales", total.subtotal) +
      (total.tax ? ledger("Output GST", total.tax) : "") + (entry.delivery ? ledger("Delivery Charges", entry.delivery) : "") +
      (total.adjustment ? ledger("Round Off", total.adjustment) : "") + "</VOUCHER></TALLYMESSAGE>";
  });
  return '<?xml version="1.0" encoding="UTF-8"?><ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST>' +
    '<TYPE>Data</TYPE><ID>Vouchers</ID></HEADER><BODY><DESC></DESC><DATA>' + vouchers.join("\n") + '</DATA></BODY></ENVELOPE>';
}

export function exportSales(entries: Entry[], format: "xml" | "csv") {
  const header = ["Invoice", "Date", "Customer", "GSTIN", "Method", "Status", "Taxable", "GST", "Delivery", "Round off", "Total"];
  const data = format === "xml" ? salesXml(entries) : "\uFEFF" + [header, ...entries.map((entry) => {
    const total = amounts(entry.lines, entry.delivery, true);
    return [entry.id, dayKey(entry.date), entry.customer, entry.gstin || "", entry.method || "", entry.status, total.subtotal, total.tax, entry.delivery, total.adjustment, entry.total];
  })].map((row) => row.map(csv).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([data], { type: format === "csv" ? "text/csv;charset=utf-8" : "application/xml;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `ledger-and-loom-sales.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
