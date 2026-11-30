const SVG_NS = 'http://www.w3.org/2000/svg';

/** @param {string} name @param {Record<string, string | number>} attributes */
function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

/**
 * Renders the selected four-course shape as an accessible SVG fretboard.
 * @param {SVGSVGElement} svg
 * @param {import('../core/mandolin-voicings.js').Voicing} voicing
 */
export function renderFretboard(svg, voicing) {
  svg.replaceChildren();
  const fretted = voicing.frets.filter((fret) => fret > 0);
  const minimum = fretted.length ? Math.min(...fretted) : 1;
  const maximum = fretted.length ? Math.max(...fretted) : 3;
  const startFret = voicing.hasOpenStrings ? 1 : Math.max(1, minimum - 1);
  const endFret = Math.max(startFret + 3, maximum);
  const visibleFrets = endFret - startFret + 1;

  const width = 640;
  const top = 92;
  const fretHeight = 58;
  const bottom = top + visibleFrets * fretHeight;
  const height = bottom + 55;
  const stringPositions = [185, 285, 385, 485];
  const left = stringPositions[0] - 55;
  const right = stringPositions[stringPositions.length - 1] + 55;

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.removeAttribute('aria-hidden');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `G D A Eの4コース、フレット ${voicing.frets.join(' ')}、音 ${voicing.notes.map((note) => note.name).join(' ')}`);

  const title = svgElement('title');
  title.textContent = `${voicing.position.label} / ${voicing.frets.join('-')}`;
  const description = svgElement('desc');
  description.textContent = voicing.notes.map((note) => `${note.stringName}コース ${note.fret === 0 ? '開放' : `${note.fret}フレット`} ${note.name}`).join('、');
  svg.append(title, description);

  const wood = svgElement('rect', {
    x: left - 30,
    y: top - 52,
    width: right - left + 60,
    height: bottom - top + 85,
    rx: 3,
    fill: '#3b2b23',
  });
  svg.append(wood);

  for (let fret = 0; fret <= visibleFrets; fret += 1) {
    const y = top + fret * fretHeight;
    svg.append(svgElement('line', {
      x1: left,
      x2: right,
      y1: y,
      y2: y,
      stroke: fret === 0 && startFret === 1 ? '#ead9ad' : '#bda67b',
      'stroke-width': fret === 0 && startFret === 1 ? 8 : 2,
      'stroke-linecap': 'round',
    }));
  }

  for (let index = 0; index < visibleFrets; index += 1) {
    const label = svgElement('text', {
      x: left - 18,
      y: top + index * fretHeight + fretHeight / 2 + 5,
      fill: '#a9b8b5',
      'font-size': 13,
      'text-anchor': 'end',
      'font-family': 'Consolas, monospace',
    });
    label.textContent = String(startFret + index);
    svg.append(label);
  }

  for (let index = 0; index < stringPositions.length; index += 1) {
    const x = stringPositions[index];
    for (const offset of [-2.5, 2.5]) {
      svg.append(svgElement('line', {
        x1: x + offset,
        x2: x + offset,
        y1: top - 30,
        y2: bottom,
        stroke: '#d8b66a',
        'stroke-width': index < 2 ? 1.7 : 1.25,
        opacity: 0.88,
      }));
    }

    const stringLabel = svgElement('text', {
      x,
      y: bottom + 31,
      fill: '#e9eee8',
      'font-size': 16,
      'font-weight': 700,
      'text-anchor': 'middle',
    });
    stringLabel.textContent = voicing.notes[index].stringName;
    svg.append(stringLabel);
  }

  for (const note of voicing.notes) {
    const x = stringPositions[note.stringIndex];
    const y = note.fret === 0
      ? top - 30
      : top + (note.fret - startFret + 0.5) * fretHeight;

    if (note.isRoot) {
      svg.append(svgElement('circle', {
        cx: x,
        cy: y,
        r: 30,
        fill: 'none',
        stroke: '#e7b44a',
        'stroke-width': 2,
        opacity: 0.75,
      }));
    }

    svg.append(svgElement('circle', {
      cx: x,
      cy: y,
      r: 24,
      fill: note.isRoot ? '#e7b44a' : '#edf2e9',
      stroke: '#172c32',
      'stroke-width': 2,
    }));

    const noteLabel = svgElement('text', {
      x,
      y: y + 5,
      fill: '#172c32',
      'font-size': 16,
      'font-weight': 750,
      'text-anchor': 'middle',
      'font-family': 'Consolas, monospace',
    });
    noteLabel.textContent = note.name;
    svg.append(noteLabel);

    if (note.fret > 0) {
      const intervalLabel = svgElement('text', {
        x,
        y: y + 37,
        fill: '#d5dfd8',
        'font-size': 11,
        'text-anchor': 'middle',
        'font-family': 'Consolas, monospace',
      });
      intervalLabel.textContent = note.interval;
      svg.append(intervalLabel);
    }
  }

  if (voicing.hasOpenStrings) {
    const openLabel = svgElement('text', {
      x: left - 18,
      y: top - 25,
      fill: '#a9b8b5',
      'font-size': 11,
      'text-anchor': 'end',
    });
    openLabel.textContent = '開放';
    svg.append(openLabel);
  }

  // Transparent hit areas make every visible string/fret directly editable.
  // They are appended last so taps land on the grid rather than note labels.
  for (let stringIndex = 0; stringIndex < stringPositions.length; stringIndex += 1) {
    const x = stringPositions[stringIndex];
    const targets = [{ fret: 0, y: top - 48, height: 38 }, ...Array.from(
      { length: visibleFrets },
      (_, index) => ({
        fret: startFret + index,
        y: top + index * fretHeight + 3,
        height: fretHeight - 6,
      }),
    )];
    for (const target of targets) {
      const hit = svgElement('rect', {
        x: x - 32,
        y: target.y,
        width: 64,
        height: target.height,
        rx: 4,
        class: 'fret-hit-area',
        'data-string': stringIndex,
        'data-fret': target.fret,
        tabindex: 0,
        role: 'button',
        'aria-label': `${voicing.notes[stringIndex].stringName}コース ${target.fret === 0 ? '開放' : `${target.fret}フレット`}`,
      });
      svg.append(hit);
    }
  }
}
