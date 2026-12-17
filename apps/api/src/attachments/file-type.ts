/**
 * Tipo do arquivo decidido pelos BYTES, nunca pelo nome ou pelo Content-Type que o
 * cliente declarou (ambos são controlados por quem envia). Só formatos de documento
 * e imagem clínica; nada executável nem HTML/SVG (que rodariam script no navegador).
 */
export interface DetectedType {
  mime: string;
  ext: string;
}

export function detectFileType(buf: Buffer): DetectedType | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/**
 * Nome para exibir/baixar: só o último segmento, sem caracteres de controle, barras,
 * aspas ou quebras de linha (header injection), com a extensão coerente com o conteúdo.
 */
export function safeFileName(original: string | undefined, ext: string): string {
  const base = (original ?? '')
    .normalize('NFC')
    .split(/[\\/]/)
    .pop()!
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>|:*?;]/g, '')
    .replace(/\.[^.]*$/, '') // tira a extensão declarada: usamos a detectada
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 100);
  return `${base || 'documento'}.${ext}`;
}
