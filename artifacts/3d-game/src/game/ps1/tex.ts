const G: Record<string, number[]> = {
  A: [2, 5, 7, 5, 5],
  B: [6, 5, 6, 5, 6],
  C: [3, 4, 4, 4, 3],
  D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7],
  I: [7, 2, 2, 2, 7],
  L: [4, 4, 4, 4, 7],
  O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4],
  R: [6, 5, 6, 5, 5],
  S: [3, 4, 2, 1, 6],
  T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7],
  "0": [7, 5, 5, 5, 7],
  "1": [2, 6, 2, 2, 7],
  "5": [7, 4, 6, 1, 6],
  "6": [3, 4, 6, 5, 7],
  "8": [7, 5, 2, 5, 7],
  "9": [7, 5, 7, 1, 6],
  ".": [0, 0, 0, 2, 0],
  " ": [0, 0, 0, 0, 0],
};

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return c;
  g.imageSmoothingEnabled = false;
  draw(g);
  return c;
}

function blit(g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  g.fillStyle = color;
  let cx = x;
  for (const ch of text) {
    const rows = G[ch] ?? G[" "];
    rows.forEach((bits, row) => {
      for (let col = 0; col < 3; col++) {
        if (bits & (1 << (2 - col))) g.fillRect(cx + col, y + row, 1, 1);
      }
    });
    cx += 4;
  }
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, a: string, b: string, n: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? a : b;
    g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1, 1);
  }
}

export function asphalt() {
  return sheet(32, 32, (g) => {
    g.fillStyle = "#1a1916";
    g.fillRect(0, 0, 32, 32);
    noise(g, 32, 32, "#2a2824", "#100e0c", 70);
  });
}

export function paver() {
  return sheet(32, 32, (g) => {
    g.fillStyle = "#3c3934";
    g.fillRect(0, 0, 32, 32);
    g.strokeStyle = "#242220";
    g.lineWidth = 1;
    for (let y = 0; y < 32; y += 8) {
      const shift = y % 16 === 0 ? 0 : 8;
      for (let x = -8; x < 32; x += 16) {
        g.strokeRect(x + shift + 0.5, y + 0.5, 15, 7);
      }
    }
    noise(g, 32, 32, "#524e46", "#2a2824", 24);
  });
}

export function tile() {
  return sheet(16, 16, (g) => {
    g.fillStyle = "#2a2622";
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#3a342c";
    g.fillRect(0, 0, 8, 8);
    g.fillRect(8, 8, 8, 8);
    g.fillStyle = "#1c1916";
    g.fillRect(0, 7, 16, 1);
    g.fillRect(7, 0, 1, 16);
  });
}

export function cinder() {
  return sheet(32, 16, (g) => {
    g.fillStyle = "#6e685e";
    g.fillRect(0, 0, 32, 16);
    g.fillStyle = "#5c564e";
    g.fillRect(0, 8, 32, 8);
    g.fillStyle = "#3a3630";
    g.fillRect(0, 7, 32, 1);
    g.fillRect(15, 0, 1, 8);
    g.fillRect(7, 8, 1, 8);
    noise(g, 32, 16, "#8a8276", "#4a453e", 18);
  });
}

export function fascia() {
  return sheet(32, 8, (g) => {
    g.fillStyle = "#e07a22";
    g.fillRect(0, 0, 32, 8);
    g.fillStyle = "#f2c14a";
    g.fillRect(0, 0, 32, 2);
    g.fillStyle = "#c44536";
    g.fillRect(0, 6, 32, 2);
  });
}

export function shopSign() {
  return sheet(42, 9, (g) => {
    g.fillStyle = "#1a100c";
    g.fillRect(0, 0, 42, 9);
    blit(g, "LAST STOP", 2, 2, "#f3ead8");
  });
}

export function priceBoard() {
  return sheet(46, 28, (g) => {
    g.fillStyle = "#07080c";
    g.fillRect(0, 0, 46, 28);
    blit(g, "SUPER 1.89", 2, 2, "#3dff6a");
    blit(g, "E10   1.69", 2, 11, "#3dff6a");
    blit(g, "DIESEL1.59", 2, 20, "#ff5a3c");
  });
}

export function sky() {
  return sheet(64, 64, (g) => {
    g.fillStyle = "#070814";
    g.fillRect(0, 0, 64, 64);
    g.translate(32, 24);
    for (let r = 4; r < 48; r += 3) {
      g.strokeStyle = r % 6 === 0 ? "#1c2a4a" : "#101628";
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}
