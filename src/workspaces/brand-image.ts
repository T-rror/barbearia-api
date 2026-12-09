import { BadRequestException } from '@nestjs/common';

// Small, raster-only image payloads in the existing tenant-scoped brand JSON.
// No remote URLs, SVG, shared files, or user-provided filesystem paths.
export const COVER_LIMIT = 220_000;
export const LOGO_LIMIT = 80_000;
export const GALLERY_LIMIT = 100_000;
export const GALLERY_MAX = 6;

export function validBrandImage(
  value: unknown,
  maxLength: number,
): value is string {
  if (value === '') return true;
  if (typeof value !== 'string' || value.length > maxLength) return false;
  const match =
    /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.toString('base64') !== match[2]) return false;
  if (match[1] === 'webp') {
    if (
      bytes.length < 24 ||
      bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WEBP' ||
      bytes.readUInt32LE(4) + 8 !== bytes.length
    )
      return false;
    return ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16));
  }
  if (match[1] === 'png') {
    if (
      bytes.length < 33 ||
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      bytes.toString('ascii', 12, 16) !== 'IHDR'
    )
      return false;
    const width = bytes.readUInt32BE(16),
      height = bytes.readUInt32BE(20);
    return (
      width > 0 &&
      height > 0 &&
      width <= 1600 &&
      height <= 1600 &&
      bytes.subarray(-8, -4).toString('ascii') === 'IEND'
    );
  }
  return (
    bytes.length > 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  );
}
export function requireBrandImage(value: unknown, maxLength: number): string {
  if (!validBrandImage(value, maxLength))
    throw new BadRequestException(
      'Imagem inválida ou acima do limite. Envie uma imagem PNG, JPEG ou WebP.',
    );
  return value;
}
// Existing repository-owned pilot assets, granted only to the provisioned workspace.
const pilotAssets = {
  photo: '/imagens/hero-full.png',
  logo: '/imagens/logo.png',
};
export function existingPilotAsset(
  workspaceId: string,
  kind: 'photo' | 'logo',
  value: unknown,
): value is string {
  return (
    workspaceId === '4114f519-0c50-43e0-9a9d-a575d814ef46' &&
    value === pilotAssets[kind]
  );
}
const galleryAssets = [
  '/imagens/corte1.jpg',
  '/imagens/corte2.jpg',
  '/imagens/corte3.jpg',
  '/imagens/corte5.jpg',
];
export function existingPilotGallery(
  workspaceId: string,
  value: unknown,
): string[] {
  return workspaceId === '4114f519-0c50-43e0-9a9d-a575d814ef46' &&
    Array.isArray(value)
    ? value.filter(
        (path): path is string =>
          typeof path === 'string' && galleryAssets.includes(path),
      )
    : [];
}
export function readGallery(workspaceId: string, value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const pilot = existingPilotGallery(workspaceId, value);
  return [
    ...new Set(
      value.filter(
        (item): item is string =>
          typeof item === 'string' &&
          item !== '' &&
          (pilot.includes(item) || validBrandImage(item, GALLERY_LIMIT)),
      ),
    ),
  ].slice(0, GALLERY_MAX);
}
export function requireGallery(
  workspaceId: string,
  value: unknown,
  current: unknown,
): string[] {
  if (
    !Array.isArray(value) ||
    value.length > GALLERY_MAX ||
    new Set(value).size !== value.length
  )
    throw new BadRequestException('Envie até seis imagens diferentes.');
  const retained = existingPilotGallery(workspaceId, current);
  return value.map((item) => {
    if (typeof item === 'string' && retained.includes(item)) return item;
    if (item === '') throw new BadRequestException('Imagem de galeria vazia.');
    return requireBrandImage(item, GALLERY_LIMIT);
  });
}
export function publicBrand(value: unknown, workspaceId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const b = value as Record<string, unknown>;
  return {
    id: b.id,
    name: b.name,
    tag: b.tag,
    accent: b.accent,
    font: b.font,
    layout: b.layout,
    ...(readGallery(workspaceId, b.gallery).length
      ? { gallery: readGallery(workspaceId, b.gallery) }
      : {}),
    photo:
      validBrandImage(b.photo, COVER_LIMIT) ||
      existingPilotAsset(workspaceId, 'photo', b.photo)
        ? b.photo
        : '',
    ...((validBrandImage(b.logo, LOGO_LIMIT) ||
      existingPilotAsset(workspaceId, 'logo', b.logo)) &&
    b.logo
      ? { logo: b.logo }
      : {}),
  };
}
