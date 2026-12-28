// Training-data export for the small offline model (later step).
// Step 1 builds the data but does not show a download button yet.
import { listDays, listPriceItems, dayTotal } from './store.js';

// Only confirmed, non-sample days go into training data.
export async function buildTrainingData() {
  const [days, prices] = await Promise.all([listDays(), listPriceItems()]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    priceList: prices.filter((p) => !p.sample).map(({ name, price }) => ({ name, price })),
    days: days
      .filter((d) => d.confirmed && !d.sample)
      .map((d) => ({
        date: d.date,
        items: d.items.map(({ name, price, count }) => ({ name, price, count })),
        total: dayTotal(d),
      })),
  };
}
