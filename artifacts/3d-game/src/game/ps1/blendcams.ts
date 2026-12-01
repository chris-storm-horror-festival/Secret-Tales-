export type BlendCam = {
  name: string;
  at: [number, number, number];
  look: [number, number, number];
};

const BLENDER: BlendCam[] = [
  { name: "Camera", at: [20.88, 2.69, -1.57], look: [26.96, 1.73, -6.69] },
  { name: "Camera.001", at: [9.9, 4.62, 85.25], look: [6.14, 1.66, 78.85] },
  { name: "Camera.002", at: [0.53, 1.14, 73.03], look: [2.45, 0.9, 65.27] },
  { name: "Camera.003", at: [6.06, 3.43, 51.22], look: [4.3, 1.99, 58.9] },
  { name: "Camera.004", at: [6.06, 3.43, 51.22], look: [4.3, 1.99, 58.9] },
  { name: "Camera.005", at: [6.16, 3.38, 51.26], look: [4.4, 1.94, 58.94] },
  { name: "Camera.006", at: [6.16, 3.38, 51.26], look: [4.4, 1.94, 58.94] },
  { name: "Camera.007", at: [21.37, 4.88, 21.28], look: [17.45, 3.12, 14.56] },
  { name: "Camera.008", at: [27.65, 3.84, -12.91], look: [22.93, 2.48, -6.59] },
];

function roadCam(name: string, cx: number, cz: number, side: number): BlendCam {
  return {
    name,
    at: [cx + side * 7.2, side > 0 ? 3.6 : 2.7, cz + side * 1.8],
    look: [cx, 1.15, cz - side * 3.5],
  };
}

const extra: BlendCam[] = [];
let stretch = 1;
for (let z = -72; z <= 168; z += 12) {
  const cx = z > 55 ? 6 : z > 8 ? 12 : 16;
  extra.push(roadCam(`Weg ${stretch}A`, cx, z, -1));
  extra.push(roadCam(`Weg ${stretch}B`, cx, z, 1));
  stretch += 1;
}

export const BLEND_CAMS: BlendCam[] = [...BLENDER, ...extra];

export const BLEND_LIGHTS = [
  { x: 17.55, y: 4.1, z: -1.0, color: 0xffe1a8, intensity: 9, distance: 18 },
  { x: 8.62, y: 5.65, z: 5.76, color: 0xffc878, intensity: 11, distance: 20 },
];
