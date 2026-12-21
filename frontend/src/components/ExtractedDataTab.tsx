"use client";

import type { ArtworkVersion, ProductMaster } from "@/lib/types";

function strVal(v: unknown): string {
  if (v == null || v === "") return "—";
  if (Array.isArray(v)) return v.length > 0 ? v.join(", ") : "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

export function ExtractedDataTab({
  version,
  master,
}: {
  version: ArtworkVersion;
  master: ProductMaster | null;
}) {
  const ex = (version.extracted_data || {}) as Record<string, unknown>;
  const leg = version.legibility_metrics || {};

  const rows: {
    field: string;
    masterVal: string;
    extractedVal: string;
    status: "pass" | "fail" | "info";
  }[] = [
    {
      field: "Product Name",
      masterVal: master?.product_name || "—",
      extractedVal: strVal(ex.product_name),
      status: master
        ? strVal(ex.product_name) === master.product_name
          ? "pass"
          : "fail"
        : "info",
    },
    {
      field: "Net Qty (F/B)",
      masterVal: master?.net_quantity || "—",
      extractedVal: `${strVal(ex.front_net_qty)} / ${strVal(ex.back_net_qty)}`,
      status: master
        ? strVal(ex.back_net_qty).toLowerCase() ===
            master.net_quantity.toLowerCase() &&
          strVal(ex.front_net_qty).toLowerCase() ===
            master.net_quantity.toLowerCase()
          ? "pass"
          : "fail"
        : "info",
    },
    {
      field: "MRP (INR)",
      masterVal: master ? `MRP Rs ${master.mrp_inr.toFixed(2)}` : "—",
      extractedVal: strVal(ex.mrp_raw),
      status: master
        ? Number(ex.mrp_numeric) === master.mrp_inr
          ? "pass"
          : "fail"
        : "info",
    },
    {
      field: "Tax Line",
      masterVal: "Inclusive of all taxes",
      extractedVal: strVal(ex.has_inclusive_of_taxes),
      status: ex.has_inclusive_of_taxes ? "pass" : "fail",
    },
    {
      field: "Batch No.",
      masterVal: "Required (R1.5)",
      extractedVal: strVal(ex.batch_no),
      status: ex.batch_no ? "pass" : "fail",
    },
    {
      field: "Mfg. Date",
      masterVal: "MM/YYYY (R1.6)",
      extractedVal: strVal(ex.mfg_date),
      status: ex.mfg_date ? "pass" : "fail",
    },
    {
      field: "Expiry Date",
      masterVal: "After Mfg. (R1.7)",
      extractedVal: strVal(ex.expiry_date),
      status: ex.expiry_date ? "pass" : "fail",
    },
    {
      field: "Manufacturer",
      masterVal: "Name, Address, PIN",
      extractedVal: strVal(ex.manufacturer_details),
      status: ex.manufacturer_details ? "pass" : "fail",
    },
    {
      field: "Mfg. Licence",
      masterVal: "Required (R1.9)",
      extractedVal: strVal(ex.mfg_licence_no),
      status: ex.mfg_licence_no ? "pass" : "fail",
    },
    {
      field: "Customer Care",
      masterVal: "Email / Phone (R1.10)",
      extractedVal: strVal(ex.customer_care),
      status: ex.customer_care ? "pass" : "fail",
    },
    {
      field: "Headings",
      masterVal: "DIRECTIONS, INGREDIENTS, CAUTION",
      extractedVal: strVal(ex.back_headings),
      status:
        Array.isArray(ex.back_headings) &&
        ["DIRECTIONS", "INGREDIENTS", "CAUTION"].every((h) =>
          (ex.back_headings as string[]).map((x) => x.toUpperCase()).includes(h)
        )
          ? "pass"
          : "fail",
    },
    {
      field: "Ingredients",
      masterVal: master ? master.ingredients_in_order.join(", ") : "—",
      extractedVal: strVal(ex.ingredients_list),
      status:
        master &&
        Array.isArray(ex.ingredients_list) &&
        master.ingredients_in_order.join("|").toLowerCase() ===
          (ex.ingredients_list as string[]).join("|").toLowerCase()
          ? "pass"
          : master
          ? "fail"
          : "info",
    },
    {
      field: "Front Claims",
      masterVal: master ? master.approved_claims.join("; ") : "—",
      extractedVal: strVal(ex.front_claims),
      status: (version.check_findings || []).some((f) =>
        f.rule_id.startsWith("Rule 3")
      )
        ? "fail"
        : "pass",
    },
    {
      field: "MRP Legibility",
      masterVal: `≥ ${(leg.threshold ?? 0.8).toFixed(2)}× base`,
      extractedVal:
        leg.mrp_px != null && leg.ingredients_px != null && leg.mrp_ratio != null
          ? `${leg.mrp_px}px / ${leg.ingredients_px}px (${leg.mrp_ratio.toFixed(2)}×)`
          : "—",
      status: leg.mrp_too_small ? "fail" : leg.mrp_ratio != null ? "pass" : "info",
    },
    {
      field: "Net Qty Legibility",
      masterVal: `≥ ${(leg.threshold ?? 0.8).toFixed(2)}× base`,
      extractedVal:
        leg.net_qty_px != null &&
        leg.ingredients_px != null &&
        leg.net_qty_ratio != null
          ? `${leg.net_qty_px}px / ${leg.ingredients_px}px (${leg.net_qty_ratio.toFixed(2)}×)`
          : "—",
      status: leg.net_qty_too_small
        ? "fail"
        : leg.net_qty_ratio != null
        ? "pass"
        : "info",
    },
  ];

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
        <span>
          Source ·{" "}
          {version.extraction_source === "gemini_vision"
            ? "Live Vision Read"
            : "Seeded Proof Read"}
        </span>
        {version.sku_match_confidence != null && (
          <span className="tabular-nums text-ink">
            SKU Match {(version.sku_match_confidence * 100).toFixed(0)}%
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-rule bg-mat/50 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              <th className="px-3.5 py-2.5">Spec</th>
              <th className="px-3 py-2.5">Product Master</th>
              <th className="px-3 py-2.5">Extracted Copy</th>
              <th className="px-3.5 py-2.5 text-right">Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {rows.map((r) => (
              <tr key={r.field} className="align-top hover:bg-mat/30">
                <td className="px-3.5 py-2.5 font-medium text-ink whitespace-nowrap">
                  {r.field}
                </td>
                <td className="max-w-[155px] px-3 py-2.5 text-ink-muted break-words">
                  {r.masterVal}
                </td>
                <td className="max-w-[185px] px-3 py-2.5 font-mono text-[11px] text-ink break-words">
                  {r.extractedVal}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono text-[10px] uppercase whitespace-nowrap">
                  {r.status === "pass" ? (
                    <span style={{ color: "var(--botanical)" }}>OK</span>
                  ) : r.status === "fail" ? (
                    <span style={{ color: "var(--vermilion)" }}>Flag</span>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
