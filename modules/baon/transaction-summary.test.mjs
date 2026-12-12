import assert from "node:assert/strict";
import test from "node:test";
import {
  getActiveAllowanceTotal,
  isAllowanceActive,
  sumAmounts,
  summarizeExpenses,
} from "./transaction-summary.mjs";

test("sums PHP amounts in cents without floating-point drift", () => {
  assert.equal(sumAmounts([{ amount: 0.1 }, { amount: 0.2 }]), 0.3);
});

test("matches the tracker allowance start-inclusive, end-exclusive cycle", () => {
  const allowance = {
    type: "Allowance",
    date: "2026-07-01",
    cycle: "Weekly",
    cycleEndDate: "2026-07-08",
    amount: 125.25,
  };

  assert.equal(isAllowanceActive(allowance, new Date(2026, 6, 1, 12)), true);
  assert.equal(isAllowanceActive(allowance, new Date(2026, 6, 7, 12)), true);
  assert.equal(isAllowanceActive(allowance, new Date(2026, 6, 8, 12)), false);
  assert.equal(getActiveAllowanceTotal([allowance], new Date(2026, 6, 7, 12)), 125.25);
});

test("uses the current month for unscheduled allowances", () => {
  const allowance = { type: "Allowance", date: "2026-07-02", amount: 500 };

  assert.equal(isAllowanceActive(allowance, new Date(2026, 6, 20, 12)), true);
  assert.equal(isAllowanceActive(allowance, new Date(2026, 7, 1, 12)), false);
});

test("summarizes only non-cancelled expenses from the selected period", () => {
  const now = new Date(2026, 6, 15, 12);
  const summary = summarizeExpenses(
    [
      { type: "Expenses", date: "2026-07-02", amount: 10.1, category: "Food" },
      { type: "Expenses", date: "2026-07-03", amount: 0.2, category: "School" },
      { type: "Expenses", date: "2026-07-04", amount: 100, category: "Food", status: "cancelled" },
      { type: "Expenses", date: "2026-06-30", amount: 50, category: "Food" },
    ],
    "This Month",
    now,
  );

  assert.deepEqual(summary, {
    totalExpenses: 10.3,
    categories: { Food: 10.1, Transportation: 0, School: 0.2, Others: 0 },
  });
});
