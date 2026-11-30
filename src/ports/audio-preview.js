/**
 * Audio output port. The controller passes the same neutral event model that
 * is exported to MIDI, so timing, gate length, and velocity stay consistent.
 * A native host can implement it with a DAW transport or offline renderer.
 *
 * @typedef {object} AudioPreviewPort
 * @property {(composition: import('../core/midi-composition.js').MidiComposition) => Promise<number>} play Returns duration in seconds.
 * @property {() => void} stop
 */
