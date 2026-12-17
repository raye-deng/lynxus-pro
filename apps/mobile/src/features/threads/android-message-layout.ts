export function androidUserBubbleLimit(contentWidth: number, split: boolean) {
  return Math.min(480, Math.max(0, contentWidth) * (split ? 0.72 : 0.86));
}
