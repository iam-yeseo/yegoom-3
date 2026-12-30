import { MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial } from "three";
import { STOP_LINE } from "./cab";
import { painted, signFont, type Scenery } from "./scenery";

// Eight 625 mm sleeper bays. Bake small fastening plates and contact shadows
// into the ballast rather than submitting thousands of individual fasteners.
function railbed(world: Scenery) {
  const map = world.finish("ballast", 864, 800, "#666465", (ctx, image) => {
    if (image) ctx.drawImage(image, 0, 0, 864, 800);
    ctx.fillStyle = "#11131962";
    ctx.fillRect(0, 0, 864, 800);
    for (let y = 50; y < 800; y += 100) {
      const sleeper = ctx.createLinearGradient(0, y - 21, 0, y + 21);
      sleeper.addColorStop(0, "#c2b8ab"); sleeper.addColorStop(0.15, "#948978");
      sleeper.addColorStop(0.85, "#786f65"); sleeper.addColorStop(0.9, "#463f39");
      ctx.fillStyle = "#0b08069e";
      ctx.fillRect(226, y - 21, 412, 55);
      ctx.fillStyle = sleeper;
      ctx.fillRect(232, y - 21, 400, 42);
      for (const rail of [312, 552]) {
        ctx.fillStyle = "#241e19";
        ctx.fillRect(rail - 29, y - 17, 58, 35);
        for (const dx of [-20, 20]) {
          ctx.fillStyle = "#725044";
          ctx.fillRect(rail + dx - 6, y - 13, 12, 23);
          ctx.fillStyle = "#b99572";
          ctx.fillRect(rail + dx - 5, y - 8, 10, 7);
        }
      }
    }
    if (image) {
      ctx.globalAlpha = 0.18;
      ctx.drawImage(image, 0, 0, 864, 800);
      ctx.globalAlpha = 1;
    }
    const shade = ctx.createLinearGradient(0, 0, 864, 0);
    for (const [at, alpha] of [[0, 0.86], [0.26, 0], [0.36, 0.54], [0.4, 0.08], [0.5, 0.3],
      [0.6, 0.08], [0.64, 0.54], [0.74, 0], [1, 0.86]]) shade.addColorStop(at, `rgba(7,11,15,${alpha})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 864, 800);
  });
  map.repeat.y = world.length / 5;
  map.anisotropy = 8;
  world.panel(new MeshLambertMaterial({ map }), 0, 0, world.center, 5.4, world.length, 0, -Math.PI / 2);
}

export function buildTrack(world: Scenery) {
  const { course, center, length, mark } = world;
  railbed(world);
  const steel = new MeshPhongMaterial({ color: 0xb7b7b9, specular: 0xe4e4e8, shininess: 18 });
  const glint = new MeshBasicMaterial({ color: course.route.underground ? 0x9dabae : 0xe6e3db });
  for (const side of [-1, 1]) {
    const x = side * 0.75;
    world.box(0x493a33, x, 0.018, center, 0.155, 0.036, length);
    world.box(0x755444, x, 0.081, center, 0.037, 0.115, length);
    world.box(steel, x, 0.142, center, 0.073, 0.045, length);
    world.panel(glint, x - side * 0.024, 0.166, center, 0.018, length, 0, -Math.PI / 2);
    world.box(0x696664, side * 2.26, 0.1, center, 0.88, 0.24, length);
    world.box(0x38383d, side * 1.78, 0.08, center, 0.07, 0.18, length);
    for (let z = world.end; z < world.start; z += 2) {
      world.box(0x343438, side * 2.26, 0.22, z, 0.87, 0.005, 0.028);
    }
  }

  // The stop line is calibrated to the front bumper, above the rail head.
  world.box(new MeshBasicMaterial({ color: 0xffdb38 }), 0, STOP_LINE.y, mark, 2.72, STOP_LINE.height, STOP_LINE.depth);
  for (const x of [-1.56, 1.54]) {
    for (let i = 0; i < 9; i++) world.box(i % 2 ? 0x1a1920 : 0xffcf22, x, 0.07 + i * 0.13, mark, 0.095, 0.13, 0.095);
  }
  for (const distance of [300, 200, 100, 50, 0]) {
    const stop = distance === 0, z = mark + distance;
    const map = painted(192, 192, ctx => {
      ctx.translate(96, 96);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#161820"; ctx.fillRect(-67, -67, 134, 134);
      ctx.fillStyle = stop ? "#ffdc42" : "#fcfff9"; ctx.fillRect(-59, -59, 118, 118);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = "#14171b"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = signFont(51);
      ctx.fillText(stop ? "정지" : String(distance), 0, 3, 114);
    });
    const size = stop ? 1.1 : 0.84, y = stop ? 2.26 : 1.61;
    world.panel(new MeshBasicMaterial({ map, alphaTest: 0.5 }), -2.03, y, z, size, size);
    world.box(0x787a7d, -2.03, y / 2, z - 0.04, 0.058, y, 0.064);
  }
}
