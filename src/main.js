import { ChordService } from './application/chord-service.js';
import { WebAudioPreview } from './adapters/web-audio-preview.js';
import { BrowserClipboard, BrowserMidiDownload } from './adapters/midi-download.js';
import { BrowserSheetDownload } from './adapters/sheet-download.js';
import { ChordController } from './ui/controller.js';
import { ChordView } from './ui/view.js';

export function createApp() {
  const view = new ChordView();
  const controller = new ChordController({
    view,
    service: new ChordService(),
    audio: new WebAudioPreview(),
    midiSink: new BrowserMidiDownload(),
    sheetSink: new BrowserSheetDownload(),
    clipboard: new BrowserClipboard(),
  });
  controller.initialize();
  return { view, controller };
}

createApp();
document.documentElement.dataset.ready = 'true';
