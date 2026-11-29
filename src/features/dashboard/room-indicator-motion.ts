type Axis = "x" | "y";

export function stretchBetween(from: DOMRect, to: DOMRect, axis: Axis) {
  const x = from.left + (from.width - to.width) / 2 - to.left;
  const y = from.top + (from.height - to.height) / 2 - to.top;
  const scaleX = from.width / to.width;
  const scaleY = from.height / to.height;
  const distance = Math.abs(axis === "x" ? x : y);
  const length = axis === "x" ? to.width : to.height;
  const stretch = Math.min(distance / length, 1) * 0.58;

  return [
    { offset: 0, transform: frame(x, y, scaleX, scaleY) },
    {
      offset: 0.33,
      transform: shape(0.47, 1 + stretch, 0.91),
    },
    {
      offset: 0.77,
      transform: shape(0.97, 1 + stretch * 0.13, 0.98),
    },
    { offset: 0.9, transform: shape(1, 0.97, 1.02) },
    { offset: 1, transform: "none" },
  ];

  function shape(progress: number, along: number, across: number) {
    const width =
      (scaleX + (1 - scaleX) * progress) * (axis === "x" ? along : across);
    const height =
      (scaleY + (1 - scaleY) * progress) * (axis === "y" ? along : across);
    return frame(x * (1 - progress), y * (1 - progress), width, height);
  }
}

function frame(x: number, y: number, scaleX: number, scaleY: number) {
  return `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`;
}
