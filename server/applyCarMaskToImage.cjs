// server/applyCarMaskToImage.cjs
//
// Takes a REAL image buffer (your tinted+ceramic car photo)
// and a PNG mask buffer (white w/ alpha from SAM2),
// then applies the mask alpha onto the image so the background becomes transparent.
//
// Output: PNG buffer with transparency (car cutout).

const Jimp = require("jimp");

async function applyCarMaskToImage(imageBuffer, maskBuffer) {
  if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) {
    throw new Error("applyCarMaskToImage: imageBuffer must be a Buffer");
  }
  if (!maskBuffer || !Buffer.isBuffer(maskBuffer)) {
    throw new Error("applyCarMaskToImage: maskBuffer must be a Buffer");
  }

  const img = await Jimp.read(imageBuffer);
  const mask = await Jimp.read(maskBuffer);

  const w = img.bitmap.width;
  const h = img.bitmap.height;

  // If mask size differs, resize mask to match image size.
  if (mask.bitmap.width !== w || mask.bitmap.height !== h) {
    mask.resize(w, h, Jimp.RESIZE_NEAREST_NEIGHBOR);
  }

  const imgData = img.bitmap.data;   // RGBA
  const maskData = mask.bitmap.data; // RGBA

  // Apply mask alpha to image alpha (keep image RGB)
  for (let i = 0; i < imgData.length; i += 4) {
    const maskA = maskData[i + 3];
    imgData[i + 3] = maskA;
  }

  // Return transparent PNG
  return await img.getBufferAsync(Jimp.MIME_PNG);
}

module.exports = { applyCarMaskToImage };

