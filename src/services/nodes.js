import { listNodes as listDataNodes } from '../data/nodes.js';

export async function listNodes() {
  return listDataNodes({ activeOnly: true });
}
