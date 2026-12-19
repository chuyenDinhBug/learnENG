export function isSupportedMediaFile(file: File) {
  return file.type.startsWith('image/');
}

export function readMediaFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Không thể đọc ảnh.')), { once: true });
    reader.addEventListener('error', () => reject(new Error('Không thể đọc ảnh.')), { once: true });
    reader.readAsDataURL(file);
  });
}
