/**
 * saveImage on a phone (the jest platform): download into the cache, then the photo library.
 * The native modules are mocked; the web branch is a browser download and is checked in the web build.
 */
import { imageExtension, saveImage } from '../src/services/saveImage';

const mockDownload = jest.fn();
const mockDelete = jest.fn();
const mockCreateAsset = jest.fn();
const mockRequestPermission = jest.fn();

jest.mock('expo-file-system', () => {
  class MockFile {
    static downloadFileAsync = (...args: unknown[]) => mockDownload(...args);
    exists = true;
    uri: string;
    constructor(_directory: unknown, name: string) {
      this.uri = `file:///cache/${name}`;
    }
    delete = () => mockDelete();
  }

  return { File: MockFile, Paths: { cache: 'cache' } };
});

jest.mock('expo-media-library', () => ({
  Asset: { create: (...args: unknown[]) => mockCreateAsset(...args) },
  requestPermissionsAsync: (...args: unknown[]) => mockRequestPermission(...args),
}));

describe('saveImage (phone)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequestPermission.mockResolvedValue({ granted: true });
    mockDownload.mockImplementation((_url: string, file: { uri: string }) => Promise.resolve(file));
    mockCreateAsset.mockResolvedValue({});
  });

  it('downloads to the cache, adds it to the library with write-only access and cleans up', async () => {
    await expect(saveImage('https://cdn.example/p/photo.png?sig=1', 'clover-1')).resolves.toBe('saved');

    expect(mockRequestPermission).toHaveBeenCalledWith(true, ['photo']);
    expect(mockDownload).toHaveBeenCalledWith('https://cdn.example/p/photo.png?sig=1', expect.anything());
    expect(mockCreateAsset).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/cache\/clover-1-\d+\.png$/));
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('returns denied, without downloading, when the permission is refused', async () => {
    mockRequestPermission.mockResolvedValue({ granted: false });

    await expect(saveImage('https://cdn.example/a.jpg')).resolves.toBe('denied');
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('returns failed when the download fails, and still cleans the cache', async () => {
    mockDownload.mockRejectedValue(new Error('offline'));

    await expect(saveImage('https://cdn.example/a.jpg')).resolves.toBe('failed');
    expect(mockCreateAsset).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('returns failed when the library refuses the file', async () => {
    mockCreateAsset.mockRejectedValue(new Error('no'));

    await expect(saveImage('https://cdn.example/a.jpg')).resolves.toBe('failed');
  });
});

describe('imageExtension', () => {
  it('prefers the response type, then the path, then jpg', () => {
    expect(imageExtension('https://x/a.jpg', 'image/webp')).toBe('webp');
    expect(imageExtension('https://x/a.PNG?sig=abc.jpg')).toBe('png');
    expect(imageExtension('https://x/a.jpeg')).toBe('jpg');
    expect(imageExtension('https://x/download?id=1')).toBe('jpg');
  });
});
