import { characters, looks } from '../render/looks.ts';
import { modelGeometry } from '../render/model_geometry.ts';

/** More than this between what is drawn and what collides, in centimetres, is a mistake. */
export const ALLOWED_GAP = 5;

/** How far what is drawn and what collides are apart, in centimetres. */
export function gapOf(id: string) {
  if (!characters[id]) return 0;
  const { model, size } = looks[id]!;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const [joint, { fill }] of Object.entries(modelGeometry(model))) {
    fill.computeBoundingBox();
    const pivot = model.joints?.[joint]?.pivot ?? [0, 0, 0];
    fill.boundingBox!.min.toArray().forEach((v, i) => (low[i] = Math.min(low[i]!, v + pivot[i]!)));
    fill.boundingBox!.max.toArray().forEach((v, i) => (high[i] = Math.max(high[i]!, v + pivot[i]!)));
  }
  return 100 * Math.max(Math.abs(high[0]! - low[0]! - size.width), Math.abs(high[1]! - size.height), Math.abs(high[2]! - low[2]! - size.depth));
}
