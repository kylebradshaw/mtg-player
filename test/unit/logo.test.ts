import { describe, expect, it } from 'vitest';
import { createLogo } from '../../src/logo.ts';

describe('createLogo', () => {
    it('places the session view logo top right with its margin', () => {
        const logo = createLogo({ file: '/assets/live.png', hide: 'false', margin: '15', position: 'top-right' }, document);
        expect(logo.getAttribute('src')).toBe('/assets/live.png');
        expect(logo.className).toBe('mtg-logo mtg-logo-top-right');
        expect(logo.style.top).toBe('15px');
        expect(logo.style.right).toBe('15px');
    });

    it('uses defaults', () => {
        const logo = createLogo({ file: 'x.png' }, document);
        expect(logo.className).toBe('mtg-logo mtg-logo-top-right');
        expect(logo.style.top).toBe('8px');
    });

    it('supports the bottom left corner', () => {
        const logo = createLogo({ file: 'x.png', position: 'bottom-left', margin: 4 }, document);
        expect(logo.style.bottom).toBe('4px');
        expect(logo.style.left).toBe('4px');
    });
});
