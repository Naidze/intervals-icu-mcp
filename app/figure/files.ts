// The athlete's files, inside the app so they need no connection: the website's own (public/watts-next/athlete).
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { gunzipSync } from "fflate";
import { GPUBufferUsage, GPUMapMode, GPUTextureUsage } from "react-native-webgpu";
import * as THREE from "three";

const FILES: Record<string, number> = {
  "man.bin.gz": require("../../public/watts-next/athlete/man.bin.gz"),
  "man-body.webp": require("../../public/watts-next/athlete/man-body.webp"),
  "man-body-muscles.webp": require("../../public/watts-next/athlete/man-body-muscles.webp"),
  "man-body-relief.webp": require("../../public/watts-next/athlete/man-body-relief.webp"),
  "man-body-shine.webp": require("../../public/watts-next/athlete/man-body-shine.webp"),
  "man-head.webp": require("../../public/watts-next/athlete/man-head.webp"),
  "man-head-muscles.webp": require("../../public/watts-next/athlete/man-head-muscles.webp"),
  "man-head-relief.webp": require("../../public/watts-next/athlete/man-head-relief.webp"),
  "man-head-shine.webp": require("../../public/watts-next/athlete/man-head-shine.webp"),
  "woman.bin.gz": require("../../public/watts-next/athlete/woman.bin.gz"),
  "woman-body.webp": require("../../public/watts-next/athlete/woman-body.webp"),
  "woman-body-muscles.webp": require("../../public/watts-next/athlete/woman-body-muscles.webp"),
  "woman-body-relief.webp": require("../../public/watts-next/athlete/woman-body-relief.webp"),
  "woman-body-shine.webp": require("../../public/watts-next/athlete/woman-body-shine.webp"),
  "woman-head.webp": require("../../public/watts-next/athlete/woman-head.webp"),
  "woman-head-muscles.webp": require("../../public/watts-next/athlete/woman-head-muscles.webp"),
  "woman-head-relief.webp": require("../../public/watts-next/athlete/woman-head-relief.webp"),
  "woman-head-shine.webp": require("../../public/watts-next/athlete/woman-head-shine.webp"),
  "woman-hair.webp": require("../../public/watts-next/athlete/woman-hair.webp"),
};

async function load(name: string) {
  const asset = Asset.fromModule(FILES[name]);
  // In an installed Android app a picture comes marked as ready with only its resource name, which can't be read as a
  // file. Marked as not ready, it is copied to one.
  if (asset.localUri && !asset.localUri.includes(":")) {
    asset.localUri = null;
    asset.downloaded = false;
  }
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error(`${name} is missing`);
  return new File(asset.localUri).bytes();
}
const own = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const open = async (name: string): Promise<ImageBitmap> =>
  (RNWebGPU.createImageBitmap as any)(own(await load(name)), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });

/** How the athlete's code reads its files (`gear` in src/watts/figure/real/web.js). `device`: the graphics chip. */
export const filesFor = (device: GPUDevice) => ({
  bytes: async (name: string) => own(gunzipSync(await load(name))),

  async image(name: string) {
    const t = new THREE.Texture((await open(name)) as any);
    t.needsUpdate = true;
    return t;
  },

  // The phone unpacks a picture onto the graphics chip; its dots are read back from there.
  async pixels(name: string) {
    const from = await open(name),
      n = from.width,
      row = Math.ceil((n * 4) / 256) * 256;
    const texture = device.createTexture({
      size: [n, n],
      format: "rgba8unorm",
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const buffer = device.createBuffer({ size: row * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    device.queue.copyExternalImageToTexture({ source: from }, { texture }, [n, n]);
    const todo = device.createCommandEncoder();
    todo.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [n, n]);
    device.queue.submit([todo.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    // n is 512 or 1024, so a row has no padding.
    const data = new Uint8Array(buffer.getMappedRange().slice(0));
    buffer.unmap();
    buffer.destroy();
    texture.destroy();
    return { n, data };
  },
});
