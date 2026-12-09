import * as THREE from "three";

/**
 * Procedural yellow steel-tape ruler. 2048 px covers 500 mm.
 *
 * The V axis is the blade width, so the rolled top edge, the tick field, the
 * concave channel shadow and the lower lip are painted as one vertical light
 * gradient. Marks sit in the top ~55% of the width, like a real tape; the lower
 * body stays clean yellow. This is what stops the blade reading as a striped
 * ribbon at gameplay distance.
 */
export function createRulerTexture(): THREE.CanvasTexture {
  const width = 2048;
  const height = 256;
  const mmSpan = 500;
  const pxPerMm = width / mmSpan;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for ruler texture");

  // Steel body: bright rolled top edge, warm yellow face, dark lower lip.
  const steel = ctx.createLinearGradient(0, 0, 0, height);
  steel.addColorStop(0.0, "#fff6d2");
  steel.addColorStop(0.035, "#ffe27c");
  steel.addColorStop(0.1, "#f9d02e");
  steel.addColorStop(0.26, "#f6c819");
  steel.addColorStop(0.44, "#eeba08");
  steel.addColorStop(0.62, "#e4ae05");
  steel.addColorStop(0.78, "#f0bd0a");
  steel.addColorStop(0.92, "#c99205");
  steel.addColorStop(1.0, "#8f6703");
  ctx.fillStyle = steel;
  ctx.fillRect(0, 0, width, height);

  // Brushed rolling marks along the length.
  for (let i = 0; i < 150; i++) {
    const y = Math.random() * height;
    const alpha = 0.014 + Math.random() * 0.038;
    ctx.strokeStyle = Math.random() > 0.55 ? `rgba(255,255,255,${alpha})` : `rgba(96,62,0,${alpha})`;
    ctx.lineWidth = 0.5 + Math.random() * 1.3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= width; x += 160) {
      ctx.lineTo(x, y + Math.sin(x * 0.01 + i) * 1.2);
    }
    ctx.stroke();
  }

  // Concave U-channel light: bright upper lip, amber trough, reflected lower lip.
  const channel = ctx.createLinearGradient(0, 0, 0, height);
  channel.addColorStop(0.0, "rgba(255,252,232,0.55)");
  channel.addColorStop(0.09, "rgba(255,248,206,0.16)");
  channel.addColorStop(0.24, "rgba(255,255,255,0.02)");
  channel.addColorStop(0.46, "rgba(90,54,0,0.06)");
  channel.addColorStop(0.64, "rgba(74,42,0,0.26)");
  channel.addColorStop(0.78, "rgba(96,60,0,0.08)");
  channel.addColorStop(0.9, "rgba(255,240,190,0.18)");
  channel.addColorStop(1.0, "rgba(30,18,0,0.55)");
  ctx.fillStyle = channel;
  ctx.fillRect(0, 0, width, height);

  // Soft specular streak across the upper face of the channel.
  const spec = ctx.createLinearGradient(0, 150, 0, 214);
  spec.addColorStop(0, "rgba(255,255,255,0)");
  spec.addColorStop(0.38, "rgba(255,255,242,0.3)");
  spec.addColorStop(0.55, "rgba(255,255,242,0.14)");
  spec.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = spec;
  ctx.fillRect(0, 150, width, 64);
  ctx.fillStyle = "rgba(255,255,250,0.4)";
  ctx.fillRect(0, 174, width, 3);
  ctx.fillStyle = "rgba(96,58,0,0.18)";
  ctx.fillRect(0, 216, width, 10);

  // Rolled edges: a hard scribe at the top, a soft roll at the bottom.
  ctx.fillStyle = "rgba(26,18,8,0.92)";
  ctx.fillRect(0, 0, width, 5);
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.fillRect(0, 5, width, 2);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(0, height - 14, width, 2);
  ctx.fillStyle = "rgba(26,18,8,0.5)";
  ctx.fillRect(0, height - 8, width, 8);

  const drawTick = (x: number, len: number, weight: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x - weight / 2), 7, weight, len);
  };

  // Metric tick field, top edge only. The 5 cm and 10 cm marks are deliberately
  // wide: at play distance a centimetre is ~2 screen pixels, so only the coarse
  // marks survive minification. Thin mm marks add texture up close.
  for (let mm = 0; mm <= mmSpan; mm++) {
    const x = mm * pxPerMm;
    if (mm % 100 === 0) {
      drawTick(x, 100, 36, "rgba(29,21,10,0.97)");
      ctx.fillStyle = "#a92f17";
      ctx.fillRect(Math.round(x - 7), 7, 14, 50);
    } else if (mm % 50 === 0) {
      drawTick(x, 76, 17, "rgba(29,21,10,0.94)");
    } else if (mm % 10 === 0) {
      drawTick(x, 48, 6, "rgba(29,21,10,0.62)");
    }
    // Below a centimetre the marks only blur together at gameplay distance;
    // the clear scale is what reads as a tape, not a zipper.
  }

  // Numbers sit below the ticks, along the clean body.
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (let mm = 100; mm <= mmSpan; mm += 100) {
    const x = mm * pxPerMm;
    ctx.font = "700 44px ui-monospace, 'Cascadia Mono', Consolas, monospace";
    ctx.fillStyle = "rgba(150,42,20,0.92)";
    ctx.fillText(String(mm / 10), Math.round(x + 24), 176);
  }

  // Brand line, low contrast, repeats with the tape.
  ctx.font = "700 15px ui-monospace, 'Cascadia Mono', Consolas, monospace";
  ctx.fillStyle = "rgba(38,26,10,0.28)";
  for (let x = 250; x < width; x += 1024) {
    ctx.fillText("TM-SNAP 5m", x, height - 34);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/** Soft radial sprite used for steam and contact shadows. */
export function createSoftTexture(inner = "rgba(255,255,255,0.9)", outer = "rgba(255,255,255,0)"): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for soft texture");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.55, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
