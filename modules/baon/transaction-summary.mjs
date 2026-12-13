function amountInCents(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) : 0;
}

export function sumAmounts(transactions) {
  return transactions.reduce((total, transaction) => total + amountInCents(transaction.amount), 0) / 100;
}

export function isInCurrentPeriod(dateString, period, now = new Date()) {
  if (!dateString) return false;
  const transactionDate = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(transactionDate.getTime())) return false;

  if (period === "This Year") {
    return transactionDate.getFullYear() === now.getFullYear();
  }

  if (period === "This Month") {
    return (
      transactionDate.getFullYear() === now.getFullYear() &&
      transactionDate.getMonth() === now.getMonth()
    );
  }

  if (period === "This Week") {
    const startOfWeek = new Date(now);
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(now.getDate() - now.getDay());

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    return transactionDate >= startOfWeek && transactionDate <= endOfWeek;
  }

  return true;
}

export function isAllowanceActive(transaction, today = new Date()) {
  if (transaction.type !== "Allowance") return false;
  if (!transaction.cycle || !transaction.cycleEndDate) {
    return isInCurrentPeriod(transaction.date, "This Month", today);
  }

  const start = new Date(`${transaction.date}T00:00:00`);
  const end = new Date(`${transaction.cycleEndDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  const currentDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return currentDate >= start && currentDate < end;
}

export function getActiveAllowanceTotal(transactions, today = new Date()) {
  return sumAmounts(transactions.filter((transaction) => isAllowanceActive(transaction, today)));
}

export function summarizeExpenses(transactions, period, today = new Date()) {
  const categoriesInCents = { Food: 0, Transportation: 0, School: 0, Others: 0 };
  let totalExpensesInCents = 0;

  transactions
    .filter((transaction) =>
      transaction.type === "Expenses" &&
      transaction.status !== "cancelled" &&
      isInCurrentPeriod(transaction.date, period, today),
    )
    .forEach((transaction) => {
      const amount = amountInCents(transaction.amount);
      totalExpensesInCents += amount;
      const category = Object.prototype.hasOwnProperty.call(categoriesInCents, transaction.category)
        ? transaction.category
        : "Others";
      categoriesInCents[category] += amount;
    });

  return {
    totalExpenses: totalExpensesInCents / 100,
    categories: Object.fromEntries(
      Object.entries(categoriesInCents).map(([category, amount]) => [category, amount / 100]),
    ),
  };
}
