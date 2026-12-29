import { describe, expect, it } from 'vitest';
import { imageProblem, imageUrlProblem, MAX_IMAGE_BYTES } from './image';

describe('picture rules', () => {
  it('accepts JPG, PNG and WebP up to 5 MB', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(imageProblem({ type, size: 1000 })).toBeNull();
    expect(imageProblem({ type: 'image/png', size: MAX_IMAGE_BYTES })).toBeNull();
  });
  it('rejects other types, empty files and anything over 5 MB', () => {
    expect(imageProblem({ type: 'image/gif', size: 10 })).toMatch(/JPG, PNG or WebP/);
    expect(imageProblem({ type: 'application/pdf', size: 10 })).toMatch(/JPG, PNG or WebP/);
    expect(imageProblem({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 })).toMatch(/5 MB/);
    expect(imageProblem({ type: 'image/png', size: 0 })).toMatch(/empty/);
  });
  it('only keeps web links', () => {
    expect(imageUrlProblem('')).toBeNull();
    expect(imageUrlProblem('https://example.com/a.jpg')).toBeNull();
    expect(imageUrlProblem('javascript:alert(1)')).toMatch(/https/);
    expect(imageUrlProblem('data:text/html,hi')).toMatch(/https/);
    expect(imageUrlProblem('not a link')).toMatch(/web link/);
  });
});
