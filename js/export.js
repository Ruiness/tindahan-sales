// Training-data export for the small offline model (later step).
// Version 2 adds the scanned photos and the learned names (aliases).
import { listDays, listPriceItems, listAliases, listPhotos, dayTotal } from './store.js';

// Only confirmed, non-sample days go into training data.
export async function buildTrainingData() {
  const [days, prices, aliases, photos] = await Promise.all([
    listDays(), listPriceItems(), listAliases(), listPhotos(),
  ]);
  const confirmedDays = days.filter((d) => d.confirmed && !d.sample);
  const photoById = new Map(photos.map((p) => [p.id, p]));
  const usedPhotos = [];
  const seen = new Set();
  for (const d of confirmedDays) {
    if (!d.photoId || seen.has(d.photoId)) continue;
    const photo = photoById.get(d.photoId);
    if (!photo) continue;
    seen.add(d.photoId);
    usedPhotos.push({
      id: photo.id,
      date: photo.date,
      dataUrl: photo.dataUrl,
      mimeType: photo.mimeType,
      width: photo.width,
      height: photo.height,
      createdAt: photo.createdAt,
    });
  }
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    priceList: prices.filter((p) => !p.sample).map(({ name, price }) => ({ name, price })),
    aliases: aliases.map(({ key, raw, name, priceItemId }) => ({ key, raw, name, priceItemId })),
    photos: usedPhotos,
    days: confirmedDays.map((d) => ({
      date: d.date,
      source: d.source || 'manual',
      photoId: d.photoId || null,
      items: d.items.map(({ name, price, count }) => ({ name, price, count })),
      total: dayTotal(d),
    })),
  };
}
