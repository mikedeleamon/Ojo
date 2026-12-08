import { centerCrop, isClipTooLong, videoPreviewHtml } from '../storyFit';

describe('centerCrop', () => {
  it('trims the top and bottom of a tall image equally', () => {
    expect(centerCrop(1080, 2340)).toEqual({ originX: 0, originY: 210, width: 1080, height: 1920 });
  });

  it('trims the sides of a 3:4 photo scaled to Story height', () => {
    expect(centerCrop(1440, 1920)).toEqual({ originX: 180, originY: 0, width: 1080, height: 1920 });
  });

  it('leaves an exact 9:16 image whole', () => {
    expect(centerCrop(1080, 1920)).toEqual({ originX: 0, originY: 0, width: 1080, height: 1920 });
  });

  it('never reaches past the edge of an image a pixel short after scaling', () => {
    const rect = centerCrop(1079.6, 1920);
    expect(rect.originX + rect.width).toBeLessThanOrEqual(1079.6);
    expect(rect.originX).toBeGreaterThanOrEqual(0);
  });
});

describe('isClipTooLong', () => {
  it('takes clips up to 20 seconds, with slack for the trim UI', () => {
    expect(isClipTooLong(20_000)).toBe(false);
    expect(isClipTooLong(20_400)).toBe(false);
    expect(isClipTooLong(21_000)).toBe(true);
  });

  it('lets a clip with no reported duration through', () => {
    expect(isClipTooLong(null)).toBe(false);
    expect(isClipTooLong(undefined)).toBe(false);
  });
});

describe('videoPreviewHtml', () => {
  it('plays the clip muted, looping and inline, so it starts without a tap', () => {
    const html = videoPreviewHtml('8C1D.mp4');
    expect(html).toContain('src="8C1D.mp4"');
    expect(html).toMatch(/autoplay muted loop playsinline/);
  });

  it('escapes a file name that would break out of the attribute', () => {
    expect(videoPreviewHtml('a"b c.mov')).toContain('src="a%22b%20c.mov"');
  });
});
