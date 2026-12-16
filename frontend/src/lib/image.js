// Photos are shrunk in the browser before they are uploaded. The server (a Vercel
// function) accepts at most 4.5 MB per request, and phone photos are often 3-8 MB.
// A large photo becomes a JPEG of at most 1600 px on its longest side (about
// 200-500 KB), which is still plenty for the server's checks and for matching.
const MAX_SIDE = 1600;
const QUALITY = 0.85;
const SMALL_ENOUGH = 900 * 1024;

// Leave room for the form fields in the same request.
export const REQUEST_LIMIT = 4.2 * 1024 * 1024;

export async function shrinkImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;

    let bitmap;
    try {
        bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
        return file; // the browser cannot read it: let the server decide
    }

    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= SMALL_ENOUGH) {
        bitmap.close();
        return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff"; // transparent PNG areas become white, not black
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
}

export const shrinkAll = files => Promise.all(files.map(shrinkImage));

export const totalSize = files => files.reduce((sum, file) => sum + file.size, 0);

export const TOO_BIG_TOGETHER = "These photos are too large to send together. Remove one or use smaller photos.";
