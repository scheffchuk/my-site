const STAMP_SILHOUETTE_WIDTH = 188;
const STAMP_SILHOUETTE_HEIGHT = 252;
const PERFORATION_PITCH = 16;
const PERFORATION_RADIUS = 5.25;
const PERFORATION_EDGE_OFFSET = 2;

function fmt(value: number): string {
  return Number(value.toFixed(3)).toString();
}

function buildStampSilhouettePath(): string {
  const w = STAMP_SILHOUETTE_WIDTH;
  const h = STAMP_SILHOUETTE_HEIGHT;
  const r = PERFORATION_RADIUS;
  const halfChord = Math.sqrt(
    r * r - PERFORATION_EDGE_OFFSET * PERFORATION_EDGE_OFFSET,
  );
  const cornerInset = halfChord - PERFORATION_EDGE_OFFSET;
  const firstCenter = PERFORATION_PITCH - PERFORATION_EDGE_OFFSET;
  const arc = `A ${fmt(r)} ${fmt(r)} 0 0 0`;

  const horizontalCenters: number[] = [];
  for (let cx = firstCenter; cx <= w - firstCenter; cx += PERFORATION_PITCH) {
    horizontalCenters.push(cx);
  }

  const verticalCenters: number[] = [];
  for (let cy = firstCenter; cy <= h - firstCenter; cy += PERFORATION_PITCH) {
    verticalCenters.push(cy);
  }

  const commands: string[] = [`M ${fmt(cornerInset)} 0`];

  for (const cx of horizontalCenters) {
    commands.push(`L ${fmt(cx - halfChord)} 0 ${arc} ${fmt(cx + halfChord)} 0`);
  }
  commands.push(`L ${fmt(w - cornerInset)} 0 ${arc} ${w} ${fmt(cornerInset)}`);

  for (const cy of verticalCenters) {
    commands.push(
      `L ${w} ${fmt(cy - halfChord)} ${arc} ${w} ${fmt(cy + halfChord)}`,
    );
  }
  commands.push(
    `L ${w} ${fmt(h - cornerInset)} ${arc} ${fmt(w - cornerInset)} ${h}`,
  );

  for (let i = horizontalCenters.length - 1; i >= 0; i -= 1) {
    const cx = horizontalCenters[i];
    commands.push(
      `L ${fmt(cx + halfChord)} ${h} ${arc} ${fmt(cx - halfChord)} ${h}`,
    );
  }
  commands.push(`L ${fmt(cornerInset)} ${h} ${arc} 0 ${fmt(h - cornerInset)}`);

  for (let i = verticalCenters.length - 1; i >= 0; i -= 1) {
    const cy = verticalCenters[i];
    commands.push(`L 0 ${fmt(cy + halfChord)} ${arc} 0 ${fmt(cy - halfChord)}`);
  }
  commands.push(`L 0 ${fmt(cornerInset)} ${arc} ${fmt(cornerInset)} 0 Z`);

  return commands.join(" ");
}

export const STAMP_SILHOUETTE_VIEWBOX = `0 0 ${STAMP_SILHOUETTE_WIDTH} ${STAMP_SILHOUETTE_HEIGHT}`;
export const STAMP_SILHOUETTE_PATH = buildStampSilhouettePath();
