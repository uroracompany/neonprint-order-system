// F1-05: sharp (native libvips) is only needed to verify uploaded payment images and to build design previews.
// Importing it at module load made every cold start of api/files pay for it, including the common case of just
// signing a voucher link. It is now loaded on first use and cached for the life of the function instance.
let sharpModule = null;

export const loadSharp = () => {
  if (!sharpModule) sharpModule = import("sharp").then((module) => module.default);
  return sharpModule;
};
