import { logoClassNames } from './naming.ts';
import type { LogoConfig } from './types.ts';

const DEFAULT_POSITION = 'top-right';

const DEFAULT_MARGIN = 8;

export const createLogo = (logo: LogoConfig, doc: Document): HTMLImageElement => {
    const image = doc.createElement('img');
    const position = logo.position ?? DEFAULT_POSITION;
    const margin = `${String(logo.margin ?? DEFAULT_MARGIN)}px`;
    image.src = logo.file;
    image.alt = '';
    image.className = logoClassNames(position).join(' ');
    position.split('-').forEach((side) => {
        image.style.setProperty(side, margin);
    });
    return image;
};
