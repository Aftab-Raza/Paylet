export function currencyLabel(code: string): string {
  return code === "INR" ? "₹" : code;
}

// Group whole digits without rounding a decimal amount through a floating point number.
export function displayMoney(code: string, amount: string) {
  const [whole, fraction] = amount.split(".");
  const prefix = code === "INR" ? "₹" : code + " ";
  return prefix + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction && !/^0+$/.test(fraction) ? "." + fraction : "");
}
