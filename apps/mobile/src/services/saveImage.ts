import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

/**
 * Result of `saveImage`:
 * - `saved`: the picture is in the photo library (phones) or was handed to the browser as a download (web).
 * - `opened`: web only. The storage host refused a cross-origin `fetch` (no CORS), so the picture was
 *   opened in a new tab for the person to save from there.
 * - `denied`: the person refused the photo-library permission (the caller points them to Settings).
 * - `failed`: anything else (offline, expired link, a blocked pop-up).
 */
export type SaveImageResult = 'saved' | 'opened' | 'denied' | 'failed';

const KNOWN_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'];

/** The picture's file extension: from the response type when known, else from the URL path, else jpg. */
export function imageExtension(url: string, mimeType?: string): string {
  const fromMime = mimeType?.match(/^image\/([a-z0-9]+)/i)?.[1]?.toLowerCase();
  const fromPath = url.split(/[?#]/)[0].match(/\.([a-z0-9]{3,4})$/i)?.[1]?.toLowerCase();
  const found = [fromMime, fromPath].find((ext) => ext && KNOWN_EXTENSIONS.includes(ext));

  return found === 'jpeg' || !found ? 'jpg' : found;
}

async function saveOnWeb(url: string, name: string): Promise<SaveImageResult> {
  let blob: Blob;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      return 'failed';
    }
    blob = await response.blob();
  } catch {
    // A fetch the storage host's CORS rules block throws: open the picture so it can still be saved by hand.
    return window.open(url, '_blank', 'noopener') ? 'opened' : 'failed';
  }

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = objectUrl;
  link.download = `${name}.${imageExtension(url, blob.type)}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked later: some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4_000);

  return 'saved';
}

async function saveOnPhone(url: string, name: string): Promise<SaveImageResult> {
  // Required here, not imported: the web build has no native module behind expo-media-library.
  const { Asset, requestPermissionsAsync } = require('expo-media-library') as typeof import('expo-media-library');
  // Add-only access: enough to save a picture, and the person is not asked to share their whole library.
  const permission = await requestPermissionsAsync(true, ['photo']);

  if (!permission.granted) {
    return 'denied';
  }

  // The library needs a file with an extension; the unique name keeps two downloads apart.
  const file = new File(Paths.cache, `${name}-${Date.now()}.${imageExtension(url)}`);

  try {
    const downloaded = await File.downloadFileAsync(url, file);

    await Asset.create(downloaded.uri);

    return 'saved';
  } finally {
    try {
      if (file.exists) {
        file.delete();
      }
    } catch {
      // The cache is the system's to clear; a leftover file is not an error.
    }
  }
}

/**
 * Saves the picture at `url` to the person's device: the photo library on Android and iOS
 * (`expo-file-system` download, then `expo-media-library`), a file download on the web.
 * Never throws.
 */
export async function saveImage(url: string, fileNameHint = 'clover'): Promise<SaveImageResult> {
  const name = fileNameHint.replace(/[^\w.-]+/g, '-') || 'clover';

  try {
    return Platform.OS === 'web' ? await saveOnWeb(url, name) : await saveOnPhone(url, name);
  } catch {
    return 'failed';
  }
}
