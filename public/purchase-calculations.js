/* Shared quantity and price calculations for product details and the cart. */
(function initializePurchaseCalculations(global) {
  const isPriced = (value) => value !== null && value !== "" && value !== undefined &&
    Number.isFinite(Number(value)) && Number(value) >= 0;

  function weightRules(product) {
    const minimum = Math.max(1, Math.ceil(Number(product.minimumWeightGrams) || 50));
    const step = Math.max(1, Math.ceil(Number(product.weightStepGrams) || 50));
    return { minimum: Math.ceil(minimum / step) * step, step };
  }

  function validQuantity(product, value) {
    const quantity = Number(value);
    if (!Number.isFinite(quantity) || quantity <= 0) return false;
    if (product.saleType === "weight") {
      const { minimum, step } = weightRules(product);
      return Number.isSafeInteger(quantity) && quantity >= minimum && quantity % step === 0;
    }
    if (product.saleType === "liter") {
      const step = Math.max(0.01, Number(product.amountStep) || 0.25);
      return Math.abs(quantity / step - Math.round(quantity / step)) < 0.0001;
    }
    return Number.isSafeInteger(quantity);
  }

  function weightForBudget(amount, product) {
    if (!isPriced(amount) || Number(amount) <= 0 || !isPriced(product.price) || Number(product.price) <= 0) return null;
    const { minimum, step } = weightRules(product);
    const rawGrams = Number(amount) / Number(product.price) * 1000;
    // Round down to the scale's increment so the final price stays within the budget.
    const grams = Math.floor(rawGrams / step + 1e-9) * step;
    return Number.isSafeInteger(grams) && grams >= minimum ? grams : null;
  }

  function lineTotal(product, quantity) {
    if (!product || !isPriced(product.price) || !validQuantity(product, quantity)) return null;
    const amount = Number(product.price) * Number(quantity) / (product.saleType === "weight" ? 1000 : 1);
    if (!Number.isFinite(amount)) return null;
    return Math.round((amount + Number.EPSILON) * 100) / 100;
  }

  function normalizeCustomer(input = {}) {
    const name = String(input.name || "").trim().replace(/\s+/g, " ");
    const phone = String(input.phone || "").replace(/\D/g, "");
    const notes = String(input.notes || "").replace(/\r\n?/g, "\n").trim();
    if (name.length < 2 || name.length > 80 || phone.length < 8 || phone.length > 15 || notes.length > 400) return null;
    return { name, phone, notes };
  }

  function orderMessage(lines, format, customerInput) {
    if (!Array.isArray(lines) || !lines.length) return null;
    const customer = normalizeCustomer(customerInput);
    if (!customer) return null;
    const containsDemo = lines.some((line) => line.product?.isDemo);
    const totals = lines.map((line) => lineTotal(line.product, line.quantity));
    if (totals.some((total) => total === null || !Number.isFinite(total))) return null;
    const subtotal = Math.round(totals.reduce((sum, total) => sum + total, 0) * 100) / 100;
    const entries = lines.map(({ product, quantity }, index) => {
      const price = format.price(product.price);
      const total = format.price(totals[index]);
      const name = String(product.name || "منتج").replace(/[\r\n]+/g, " ").trim().slice(0, 100);
      if (product.saleType === "weight") return `${name}: ${format.weight(quantity)} × ${price} للكيلو = ${total}`;
      if (product.saleType === "liter") return `${name}: ${format.quantity(quantity)} لتر × ${price} للتر = ${total}`;
      return `${name}: ${quantity} × ${price} للقطعة = ${total}`;
    });
    const message = ["طلب من أبو عمار Products", `اسم العميل: ${customer.name}`, `هاتف العميل: ${customer.phone}`,
      ...(customer.notes ? [`ملاحظات: ${customer.notes}`] : []), ...(containsDemo ? ["تنبيه: يتضمن الطلب بيانات تجريبية للاختبار فقط."] : []),
      ...entries, `الإجمالي: ${format.price(subtotal)}`].join("\n");
    return { message, subtotal };
  }

  const api = Object.freeze({ isPriced, weightRules, validQuantity, weightForBudget, lineTotal, normalizeCustomer, orderMessage });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.StorefrontPurchase = api;
})(globalThis);
