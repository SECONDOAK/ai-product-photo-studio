// Turns an uploaded or pasted image into a data URL. iPhone photos (HEIC/HEIF)
// are converted to JPEG first: only Safari can show them, and the converter
// is loaded on demand since it's large.

const looksLikeHeic = (file: Blob, name = '') =>
  /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(name);

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });

export async function imageFileToDataUrl(file: File): Promise<string> {
  if (looksLikeHeic(file, file.name)) {
    try {
      const { heicTo } = await import('heic-to');
      const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 });
      return await readAsDataUrl(jpeg);
    } catch (e) {
      console.error('HEIC conversion failed', e);
      throw new Error("Couldn't convert this HEIC photo. Try exporting it as JPEG.");
    }
  }
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image.');
  return readAsDataUrl(file);
}
