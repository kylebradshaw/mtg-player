import videojs from 'video.js';
import type { GapMark } from '../gaps.ts';

const Component = videojs.getComponent('Component');

const markerClassName = (mark: GapMark): string => (mark.point ? 'mtg-gap-marker mtg-gap-marker-point' : 'mtg-gap-marker');

export const createMarker = (mark: GapMark, doc: Document): HTMLElement => {
    const marker = doc.createElement('div');
    const text = doc.createElement('span');
    marker.className = markerClassName(mark);
    marker.style.left = `${String(mark.left)}%`;
    marker.style.width = `${String(mark.width)}%`;
    text.className = 'vjs-control-text';
    text.textContent = mark.label;
    marker.append(text);
    return marker;
};

export const createNotice = (doc: Document): HTMLElement => {
    const notice = doc.createElement('div');
    notice.className = 'mtg-gap-notice vjs-control-text';
    notice.setAttribute('aria-live', 'polite');
    return notice;
};

export class GapMarkers extends Component {
    override createEl(): Element {
        const el = document.createElement('div');
        el.className = 'mtg-gap-markers';
        return el;
    }

    render(marks: readonly GapMark[]): void {
        const el = this.el();
        el.replaceChildren(...marks.map((mark) => createMarker(mark, el.ownerDocument)));
    }
}
