export const STARTING_PTS = 500;
export const DAILY_CLAIM_PTS = 50;
export const SAFETY_FLOOR_PTS = 100;

export function canAffordPts(balance: number, cost: number): boolean {
  if (!Number.isFinite(balance) || !Number.isFinite(cost)) {
    return false;
  }
  if (balance < 0 || cost < 0) {
    return false;
  }
  return balance >= cost;
}
