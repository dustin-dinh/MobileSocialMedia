import { act, fireEvent, render } from '@testing-library/react-native';

import { ImageViewer } from '../src/components/common/ImageViewer';
import { clamp, panLimit, zoomAbout } from '../src/components/common/ZoomableImage';
import { saveImage } from '../src/services/saveImage';

jest.mock('../src/services/saveImage', () => ({ saveImage: jest.fn() }));

const mockSave = saveImage as jest.Mock;
const urls = ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg', 'https://cdn.example/3.jpg'];

describe('ImageViewer', () => {
  beforeEach(() => mockSave.mockReset());

  it('opens on the chosen picture with a counter, and Close calls back', () => {
    const onClose = jest.fn();
    const { getByLabelText, getByText } = render(<ImageViewer images={urls} index={1} onClose={onClose} />);

    expect(getByText('2 / 3')).toBeTruthy();
    fireEvent.press(getByLabelText('Đóng'));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows no counter for a single picture', () => {
    const { queryByText } = render(<ImageViewer images={[urls[0]]} onClose={jest.fn()} />);

    expect(queryByText(/\/ 1/)).toBeNull();
  });

  it('Download saves the shown picture and reports it', async () => {
    mockSave.mockResolvedValue('saved');
    const { getByLabelText } = render(<ImageViewer images={urls} index={2} onClose={jest.fn()} />);

    await act(async () => {
      fireEvent.press(getByLabelText('Tải ảnh về'));
    });
    expect(mockSave).toHaveBeenCalledWith(urls[2], undefined);
  });
});

describe('zoom maths', () => {
  it('keeps the point under the fingers fixed when zooming', () => {
    // Zooming about the centre scales the translation; about a corner it moves the picture away from it.
    expect(zoomAbout(1, { x: 0, y: 0 }, 2, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(zoomAbout(1, { x: 0, y: 0 }, 2, { x: 100, y: 50 })).toEqual({ x: -100, y: -50 });
  });

  it('limits panning to the zoomed overflow and centres a picture smaller than the window', () => {
    expect(panLimit(2, 400, 400)).toBe(200);
    expect(panLimit(1, 400, 300)).toBe(0);
    expect(clamp(9, 1, 5)).toBe(5);
  });
});
