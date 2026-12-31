/** 帽子の正面のマークの形。STAR・CROWN・LEAF は図形、ほかは文字として描く。大きさは中心から±1 */
const SHAPES: Record<string, readonly (readonly [number, number])[]> = {
  STAR: Array.from({ length: 10 }, (_, i) => {
    const [r, a] = [i % 2 ? 0.42 : 1, (i * Math.PI) / 5];
    return [Math.sin(a) * r, -Math.cos(a) * r] as const;
  }),
  CROWN: [[-0.8, 0.7], [-1, -0.4], [-0.5, 0.05], [-0.35, -0.65], [0, -0.05], [0.35, -0.65], [0.5, 0.05], [1, -0.4], [0.8, 0.7]],
  LEAF: [
    [0, -1], [0.2, -0.62], [0.42, -0.74], [0.32, -0.2], [0.6, -0.48], [0.68, -0.32], [1, -0.38], [0.88, -0.06], [1, 0.04], [0.5, 0.44], [0.56, 0.6], [0.07, 0.52], [0.07, 1],
    [-0.07, 1], [-0.07, 0.52], [-0.56, 0.6], [-0.5, 0.44], [-1, 0.04], [-0.88, -0.06], [-1, -0.38], [-0.68, -0.32], [-0.6, -0.48], [-0.32, -0.2], [-0.42, -0.74], [-0.2, -0.62],
  ],
};

/** 今の原点を中心に、マークを描く。size は文字の大きさ */
export function paintMark(ctx: CanvasRenderingContext2D, mark: string, color: string, rim: string, size: number): void {
  const shape = SHAPES[mark];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = rim;
  ctx.fillStyle = color;
  ctx.lineWidth = size * 0.1;
  if (shape) {
    ctx.beginPath();
    for (const [x, y] of shape) ctx.lineTo(x * size * 0.42, y * size * 0.42);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  } else {
    ctx.font = `900 ${mark.length > 1 ? size * 0.72 : size}px "Times New Roman", "Yu Mincho", serif`;
    ctx.strokeText(mark, 0, 0);
    ctx.fillText(mark, 0, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.025;
    ctx.strokeText(mark, 0, 0);
  }
  ctx.restore();
}
